"""Reference port of the Star Fighter (3DO, 1995) crystal rack.

Faithful to SF_Bonus.c: crystal_awards[] table and bonus_addpickup() from the final
build (source/final_code/SF_Bonus.c, version from update 2, 27 Oct 1995).

Use it as the ground truth when porting the rack to JS: run the same sequences
through both and compare the award names and the rack contents afterwards.

    python3 tools/rack_sim.py            # runs the self-tests
    python3 tools/rack_sim.py R R Y Y    # feed your own sequence (letters below)
"""
import sys

# Crystal ids exactly as in SF_Bonus.c (0 = empty slot / wildcard in a recipe)
NONE, RED, GREEN, YELLOW, BLUE, MAGENTA, CYAN, ORANGE, DARK = range(9)
LETTER = {NONE: '-', RED: 'R', GREEN: 'G', YELLOW: 'Y', BLUE: 'B',
          MAGENTA: 'M', CYAN: 'C', ORANGE: 'O', DARK: 'D'}
FROM_LETTER = {v: k for k, v in LETTER.items() if k}

R, G, Y, B, M, C, O, D = RED, GREEN, YELLOW, BLUE, MAGENTA, CYAN, ORANGE, DARK

# Order matters: the first matching recipe wins. Recipes are right-aligned
# (slot 3 = newest crystal); 0 means "don't care" (shorter recipe).
AWARDS = [
    ((0, G, Y, G), 'wingpod +1'),
    ((C, R, C, R), 'wingpod +2'),
    ((0, 0, R, R), 'laser +1 (max 7)'),
    ((0, 0, B, B), 'ATG +10'),
    ((0, 0, M, M), 'ATA +10'),
    ((M, R, M, R), 'mega bomb +15'),
    ((M, G, M, G), 'beam laser +250'),
    ((M, B, M, B), 'multi-missile +10'),
    ((M, O, M, O), 'mines +10'),
    ((0, 0, B, G), 'ECM +5'),
    ((0, 0, C, Y), 'multi-missile +3'),
    ((C, G, C, B), 'ECM +50'),
    ((0, 0, Y, Y), 'shields +1'),
    ((0, 0, B, Y), 'engine +1'),
    ((0, 0, R, Y), 'control +1'),
    ((0, C, C, D), 'fast crystals x10'),
    ((D, D, D, D), 'fast crystals x20'),
    ((D, D, D, R), 'MEGASHIP (40 x 32 frames)'),
    ((0, M, Y, B), 'shields -1 (trap)'),
    ((0, M, R, B), 'engine -1 (trap)'),
    ((0, M, G, B), 'control -1 (trap)'),
]
MAX_NICEAWARDS = 18  # parachutes pick uniformly from AWARDS[0..17] (no traps)


def add_pickup(rack, crystal):
    """Port of bonus_addpickup(). Mutates rack (list of 4), returns award name or None."""
    # shift down, add new crystal at slot 3
    rack[0:3] = rack[1:4]
    rack[3] = crystal
    for recipe, name in AWARDS:
        pl, st = 3, 0
        while st == 0:
            if recipe[pl] == 0:
                st = 1
            elif recipe[pl] != rack[pl]:
                st = 2
            pl -= 1
            if pl < 0 and st == 0:
                st = 1
        if st != 2:
            # "SHIFT UP CRYSTALS" - consumes the matched ones, keeps older ones.
            # NOTE: 2- and 3-crystal recipes behave as intended; after a
            # 4-crystal recipe pl == -1 as well, so rack[0] (the FIRST crystal
            # of that recipe) survives into slot 3. Original bug, keep it.
            for cs in range(3, (3 - (pl + 1)) - 1, -1):
                rack[cs] = rack[cs - (2 - pl)]
            for cs in range(0, 2 - pl):
                rack[cs] = 0
            # In the game the award function runs now; if it returns 0
            # (e.g. laser already 7) the crystals are still gone.
            return name
    return None


def show(rack):
    return ''.join(LETTER[c] for c in rack)


def run(seq):
    rack = [0, 0, 0, 0]
    log = []
    for c in seq:
        a = add_pickup(rack, c)
        log.append((LETTER[c], a, show(rack)))
    return rack, log


def _selftest():
    cases = [
        # (sequence, last award, rack after)
        ([O, R, R], 'laser +1 (max 7)', '---O'),            # older crystal kept
        ([O, C, M, Y, B], 'shields -1 (trap)', '---C'),      # 3-recipe keeps older one
        ([O, M, R, M, R], 'mega bomb +15', '---M'),          # 4-recipe quirk: first M survives
        ([R, G, Y, G], 'wingpod +1', '---R'),
        ([D, D, D, R], 'MEGASHIP (40 x 32 frames)', '---D'),
    ]
    for seq, want_award, want_rack in cases:
        rack, log = run(seq)
        got = log[-1][1]
        assert got == want_award, (seq, got)
        assert show(rack) == want_rack, (seq, show(rack))
    # quirk consequence: after M R M R, only R M R is needed for the next one
    rack, log = run([M, R, M, R, R, M, R])
    assert [l[1] for l in log].count('mega bomb +15') == 2
    print('rack_sim self-tests passed')


