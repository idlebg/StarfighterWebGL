"""Reference port of Star Fighter (3DO, 1995) terrain carving: dent_ground() / undent_ground().

Ground truth for the JS port (demo/js/sf_world.js, M2). Ported straight from the C,
written without looking at the JS:

  source/final_code/Explosion.c   dent_ground()   (~709)   undent_ground() (~814, no call sites)
  source/final_code/SF_ARMUtils.s arm_random      (seeds 1023, 1023)
  source/final_code/SF_ARMBurn.s  armburn_addexplosion (no RNG use inside; only queues a scorch anim)

What is literal here (and must be literal in JS for the fixtures to match):
  * the recursion: depth-first, neighbour order left, right, above, below, below-left,
    below-right, above-left, above-right ("above" = y-1); each neighbour test re-reads
    height_map AFTER the previous neighbour's subtree returned; the comparisons use the
    local new_height, never a re-read of the centre cell.
  * one arm_random() per dent_ground call, recursion included (the burn-anim size
    arm_random()&3 passed to armburn_addexplosion), drawn before anything else.
    undent_ground has that line commented out: no draw.
  * 32-bit unsigned position arithmetic: cell = ((x_pos + (1<<23)) mod 2^32) >> 24;
    recursive calls pass ((cell << 24) - (1 << 23)) mod 2^32; the burn call uses the
    unrounded x_pos >> 24 (so recursive scorch marks land on cell-1, cell-1).
  * static_explode((x>>1) + ((y>>1)<<7), 255) is a pure recorder here (poly_map is not
    modified), like the M2 JS hook world.onObjectDug(ox, oy).
    dent: called when poly_map[y>>1][x>>1] != 0 and height > 17, BEFORE the sea check.
    undent: called whenever poly_map != 0.
  * height_map is unsigned char (ARM C: plain char is unsigned); stores are (char) casts.

Fixture generator (also implemented in tests/dent_test.js; see gen_digs() below).
Checksums: FNV-1a 32 (offset 0x811c9dc5, prime 0x01000193) over bytes.

    python tools/dent_sim.py                         # self-tests (hand cases + fuzz invariants)
    python tools/dent_sim.py --make-fixtures         # writes tests/fixtures/dent_*.json
    python tools/dent_sim.py --dig MAP X Y DAMAGE    # dig at cell X,Y (floats ok: cell units) and print
    python tools/dent_sim.py --dig MAP X Y DAMAGE --undent
    python tools/dent_sim.py --trace MAP FROM TO     # per-dig trace of the fixture replay (dig FROM..TO-1)
    python tools/dent_sim.py --trace undent FROM TO  # same for the undent fixture
        (tests/dent_test.js prints the identical format with DENT_TRACE=MAP:FROM:TO)

made with ❤ by idlebg.com
"""
import base64, json, os, sys, zlib

sys.setrecursionlimit(20000)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAPDIR = os.path.join(ROOT, 'source', '3do-star-fighter', 'SF_Resources', 'Missions', 'Maps')


def need_original(code=True):
    """The reference programs read the original's data files and (code) its merged source. Neither is part of this repository: without
    them a program says how to get them and ends with 3, which tests/run_all.js counts as skipped."""
    if os.path.isdir(MAPDIR) and (not code or os.path.exists(os.path.join(ROOT, 'source', 'final_code', 'Graphics_Set.c'))):
        return
    print("SKIP the original's files are not here (git clone https://github.com/trapexit/3do-star-fighter source/3do-star-fighter, "
          "then python tools/mkfinal.py source/3do-star-fighter source/final_code)")
    sys.exit(3)

FIXDIR = os.path.join(ROOT, 'tests', 'fixtures')

M32 = 0xFFFFFFFF
HALF = 1 << 23          # half a height cell in position units
FLOOR = 17

# Explosion.c neighbour order (dx, dy); "above" = y-1, "below" = y+1
NEIGHBOURS = ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, 1), (1, 1), (-1, -1), (1, -1))
NEIGHBOUR_NAMES = ('left', 'right', 'above', 'below', 'below left', 'below right', 'above left', 'above right')

