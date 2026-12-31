#!/usr/bin/env python3
"""set_version.py - the number of this version, said once and written everywhere.

    python tools/set_version.py                              # what stands where; ends with 1 when something does not agree
    python tools/set_version.py 1.0.0-rc.2                   # a new number, with today's date
    python tools/set_version.py 1.0.0 --date 2027-01-15

It writes: VERSION (one line, the number), demo/js/sf_version.js (the page opens by double-click and cannot read VERSION),
SF.NEWS.id in demo/js/sf_menu_news.js (the card WHAT IS NEW comes once for every new number) and the heading of the top
entry in the changelog; a new number gets a new entry with a line TO DO in it, and nothing is built while that line stands.
tests/version_test.js checks the same four places. The build stamp (day and commit) is put in by the build, not here.

Numbers: 1.0.0-rc.1, 1.0.0-rc.2 ... are steps on the way to 1.0.0: each mends faults and brings what was made since the one
before; after 1.0.0 the last number is for repairs, the middle one for new things.

made with \u2764 by idlebg.com
"""
import datetime, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NUMBER = re.compile(r'^\d+\.\d+\.\d+(-rc\.\d+)?$')
SCRIPT, NEWS = os.path.join(ROOT, 'demo', 'js', 'sf_version.js'), os.path.join(ROOT, 'demo', 'js', 'sf_menu_news.js')
LOG = os.path.join(ROOT, 'CHANGELOG.md')
TODO = 'TO DO: say what is new.'

LINE = re.compile(r"SF\.VERSION = \{ number: '([^']*)', date: '([^']*)', stage: '([^']*)', build: '([^']*)' \};")
ID = re.compile(r"(SF\.NEWS = \{\s*id: ')([^']*)(')")
ENTRY = re.compile(r'^## (\S+) \u2014 (\d{4}-\d\d-\d\d)\s*$', re.M)


def read(p):
    with open(p, encoding='utf-8', newline='') as f:
        return f.read()


def write(p, s):
    with open(p, 'w', encoding='utf-8', newline='') as f:
        f.write(s)


def stage(number):
    return 'release candidate' if '-rc.' in number else 'release'


def now():
    """what each place says: {place: number}, and the date of the script and of the changelog"""
    v, s, n, e = read(os.path.join(ROOT, 'VERSION')).strip(), LINE.search(read(SCRIPT)), ID.search(read(NEWS)), ENTRY.search(read(LOG))
    say = {'VERSION': v, 'demo/js/sf_version.js': s.group(1) if s else '?', 'SF.NEWS.id (demo/js/sf_menu_news.js)': n.group(2) if n else '?', 'the top entry of the changelog': e.group(1) if e else '?'}
    return say, (s.group(2) if s else '?', e.group(2) if e else '?'), s.group(3) if s else '?'


def problems():
    say, dates, st = now()
    v = say['VERSION']
    bad = ['VERSION is no number like 1.2.3 or 1.2.3-rc.4: ' + v] if not NUMBER.match(v) else []
    bad += ['%s says %s, VERSION says %s' % (k, w, v) for k, w in say.items() if w != v]
    if dates[0] != dates[1]:
        bad.append('the script says %s, the changelog %s' % dates)
    if st != stage(v):
        bad.append('the stage of %s is "%s", not "%s"' % (v, stage(v), st))
    return bad


def put(number, date):
    write(os.path.join(ROOT, 'VERSION'), number + '\n')
    write(SCRIPT, LINE.sub("SF.VERSION = { number: '%s', date: '%s', stage: '%s', build: '' };" % (number, date, stage(number)), read(SCRIPT), count=1))
    write(NEWS, ID.sub(lambda m: m.group(1) + number + m.group(3), read(NEWS), count=1))
    t = read(LOG)
    top = ENTRY.search(t)
    if top and top.group(1) == number:
        t = t[:top.start()] + '## %s \u2014 %s' % (number, date) + t[top.end():]
    else:
        at = top.start() if top else len(t)
        t = t[:at] + '## %s \u2014 %s\n\n%s\n\n' % (number, date, TODO) + t[at:]
    write(LOG, t)


def main():
    a = sys.argv[1:]
    date = datetime.date.today().isoformat()
    if '--date' in a:
        i = a.index('--date')
        date = datetime.date.fromisoformat(a[i + 1]).isoformat()
        del a[i:i + 2]
    if a:
        if not NUMBER.match(a[0]):
            sys.exit('not a number like 1.2.3 or 1.2.3-rc.4: ' + a[0])
        put(a[0], date)
    say, dates, st = now()
    for k, v in say.items():
        print('%-40s %s' % (k, v))
    print('%-40s %s' % ('date, stage', dates[0] + ', ' + st))
    if TODO in read(LOG):
        print('the changelog still waits for its text: ' + TODO)
    bad = problems()
    print('\n'.join(bad) if bad else 'all four agree')
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    main()