# ---------------------------------------------------------------------------------------------
# Additions (M4 oracle lane). Everything above is the original reference port, unchanged.
#
#   add_pickup_idx(rack, id, fix_bug)  -> recipe index 0..20 or -1 (the JS contract shape)
#   python tools/rack_sim.py --fixed M R M R      # sequence mode, "fixed 4-crystal bug" variant
#   python tools/rack_sim.py --make-fixture       # writes tests/fixtures/rack_fuzz.json
#
# The "fixed bug" variant is NOT in the original game (a director's-cut toggle, BUILD_DEMO M6).
# Exactly what it changes: matching, table order and the handling of 2- and 3-crystal recipes
# are identical; after a 4-crystal recipe (recipe slot 0 != 0) the original leaves
# [0, 0, 0, first crystal of the recipe] (pl == -1, same shift as a 3-recipe), the fixed
# variant leaves [0, 0, 0, 0] - i.e. it additionally clears slot 3. Nothing else.

import json
import os

AWARD_INDEX = {name: i for i, (_, name) in enumerate(AWARDS)}
assert len(AWARD_INDEX) == len(AWARDS) == 21

SELFTEST_CASES = [  # the _selftest() cases above, as data: (sequence, last award, rack after)
    ([O, R, R], 'laser +1 (max 7)', '---O'),
    ([O, C, M, Y, B], 'shields -1 (trap)', '---C'),
    ([O, M, R, M, R], 'mega bomb +15', '---M'),
    ([R, G, Y, G], 'wingpod +1', '---R'),
    ([D, D, D, R], 'MEGASHIP (40 x 32 frames)', '---D'),
    ([M, R, M, R, R, M, R], 'mega bomb +15', '---M'),   # quirk: 2 mega bombs from 7 crystals
]
FIXED_CASES = [  # same sequences with fix_bug=True: (last award or None, rack after, number of awards)
    (['laser +1 (max 7)'], '---O'),
    (['shields -1 (trap)'], '---C'),
    (['mega bomb +15'], '----'),
    (['wingpod +1'], '---R'),                           # 3-crystal recipe: unchanged
    (['MEGASHIP (40 x 32 frames)'], '----'),
    (['mega bomb +15'], '-RMR'),                        # fixed: R M R is no longer enough
]


def add_pickup_idx(rack, crystal, fix_bug=False):
    """add_pickup() returning the recipe index (0..20) or -1. fix_bug: see the note above."""
    name = add_pickup(rack, crystal)        # the original code path, untouched
    if name is None:
        return -1
    i = AWARD_INDEX[name]
    if fix_bug and AWARDS[i][0][0] != 0:    # 4-crystal recipe: consume all four
        rack[3] = 0
    return i


def run_idx(seq, fix_bug=False):
    rack = [0, 0, 0, 0]
    return [add_pickup_idx(rack, c, fix_bug) for c in seq], rack


class _XorShift32:
    """Marsaglia xorshift32 (13, 17, 5), same as tools/dent_sim.py."""

    def __init__(self, seed):
        self.s = seed & 0xFFFFFFFF

    def next(self):
        x = self.s
        x ^= (x << 13) & 0xFFFFFFFF
        x ^= x >> 17
        x ^= (x << 5) & 0xFFFFFFFF
        self.s = x
        return x

    def below(self, n):
        return self.next() % n


FUZZ_SEED, FUZZ_COUNT = 0x0C0FFEE5, 10000
FUZZ_DOC = ('xorshift32 (x^=x<<13; x^=x>>>17; x^=x<<5; seed fuzz_seed); below(n) = next() % n. Per sequence: '
            'L = 1 + below(40); until L crystals: if below(2) == 0 append the non-zero ids of recipe '
            'AWARDS[below(21)] (oldest first) else append 1 + below(8); truncate to L. The rack starts '
            'empty (0,0,0,0) for every sequence.')
FUZZ_ENCODING = ('each fuzz entry is "SEQ AWARDS RACK AWARDS_FIXED RACK_FIXED": SEQ = crystal ids 1..8 as digits, '
                 'oldest first; AWARDS = one char per pickup, "." = -1 (no recipe), "a".."u" = recipe index 0..20; '
                 'RACK = final slots 0..3 as digits (slot 3 = newest, 0 = empty); AWARDS_FIXED / RACK_FIXED = the '
                 'same with fix_bug=True, or "=" when identical to the original-mode string.')


def _enc_awards(idx):
    return ''.join('.' if i < 0 else chr(97 + i) for i in idx)


def gen_sequences(seed=FUZZ_SEED, count=FUZZ_COUNT):
    r = _XorShift32(seed)
    out = []
    for _ in range(count):
        n = 1 + r.below(40)
        s = []
        while len(s) < n:
            if r.below(2) == 0:
                s.extend(c for c in AWARDS[r.below(len(AWARDS))][0] if c)
            else:
                s.append(1 + r.below(8))
        out.append(s[:n])
    return out