# ------------------------------------------------------------------------------------------
# arm_random (SF_ARMUtils.s):  ldmia {r0=s1, r1=s2}; eor r0,r0,r1,ror r1; add r1,r1,r0;
#                              stmia; eor r0,r0,r1  -> returns s1 ^ s2 (new values)
# ROR by register uses Rs[7:0]; any multiple of 32 (incl. 0) is the identity, so ROR by s2&31.


class ArmRandom:
    def __init__(self):
        self.init()

    def init(self):
        self.s1 = 1023
        self.s2 = 1023
        self.draws = 0

    def next(self):
        s1, s2 = self.s1, self.s2
        n = s2 & 31
        rot = (((s2 >> n) | (s2 << (32 - n))) & M32) if n else s2
        s1 = (s1 ^ rot) & M32
        s2 = (s2 + s1) & M32
        self.s1, self.s2 = s1, s2
        self.draws += 1
        return s1 ^ s2


# ------------------------------------------------------------------------------------------
# checksums + fixture dig generator (both reproduced in tests/dent_test.js)

def fnv1a(data, h=0x811C9DC5):
    for b in data:
        h = ((h ^ b) * 0x01000193) & M32
    return h


class XorShift32:
    """Marsaglia xorshift32 (13, 17, 5). State must be non-zero."""

    def __init__(self, seed):
        self.s = seed & M32
        assert self.s

    def next(self):
        x = self.s
        x ^= (x << 13) & M32
        x ^= x >> 17
        x ^= (x << 5) & M32
        self.s = x
        return x

    def below(self, n):
        return self.next() % n


GENERATOR_DOC = (
    "xorshift32 (x^=x<<13; x^=x>>>17; x^=x<<5; uint32, seed = 'seed'); below(n) = next() % n. "
    "seam() = (254<<24) + (1<<23) + below(1<<25)  [x_pos whose rounded cell is 255 or 0]. "
    "coord() = below(100) < 8 ? seam() : next(). Repeat until 'count' digs: "
    "k = below(100); if k < 30 -> burst ('held fire'): n = 5 + below(16); dmg = 1 + below(20); "
    "jit = [0, 1<<23, 1<<24, 1<<25][below(4)]; bx = coord(); by = coord(); then n times (stop at count): "
    "dx = jit ? below(2*jit) - jit : 0; dy = jit ? below(2*jit) - jit : 0; "
    "dig ((bx+dx) mod 2^32, (by+dy) mod 2^32, dmg). "
    "else single: x = coord(); y = coord(); dmg = 1 + below(20); dig (x, y, dmg). "
    "Digs are passed to JS as (x_pos / 2^24, y_pos / 2^24, dmg).")


def gen_digs(seed, count):
    r = XorShift32(seed)

    def seam():
        return ((254 << 24) + HALF + r.below(1 << 25)) & M32

    def coord():
        return seam() if r.below(100) < 8 else r.next()

    digs = []
    while len(digs) < count:
        if r.below(100) < 30:
            n = 5 + r.below(16)
            dmg = 1 + r.below(20)
            jit = (0, 1 << 23, 1 << 24, 1 << 25)[r.below(4)]
            bx = coord()
            by = coord()
            for _ in range(n):
                if len(digs) >= count:
                    break
                dx = r.below(2 * jit) - jit if jit else 0
                dy = r.below(2 * jit) - jit if jit else 0
                digs.append(((bx + dx) & M32, (by + dy) & M32, dmg))
        else:
            x = coord()
            y = coord()
            dmg = 1 + r.below(20)
            digs.append((x, y, dmg))
    return digs


def digs_fnv(digs):
    h = 0x811C9DC5
    for x, y, d in digs:
        h = fnv1a(x.to_bytes(4, 'little') + y.to_bytes(4, 'little') + bytes([d & 255]), h)
    return h


def cell_of(pos):
    return ((pos + HALF) & M32) >> 24


# ------------------------------------------------------------------------------------------
# the port


