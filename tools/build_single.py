#!/usr/bin/env python3
"""build_single.py - the whole game as ONE HTML file: scripts, styles and the 42 maps inside. Works by double-click, offline.

    python tools/build_single.py                  # demo/ -> StarfighterWebGL.html
    python tools/build_single.py OUT.html --game OTHER/demo

SF.loadMap (demo/js/sf_world.js) takes a map that is already registered on window.SF_MAPS, so the game itself needs no change.
Plain Python 3, no packages.

made with \u2764 by idlebg.com
"""
import os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAME = 'StarfighterWebGL.html'


def read(path):
    with open(path, encoding='utf-8') as f:
        return f.read()


def single(game, stamp=''):
    """the text of the one file, made from the folder of the game. stamp: a line for the note at its head"""
    def js(rel):
        t = read(os.path.join(game, rel))
        return re.sub(r'</(script)', r'<\\/\1', t, flags=re.I).replace('<!--', '<\\!--')       # nothing may end the <script> early

    def script(m):
        rel = m.group(1)
        body = js(rel)
        if rel == 'maps/index.js':
            maps = sorted(f for f in os.listdir(os.path.join(game, 'maps')) if f.endswith('.js') and f != 'index.js')
            body += '\n' + '\n'.join(js('maps/' + f) for f in maps)
        return '<script>/* ' + rel + ' */\n' + body + '\n</script>'

    html = read(os.path.join(game, 'index.html'))
    html, late = re.subn(r'<template id="sf-late">\n(.*?)</template>\n', r'\1', html, flags=re.S)      # what the page asks for last stands in its place here
    html, n = re.subn(r'<script src="([^"?]+)(?:\?[^"]*)?"></script>', script, html)
    html, c = re.subn(r'<link rel="stylesheet" href="([^"?]+)(?:\?[^"]*)?">',
                      lambda m: '<style>\n' + read(os.path.join(game, m.group(1))) + '\n</style>', html)
    if n < 40 or c < 1 or late != 1 or html.count('<!DOCTYPE html>\n') != 1:
        raise ValueError('the page has changed: put %d scripts and %d style sheets into the one file' % (n, c))
    note = ('<!--\n  Starfighter WebGL - the whole game in one file. Save it anywhere and open it in a desktop browser; it needs no\n'
            '  other file and no internet connection.\n' + ('  ' + stamp + '\n' if stamp else '') +
            '  Rights and credits: NOTICE.md and CREDITS.md in the repository, https://github.com/idlebg/StarfighterWebGL\n'
            '  The new code: MIT licence, (c) 2026 idlebg.com. Maps and game data are converted from the source release of the\n'
            '  original Star Fighter (3DO, 1995) and are not covered by it.\n'
            '  Includes three.js r158, (c) 2010-2023 three.js authors, MIT licence (https://github.com/mrdoob/three.js),\n'
            '  and hashes after "Hash without Sine", (c) 2014 David Hoskins, MIT licence.\n-->\n')
    return html.replace('<!DOCTYPE html>\n', '<!DOCTYPE html>\n' + note)


def main():
    a = sys.argv[1:]
    game = os.path.join(ROOT, 'demo')
    if '--game' in a:
        i = a.index('--game')
        game = a[i + 1]
        del a[i:i + 2]
    out = a[0] if a else os.path.join(ROOT, NAME)
    version = read(os.path.join(ROOT, 'VERSION')).strip() if os.path.exists(os.path.join(ROOT, 'VERSION')) else ''
    text = single(game, 'Version ' + version if version else '')
    with open(out, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    print('%s  %.1f MB' % (out, os.path.getsize(out) / 1e6))


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    main()