def make_fixture():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    path = os.path.join(root, 'tests', 'fixtures', 'rack_fuzz.json')
    fuzz, fired, differ = [], [0] * 21, 0
    for seq in gen_sequences():
        a0, r0 = run_idx(seq, False)
        a1, r1 = run_idx(seq, True)
        for i in a0:
            if i >= 0:
                fired[i] += 1
        e0, e1 = _enc_awards(a0), _enc_awards(a1)
        k0, k1 = ''.join(map(str, r0)), ''.join(map(str, r1))
        differ += (e0, k0) != (e1, k1)
        fuzz.append(' '.join((''.join(map(str, seq)), e0, k0, '=' if e1 == e0 else e1, '=' if k1 == k0 else k1)))
    selftests = []
    for (seq, last, rack_s), (fixed_awards, fixed_rack) in zip(SELFTEST_CASES, FIXED_CASES):
        a0, r0 = run_idx(seq, False)
        a1, r1 = run_idx(seq, True)
        selftests.append({'seq': ''.join(map(str, seq)), 'last_award': last, 'rack_after': rack_s,
                          'awards': _enc_awards(a0), 'rack': ''.join(map(str, r0)),
                          'awards_fixed': _enc_awards(a1), 'rack_fixed': ''.join(map(str, r1))})
    fx = {
        'what': 'Crystal rack oracle (SF_Bonus.c bonus_addpickup + crystal_awards[]) - written by '
                'tools/rack_sim.py --make-fixture; checked by tests/rack_test.js',
        'awards': [[list(seq), name] for seq, name in AWARDS],
        'max_niceawards': MAX_NICEAWARDS,
        'fix_bug': 'fix_bug=True clears slot 3 after a 4-crystal recipe (slot 0 != 0), i.e. all 4 crystals are '
                   'consumed; everything else is the original. Not in the game (director\'s-cut toggle).',
        'rack_display': 'self-test rack_after strings use rack_sim letters: - R G Y B M C O D for ids 0..8',
        'selftests': selftests,
        'fuzz_seed': FUZZ_SEED,
        'fuzz_count': FUZZ_COUNT,
        'fuzz_generator': FUZZ_DOC,
        'fuzz_encoding': FUZZ_ENCODING,
        'fuzz_recipe_hits': fired,
        'fuzz_sequences_where_fix_matters': differ,
        'fuzz': fuzz,
    }
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', newline='\n') as f:
        json.dump(fx, f, separators=(',', ':'))
        f.write('\n')
    print('%s  %d bytes, %d sequences, %d pickups, recipe hits %s, fix matters in %d sequences' % (
        os.path.relpath(path, root), os.path.getsize(path), len(fuzz), sum(len(e.split(' ')[0]) for e in fuzz),
        fired, differ))


def _selftest_ex():
    """Silent (raises on failure) so the original self-test output stays byte-identical."""
    for (seq, last, rack_s), (fixed_awards, fixed_rack) in zip(SELFTEST_CASES, FIXED_CASES):
        rack, log = run(seq)
        assert log[-1][1] == last and show(rack) == rack_s, seq
        idx, rack2 = run_idx(seq, False)
        assert [AWARDS[i][1] if i >= 0 else None for i in idx] == [l[1] for l in log] and rack2 == rack, seq
        idx, rack3 = run_idx(seq, True)
        assert [AWARDS[i][1] for i in idx if i >= 0][-1:] == fixed_awards[-1:] and show(rack3) == fixed_rack, \
            (seq, idx, show(rack3))
    assert run_idx([M, R, M, R, R, M, R], True)[0].count(5) == 1
    assert run_idx([D, D, D, D, D, D, D], False)[0].count(16) == 2      # original: D D D D, then D D D again
    assert run_idx([D, D, D, D, D, D, D], True)[0].count(16) == 1
    # original-mode fuzz: index variant == name variant
    for seq in gen_sequences(count=500):
        rack_a, log = run(seq)
        idx, rack_b = run_idx(seq, False)
        assert rack_a == rack_b and [l[1] for l in log] == [AWARDS[i][1] if i >= 0 else None for i in idx]


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    if sys.argv[1:2] == ['--make-fixture']:
        _selftest_ex()
        make_fixture()
    elif sys.argv[1:2] == ['--fixed'] and len(sys.argv) > 2:
        rack = [0, 0, 0, 0]
        for a in sys.argv[2:]:
            c = FROM_LETTER[a.upper()]
            i = add_pickup_idx(rack, c, True)
            print(f'+{LETTER[c]}  rack={show(rack)}  {AWARDS[i][1] if i >= 0 else ""}')
    elif len(sys.argv) > 1:
        seq = [FROM_LETTER[a.upper()] for a in sys.argv[1:]]
        for c, a, r in run(seq)[1]:
            print(f'+{c}  rack={r}  {a or ""}')
    else:
        _selftest_ex()
        _selftest()

# made with ❤ by idlebg.com