class Terrain:
    """height_map[y][x] -> h[(y << 8) | x];  poly_map[y][x] -> p[(y << 7) | x]."""

    def __init__(self, H, P, rng=None):
        assert len(H) == 65536 and len(P) == 16384
        self.h = bytearray(H)
        self.orig = bytes(H)
        self.p = bytes(P)
        self.rng = rng if rng is not None else ArmRandom()
        self.objects = []                 # static_explode(index, 255) calls, in order
        self.burns = []                   # armburn_addexplosion(x, y, size) calls, in order
        self.assigned = bytearray(65536)  # 1 where dent_ground stored a height
        self.calls = 0
        self.depth = 0
        self.max_depth = 0

    def static_explode(self, index, damage):
        # pure recorder (M2): the real one blows the object up and replaces poly_map
        self.objects.append(index)

    def armburn_addexplosion(self, x, y, size):
        self.burns.append((x, y, size))

    # Explosion.c dent_ground(long x_pos, long y_pos, long damage)
    def dent_ground(self, x_pos, y_pos, damage):
        self.calls += 1
        self.depth += 1
        if self.depth > self.max_depth:
            self.max_depth = self.depth
        x_pos &= M32
        y_pos &= M32
        self.armburn_addexplosion(x_pos >> 24, y_pos >> 24, self.rng.next() & 3)

        x = ((x_pos + HALF) & M32) >> 24
        y = ((y_pos + HALF) & M32) >> 24
        h = self.h
        c = (y << 8) | x

        # If there is a graphic at the change of height point then explode it
        if self.p[((y >> 1) << 7) | (x >> 1)] != 0 and h[c] > 17:
            self.static_explode((x >> 1) + ((y >> 1) << 7), 255)

        if h[c] < 17:
            self.depth -= 1
            return

        new_height = h[c] - damage
        if new_height < 17:
            new_height = 17
        h[c] = new_height & 255
        self.assigned[c] = 1

        # Check rate of change of height in surrounding area (re-read after every subtree)
        for dx, dy in NEIGHBOURS:
            nx = (x + dx) & 255
            ny = (y + dy) & 255
            n = (ny << 8) | nx
            if h[n] - new_height > 16:
                self.dent_ground(((nx << 24) - HALF) & M32, ((ny << 24) - HALF) & M32,
                                 h[n] - new_height - 16)
        self.depth -= 1

    # Explosion.c undent_ground(long x_pos, long y_pos, long damage) - never called by the game
    def undent_ground(self, x_pos, y_pos, damage):
        self.calls += 1
        self.depth += 1
        if self.depth > self.max_depth:
            self.max_depth = self.depth
        x_pos &= M32
        y_pos &= M32
        # //armburn_addexplosion(...arm_random()&3);   commented out in the original: no draw

        x = ((x_pos + HALF) & M32) >> 24
        y = ((y_pos + HALF) & M32) >> 24
        h = self.h
        c = (y << 8) | x

        if self.p[((y >> 1) << 7) | (x >> 1)] != 0:
            self.static_explode((x >> 1) + ((y >> 1) << 7), 255)

        new_height = h[c] + damage
        if new_height > 255:
            new_height = 255
        h[c] = new_height & 255

        for dx, dy in NEIGHBOURS:
            nx = (x + dx) & 255
            ny = (y + dy) & 255
            n = (ny << 8) | nx
            if h[n] - new_height < -16:
                self.undent_ground(((nx << 24) - HALF) & M32, ((ny << 24) - HALF) & M32,
                                   new_height - h[n] - 16)
        self.depth -= 1

    # --- checks -------------------------------------------------------------------------

    def slope_check(self):
        """Finding A: every cell dent_ground stored a height into has all 8 neighbours <= h + 16.
        Returns (bad, checked, first_bad_list)."""
        h, bad, checked, first = self.h, 0, 0, []
        for c in range(65536):
            if not self.assigned[c]:
                continue
            checked += 1
            x, y = c & 255, c >> 8
            for dx, dy in NEIGHBOURS:
                n = (((y + dy) & 255) << 8) | ((x + dx) & 255)
                if h[n] > h[c] + 16:
                    bad += 1
                    if len(first) < 8:
                        first.append((x, y, h[c], n & 255, n >> 8, h[n]))
        return bad, checked, first


def load_map(name):
    planet, variant = name.split('_', 1)        # tools/export_maps.py: name = PLANET_VARIANT
    d = os.path.join(MAPDIR, planet, variant)
    # a map in space has only its P_MAP (SF_Access.c:81-125 loads no other file there): height_map keeps whatever was in memory. Nothing
    # reads a cell that the setup has not written, so 17, height 0, stands for it
    H = bytes([17]) * 65536
    if os.path.exists(os.path.join(d, 'H_MAP')):
        with open(os.path.join(d, 'H_MAP'), 'rb') as f:
            H = f.read()
    with open(os.path.join(d, 'P_MAP'), 'rb') as f:
        P = f.read()
    return H, P


# ------------------------------------------------------------------------------------------
# fixtures

DENT_FIXTURES = (  # (map, seed, count, checkpoint_every)
    ('EARTH1_E_11E_11', 0x5EED0001, 10000, 500),
    ('ACADEMY1_M_09M_09', 0x5EED0002, 10000, 500),
    ('ICE_SRZ2000', 0x5EED0003, 10000, 500),
)
UNDENT_FIXTURE = ('EARTH1_E_11E_11', 0x5EED00F1, 2000, 100)
CHECKSUM_DOC = ('FNV-1a 32 (h=0x811c9dc5; per byte: h ^= b; h = h * 0x01000193 mod 2^32) over the 65536 height '
                'bytes, index (y<<8)|x. objects_fnv: same hash over each object index as 2 bytes little-endian. '
                'burns_fnv: over (x, y, size) 3 bytes per burn call. digs_fnv: over (x_pos u32 LE, y_pos u32 LE, '
                'damage u8) per dig.')


def zb64(b):
    return base64.b64encode(zlib.compress(bytes(b), 9)).decode('ascii')


def replay(name, seed, count, every, op='dent', trace=None):
    """Runs the fixture replay; returns (terrain, digs, checkpoints, extra)."""
    H, P = load_map(name)
    t = Terrain(H, P)
    digs = gen_digs(seed, count)
    fn = t.dent_ground if op == 'dent' else t.undent_ground
    cps = [[0, fnv1a(t.h), t.rng.s1, t.rng.s2, t.rng.draws, len(t.objects)]]
    max_calls = 0
    lo, hi = trace if trace else (-1, -1)
    for i, (x, y, d) in enumerate(digs):
        before = bytes(t.h) if lo <= i < hi else None
        c0, o0, r0 = t.calls, len(t.objects), t.rng.draws
        fn(x, y, d)
        max_calls = max(max_calls, t.calls - c0)
        if before is not None:
            print(trace_line(i, x, y, d, t.rng.draws - r0, len(t.objects) - o0, before, t.h))
        if (i + 1) % every == 0:
            cps.append([i + 1, fnv1a(t.h), t.rng.s1, t.rng.s2, t.rng.draws, len(t.objects)])
    return t, digs, cps, {'max_calls_per_dig': max_calls}


def trace_line(i, x, y, d, draws, objs, before, after):
    ch = []
    for c in range(65536):
        if before[c] != after[c]:
            ch.append('%d,%d:%d>%d' % (c & 255, c >> 8, before[c], after[c]))
    return '#%d x=%08x y=%08x d=%d cell=%d,%d draws=%d obj=%d fnv=%08x changed=%d %s' % (
        i, x, y, d, cell_of(x), cell_of(y), draws, objs, fnv1a(after), len(ch), ' '.join(ch))


def make_fixture(name, seed, count, every, op):
    t, digs, cps, extra = replay(name, seed, count, every, op)
    sx = sum(1 for x, _, _ in digs if cell_of(x) in (255, 0))
    sy = sum(1 for _, y, _ in digs if cell_of(y) in (255, 0))
    need = min(200, count // 20)              # >= 200 seam digs per axis for the 10,000-dig maps
    assert sx >= need and sy >= need, (name, sx, sy)
    obj_b = b''.join(o.to_bytes(2, 'little') for o in t.objects)
    burn_b = b''.join(bytes(b) for b in t.burns)
    lowered = sum(1 for c in range(65536) if t.h[c] < t.orig[c])
    raised = sum(1 for c in range(65536) if t.h[c] > t.orig[c])
    floor_reached = sum(1 for c in range(65536) if t.h[c] == FLOOR and t.orig[c] > FLOOR)
    fx = {
        'what': 'Oracle replay of Explosion.c %s_ground() - written by tools/dent_sim.py --make-fixtures; '
                'checked by tests/dent_test.js' % op,
        'map': name,
        'op': op,
        'generator': GENERATOR_DOC,
        'seed': seed,
        'count': count,
        'digs_fnv': digs_fnv(digs),
        'first_digs': [list(d) for d in digs[:8]],
        'seam_digs': {'x_cell_255_or_0': sx, 'y_cell_255_or_0': sy},
        'checksum': CHECKSUM_DOC,
        'rng': 'arm_random seeds 1023,1023 (SF.rng.init()) before dig 0; one draw per dent_ground call incl. '
               'recursion, none for undent_ground',
        'checkpoint_every': every,
        'checkpoints_format': '[digs done, heights_fnv, rng s1, rng s2, rng draws, static_explode calls]',
        'checkpoints': cps,
        'final': {
            'heights_fnv': fnv1a(t.h),
            'heights_zb64': zb64(t.h),
            'rng_s1': t.rng.s1, 'rng_s2': t.rng.s2, 'rng_draws': t.rng.draws,
            'calls': t.calls,
            'objects': len(t.objects), 'objects_fnv': fnv1a(obj_b),
            'first_objects': t.objects[:16],
            'burns': len(t.burns), 'burns_fnv': fnv1a(burn_b),
            'cells_lowered': lowered, 'cells_raised': raised,
            'cells_assigned': sum(t.assigned),
            'assigned_zb64': zb64(t.assigned) if op == 'dent' else None,
            'floor_reached': floor_reached,
            'max_depth': t.max_depth, 'max_calls_per_dig': extra['max_calls_per_dig'],
        },
        'zb64': 'base64 of zlib (RFC 1950) of the raw bytes; node: zlib.inflateSync(Buffer.from(s, "base64"))',
    }
    os.makedirs(FIXDIR, exist_ok=True)
    fname = 'dent_%s.json' % name if op == 'dent' else 'undent_%s.json' % name
    path = os.path.join(FIXDIR, fname)
    with open(path, 'w', newline='\n') as f:
        json.dump(fx, f, separators=(',', ':'))
        f.write('\n')
    return path, fx


def make_fixtures():
    for name, seed, count, every in DENT_FIXTURES:
        path, fx = make_fixture(name, seed, count, every, 'dent')
        fi = fx['final']
        print('%s  %d bytes  draws=%d objects=%d lowered=%d assigned=%d floor_reached=%d max_depth=%d '
              'max_calls/dig=%d seams=%s' % (os.path.relpath(path, ROOT), os.path.getsize(path), fi['rng_draws'],
                                              fi['objects'], fi['cells_lowered'], fi['cells_assigned'],
                                              fi['floor_reached'], fi['max_depth'], fi['max_calls_per_dig'],
                                              fx['seam_digs']))
    name, seed, count, every = UNDENT_FIXTURE
    path, fx = make_fixture(name, seed, count, every, 'undent')
    fi = fx['final']
    print('%s  %d bytes  draws=%d objects=%d raised=%d max_depth=%d max_calls/dig=%d' % (
        os.path.relpath(path, ROOT), os.path.getsize(path), fi['rng_draws'], fi['objects'], fi['cells_raised'],
        fi['max_depth'], fi['max_calls_per_dig']))


# ------------------------------------------------------------------------------------------
# self-tests

def _flat(level):
    return bytearray([level]) * 65536, bytearray(16384)


def _selftest():
    n_ok = 0

    def check(cond, what):
        nonlocal n_ok
        if not cond:
            raise AssertionError(what)
        n_ok += 1

    # arm_random: first value from the default seeds (s2=1023 -> ror 31 -> 2046; s1=1025; s2=2048; 3073)
    r = ArmRandom()
    check(r.next() == 3073 and (r.s1, r.s2) == (1025, 2048), 'arm_random first value')

    # position rounding (unsigned 32-bit)
    check(cell_of((201 << 24) - HALF) == 201 and cell_of((201 << 24) + HALF - 1) == 201
          and cell_of((201 << 24) + HALF) == 202, 'rounding (x + half) >> 24')
    check(cell_of(0xFF800000) == 0 and cell_of(0xFF7FFFFF) == 255 and cell_of(0) == 0, 'rounding wraps at the seam')

    # 1) 3x3 crater on a flat plateau: centre lowered by damage, the 8 neighbours by the excess only
    H, P = _flat(50)
    t = Terrain(H, P)
    t.dent_ground(20 << 24, 20 << 24, 30)
    want = {(20, 20): 20}
    for dx, dy in NEIGHBOURS:
        want[(20 + dx, 20 + dy)] = 36          # 50 - (50 - 20 - 16)
    check(all(t.h[(y << 8) | x] == want.get((x, y), 50) for y in range(256) for x in range(256)), 'crater shape')
    check(t.calls == 9 and t.rng.draws == 9 and len(t.burns) == 9, 'one draw per call (9)')
    check(t.burns[0][:2] == (20, 20) and all(b[:2] == ((20 + dx - 1) & 255, (20 + dy - 1) & 255)
                                             for b, (dx, dy) in zip(t.burns[1:], NEIGHBOURS)),
          'burn order + recursive burns land on (cell-1, cell-1)')

    # 2) a dig on a cliff: x >= 100 is a 200-high wall over a floor of 17.  Dig 50 into the wall edge:
    #    the wall collapses into a 16-per-cell cone, h = min(200, 150 + 16 * chebyshev), lower side untouched
    H, P = _flat(17)
    for y in range(256):
        for x in range(100, 140):
            H[(y << 8) | x] = 200
    t = Terrain(H, P)
    t.dent_ground(100 << 24, 50 << 24, 50)

    def cone(x, y):
        if not 100 <= x < 140:
            return 17
        return min(200, 150 + 16 * max(abs(x - 100), abs(y - 50)))
    check(all(t.h[(y << 8) | x] == cone(x, y) for y in range(256) for x in range(256)), 'cliff collapses by the excess')
    check(t.calls == t.rng.draws == len(t.burns) and t.calls >= 1 + 5 + 7 + 9, 'cliff: draws == calls')
    check(t.slope_check()[0] == 0, 'cliff: slope invariant')

    # 3) re-read after each subtree: centre C=(100,100) 40, L=(99,100) 50, AL=(99,99) 52, rest 17.
    #    C -> 17; L (left, 1st) -> 33; inside L, its "above" AL -> 49; back in C, "above left" (7th)
    #    re-reads AL = 49 (not 52) -> damage 16 -> 33.  4 calls.  A snapshot of the 8 neighbours
    #    would pass damage 19 and leave AL at 30.
    H, P = _flat(17)
    H[(100 << 8) | 100] = 40
    H[(100 << 8) | 99] = 50
    H[(99 << 8) | 99] = 52
    t = Terrain(H, P)
    t.dent_ground(100 << 24, 100 << 24, 23)
    check((t.h[(100 << 8) | 100], t.h[(100 << 8) | 99], t.h[(99 << 8) | 99]) == (17, 33, 33), 're-read: heights')
    check(t.calls == 4 and [b[:2] for b in t.burns] == [(100, 100), (98, 99), (98, 98), (98, 98)],
          're-read: 4 calls in DFS order')
    r = ArmRandom()
    check([b[2] for b in t.burns] == [r.next() & 3 for _ in range(4)], 'burn size = arm_random() & 3')

    # 4) floor clamp at 17; digging a cell already at 17 still stores 17 and draws once
    H, P = _flat(20)
    t = Terrain(H, P)
    t.dent_ground(7 << 24, 9 << 24, 100)
    check(t.h[(9 << 8) | 7] == 17 and t.calls == 1 and sum(t.h) == 20 * 65535 + 17, 'floor clamp at 17')
    t.dent_ground(7 << 24, 9 << 24, 5)
    check(t.h[(9 << 8) | 7] == 17 and t.rng.draws == 2 and t.assigned[(9 << 8) | 7] == 1, 'dig at 17 stays 17')

    # 5) sea bed (< 17): never dug, still one arm_random draw and one burn; objects there are not exploded
    H, P = _flat(10)
    P[(5 << 7) | 6] = 3                      # object on half-res cell (6,5) = height cells x 12..13, y 10..11
    t = Terrain(H, P)
    t.dent_ground(12 << 24, 10 << 24, 20)
    check(bytes(t.h) == bytes(H) and t.rng.draws == 1 and len(t.burns) == 1 and not t.objects
          and not any(t.assigned), 'sea bed untouched, 1 draw, no static_explode')

    # 6) object index formula + "height > 17" test before the sea check; recursion explodes too
    H, P = _flat(50)
    P[(77 >> 1 << 7) | (201 >> 1)] = 9       # under height cell (201, 77)
    t = Terrain(H, P)
    t.dent_ground(201 << 24, 77 << 24, 1)
    check(t.objects == [100 + (38 << 7)] and t.objects[0] == 4964, 'static_explode((x>>1)+((y>>1)<<7))')
    H, P = _flat(17)
    P[0] = 1
    t = Terrain(H, P)
    t.dent_ground(0, 0, 3)
    check(t.objects == [] and t.assigned[0] == 1, 'object on a floor cell (== 17) is not exploded')
    H, P = _flat(50)
    P[(10 << 7) | 10] = 5                    # covers cells x 20..21, y 20..21
    t = Terrain(H, P)
    t.dent_ground(19 << 24, 19 << 24, 30)    # 3x3 crater; (20,20) is the below-right neighbour
    check(t.objects == [10 + (10 << 7)], 'recursive call explodes the object on the collapsed neighbour')
    H, P = _flat(80)
    P[(10 << 7) | 10] = 5
    t = Terrain(H, P)
    t.dent_ground(19 << 24, 19 << 24, 40)    # 5x5 crater: every call on one of the 4 cells under the object fires
    check(t.objects == [10 + (10 << 7)] * 5 and t.calls == 31, 'repeated static_explode per call (%d, %d calls)'
          % (len(t.objects), t.calls))

    # 7) seam: a dig at x_pos 0xFF900000 lands on cell 0, burn on 255; collapse wraps across 255/0
    H, P = _flat(60)
    t = Terrain(H, P)
    t.dent_ground(0xFF900000, 0xFFFFFFFF, 40)
    check(t.h[0] == 20 and t.burns[0][:2] == (255, 255), 'seam rounding + burn floor')
    check(t.h[(255 << 8) | 255] == 36 and t.h[(0 << 8) | 255] == 36 and t.h[(255 << 8) | 1] == 36
          and t.h[(1 << 8) | 1] == 36, 'collapse wraps across the seams')

    # 8) undent: raise + push lower neighbours up to new-16, no draw, explode whenever poly != 0
    H, P = _flat(17)
    P[(15 << 7) | 15] = 2
    t = Terrain(H, P)
    t.undent_ground(30 << 24, 30 << 24, 40)
    check(t.h[(30 << 8) | 30] == 57 and t.h[(30 << 8) | 31] == 41 and t.h[(31 << 8) | 31] == 41
          and t.h[(30 << 8) | 32] == 25 and t.h[(30 << 8) | 33] == 17, 'undent cone')
    check(t.rng.draws == 0 and t.objects[0] == 15 + (15 << 7) and set(t.objects) == {15 + (15 << 7)},
          'undent: no draw, object exploded at height 17 (first call, before the raise)')
    t.undent_ground(30 << 24, 30 << 24, 250)
    check(t.h[(30 << 8) | 30] == 255 and t.h[(30 << 8) | 31] == 239, 'undent clamps at 255')

    # 9) fuzz on a real map (the EARTH1 fixture sequence): invariants
    name, seed, count, _ = DENT_FIXTURES[0]
    H, P = load_map(name)
    t = Terrain(H, P)
    digs = gen_digs(seed, count)
    for x, y, d in digs:
        t.dent_ground(x, y, d)
    bad, checked, first = t.slope_check()
    check(bad == 0 and checked > 1000, 'finding A: every dug cell has all 8 neighbours <= h + 16 (%d bad of %d, %s)'
          % (bad, checked, first))
    o = t.orig
    check(all(t.h[c] == o[c] for c in range(65536) if not t.assigned[c]), 'untouched cells keep their height')
    check(all(t.h[c] <= o[c] for c in range(65536)), 'dent never raises a cell')
    check(all(t.h[c] >= 17 for c in range(65536) if t.h[c] != o[c]), 'nothing goes below 17')
    check(not any(t.assigned[c] for c in range(65536) if o[c] < 17), 'cells < 17 are never dug')
    check(all(t.h[c] == o[c] for c in range(65536) if o[c] < 17), 'sea bed (< 17) unchanged')
    check(t.rng.draws == t.calls == len(t.burns), 'draws == calls == burns')
    floor_reached = sum(1 for c in range(65536) if t.h[c] == 17 and o[c] > 17)
    check(floor_reached >= 100, 'trenches reach the floor (%d cells)' % floor_reached)
    t2 = Terrain(H, P)
    for x, y, d in digs:
        t2.dent_ground(x, y, d)
    check(t2.h == t.h and (t2.rng.s1, t2.rng.s2) == (t.rng.s1, t.rng.s2) and t2.objects == t.objects, 'deterministic')

    print('dent_sim self-tests passed (%d checks)' % n_ok)


# ------------------------------------------------------------------------------------------
# CLI


def _cli_dig(argv):
    undent = '--undent' in argv
    argv = [a for a in argv if a != '--undent']
    name, X, Y, D = argv[0], float(argv[1]), float(argv[2]), int(argv[3])
    H, P = load_map(name)
    t = Terrain(H, P)
    xp, yp = int(round(X * (1 << 24))) & M32, int(round(Y * (1 << 24))) & M32
    cx, cy = cell_of(xp), cell_of(yp)
    (t.undent_ground if undent else t.dent_ground)(xp, yp, D)
    print('%s_ground(x_pos=%08x, y_pos=%08x, damage=%d) on %s: cell (%d,%d), orig height %d' % (
        'undent' if undent else 'dent', xp, yp, D, name, cx, cy, t.orig[(cy << 8) | cx]))
    print('calls %d, arm_random draws %d (state s1=%d s2=%d), max depth %d' % (
        t.calls, t.rng.draws, t.rng.s1, t.rng.s2, t.max_depth))
    print('static_explode:', ', '.join('%d (ox %d, oy %d)' % (o, o & 127, o >> 7) for o in t.objects) or 'none')
    print('burns (x, y, size):', ' '.join('%d,%d,%d' % b for b in t.burns[:40]) + (' ...' if len(t.burns) > 40 else ''))
    ch = [(c & 255, c >> 8, t.orig[c], t.h[c]) for c in range(65536) if t.orig[c] != t.h[c]]
    print('%d cells changed:' % len(ch), ' '.join('%d,%d:%d>%d' % c for c in ch[:200]))
    print('window around (%d,%d), before | after:' % (cx, cy))
    for dy in range(-4, 5):
        y = (cy + dy) & 255
        a = ' '.join('%3d' % t.orig[(y << 8) | ((cx + dx) & 255)] for dx in range(-4, 5))
        b = ' '.join('%3d' % t.h[(y << 8) | ((cx + dx) & 255)] for dx in range(-4, 5))
        print('  y=%3d  %s  |  %s' % (y, a, b))


def _cli_trace(argv):
    try:
        sys.stdout.reconfigure(newline='\n')     # LF like node, so the two traces diff cleanly on Windows
    except (AttributeError, ValueError):
        pass
    which, lo, hi = argv[0], int(argv[1]), int(argv[2])
    if which.lower() == 'undent':
        name, seed, count, every = UNDENT_FIXTURE
        op = 'undent'
    else:
        spec = [f for f in DENT_FIXTURES if f[0] == which]
        if not spec:
            sys.exit('unknown fixture map %s (have %s, undent)' % (which, ', '.join(f[0] for f in DENT_FIXTURES)))
        name, seed, count, every = spec[0]
        op = 'dent'
    replay(name, seed, min(count, hi), every, op, trace=(lo, hi))


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    need_original(code=False)
    a = sys.argv[1:]
    if not a:
        _selftest()
    elif a[0] == '--make-fixtures':
        make_fixtures()
    elif a[0] == '--dig' and len(a) >= 5:
        _cli_dig(a[1:])
    elif a[0] == '--trace' and len(a) >= 4:
        _cli_trace(a[1:])
    else:
        print(__doc__.encode('ascii', 'replace').decode('ascii'))
        sys.exit(2)

# made with ❤ by idlebg.com
