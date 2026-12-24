"""The referee: runs the original game's own machine code and compares it with our Python oracles, frame by frame.

The released sources of Star Fighter (3DO, 1995) came with their compiled object files (Norcroft ARM C 4.62, big-endian AOF).
They are not in the working tree, but the git history of source/3do-star-fighter still has them (tag initial_commit,
SF3000/SFlib/*.o and SF3000/OBJECTS/Star3000.c.o). This tool reads them from there, links them and runs update_frame(),
status_updatestatus() and draw_frame() in a small ARM interpreter, with the original's mission, map and graphics files.

What it settles: things the C text leaves open or hides, such as the order in which call arguments are evaluated, shifts by a
negative count, what lies in front of a table, and what the compiler made of `if (arm_random()&3 == 0)` (no call at all).

Compared after every frame: both random seeds, every field of every entry of the ships list (and which list slots are used),
every laser, the height, poly and collision maps, score, lives and status; with fighters also the camera and can_see; with a
mission file's ships every byte of their data blocks (ship_sdb) that the oracle keeps, and the mission's counters. A battle that
the game plays by itself is run by the original's own loop, game_demo(), from its first frame to the end of its time: its camera
and what it watches are compared as well. The missions of tools/space_sim.py start with the original's control_startmission() on
the whole file and end as the file says, with the orders of its menu; all the counters and flags of the mission are compared, too.

What it does not run: the operating system, sound, text and plotting (stubs that do nothing). Two values are put in place by hand
because the original reads memory it never wrote; both are listed in docs/07-quirks-and-dead-code.md:
  explode_ship_from_collision_box  node_data on the stack is 0, 0, 0 until the first piece (Explosion.c:2004-2012)
  MEDIUM_MUSHROOM_CLOUD            the smoke's counter is 8 (Smoke_Control.c: the type has no case, the register holds a position)
And three choices of our demo: no ground target list, not docked, no "mission completed" (a battle and a whole mission run on the
file as it is).

Needs git and the clone with its history in source/3do-star-fighter, or in the folder that the environment variable SF_CLONE names
(it is only read). No test depends on it; run it after a change to an oracle.

    python tools/arm_referee.py                          # everything: 300 flights, all fighter scenarios, the battles (parallel)
    python tools/arm_referee.py flights [MAP[:N] ...]    # the flights of tools/flight_sim.py
    python tools/arm_referee.py fighters [MAP:SCN ...]   # the scenarios of tools/fighter_sim.py
    python tools/arm_referee.py battles [MISSION:N ...]  # the battles of tools/fighter_sim.py (N: which of its seeds), and D/1
    python tools/arm_referee.py missions [M/6[:win] ...] # the flights of tools/space_sim.py, by the inputs in its fixtures
    python tools/arm_referee.py calls FUNCTION           # which functions it calls, from the machine code

made with ❤ by idlebg.com
"""
import base64, bisect, io, json, os, struct, subprocess, sys, tarfile, time, zlib
from array import array

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import combat_sim as C  # noqa: E402
import destr_sim as D  # noqa: E402
import flight_sim as F  # noqa: E402

CLONE = os.environ.get('SF_CLONE') or os.path.join(D.ROOT, 'source', '3do-star-fighter')
TAG = 'initial_commit'
INFO = 'SF_Resources/Info'
M32 = 0xFFFFFFFF


class Fault(Exception):
    pass


def s32(v):
    return ((v & M32) ^ 0x80000000) - 0x80000000


# ------------------------------------------------------------------------------------------------------------------
# object files


def object_files():
    """{name: bytes} from the clone's history"""
    return {os.path.basename(k): v for k, v in from_history('SF3000/SFlib', 'SF3000/OBJECTS/Star3000.c.o').items() if k.endswith('.o')}


def from_history(*paths):
    r = subprocess.run(['git', '-C', CLONE, 'archive', TAG] + list(paths), capture_output=True)
    if r.returncode:
        sys.exit('arm_referee needs the clone with its history (SF_CLONE or source/3do-star-fighter): ' + r.stderr.decode('utf-8', 'replace'))
    with tarfile.open(fileobj=io.BytesIO(r.stdout)) as t:
        return {m.name: t.extractfile(m).read() for m in sorted(t, key=lambda m: m.name) if m.isfile()}


def parse_aof(d):
    """Arm Object Format: {'areas': [{name, attr, size, data, rel}], 'syms': [{name, attr, val, area}]}"""
    assert d[:4] == b'\xc3\xcb\xc6\xc5'
    chunks = {}
    for i in range(struct.unpack('>I', d[4:8])[0]):
        off, size = struct.unpack('>II', d[20 + 16 * i:28 + 16 * i])
        if off:
            chunks[d[12 + 16 * i:20 + 16 * i].decode('latin1')] = (off, size)
    ho = chunks['OBJ_HEAD'][0]
    n_areas, n_syms = struct.unpack('>2I', d[ho + 8:ho + 16])
    so = chunks['OBJ_STRT'][0]

    def text(o):
        return d[so + o:d.index(b'\0', so + o)].decode('latin1')
    areas, p = [], chunks['OBJ_AREA'][0]
    for i in range(n_areas):
        name, attr, size, n_rel, _ = struct.unpack('>5I', d[ho + 24 + 20 * i:ho + 44 + 20 * i])
        a = {'name': text(name), 'attr': attr, 'size': size, 'data': None}
        if not attr >> 8 & 0x10:                                        # zero-initialised areas have no data
            a['data'] = d[p:p + size]
            p += size
        a['rel'] = [struct.unpack('>II', d[p + 8 * k:p + 8 * k + 8]) for k in range(n_rel)]
        p += 8 * n_rel
        areas.append(a)
    syms = []
    if 'OBJ_SYMT' in chunks:
        yo = chunks['OBJ_SYMT'][0]
        for i in range(n_syms):
            name, attr, val, area = struct.unpack('>4I', d[yo + 16 * i:yo + 16 * i + 16])
            syms.append({'name': text(name), 'attr': attr, 'val': val,
                         'area': text(area) if attr & 3 in (1, 3) and not attr & 4 else None})
    return {'areas': areas, 'syms': syms}


# ------------------------------------------------------------------------------------------------------------------
# the machine: ARMv3, big-endian. Each basic block becomes one Python function

COND = ['Z', 'not Z', 'C', 'not C', 'N', 'not N', 'V', 'not V', '(C and not Z)', '(not C or Z)', 'N==V', 'N!=V',
        '(not Z and N==V)', '(Z or N!=V)', None, 'False']


class Machine:
    def __init__(self, size=8 << 20):
        self.M = array('I', bytes(size))                                # words in the host's order
        self.size = size
        self.R = [0] * 16
        self.F = [0, 0, 0, 0]                                           # N Z C V
        self.blocks, self.stubs, self.sym, self.adrl = {}, {}, {}, {}
        self.stubbed = set()
        self.place = {}                                                 # {symbol: its address modulo 256}
        self.limit = 50000000                                           # basic blocks in one call
        self.stub_next = 0x7F0000

    # ---- memory
    def rw(self, a):
        if a & 3 or not 0 <= a < self.size:
            raise Fault('read %x' % a)
        return self.M[a >> 2]

    def rs(self, a):
        return s32(self.rw(a))

    def ww(self, a, v):
        if a & 3 or not 0 <= a < self.size:
            raise Fault('write %x' % a)
        self.M[a >> 2] = v & M32

    def rb(self, a):
        return (self.M[a >> 2] >> (24 - 8 * (a & 3))) & 255

    def wb(self, a, v):
        s, i = 24 - 8 * (a & 3), a >> 2
        self.M[i] = (self.M[i] & ~(255 << s) & M32) | ((v & 255) << s)

    def write(self, a, data):
        if a & 3 == 0 and len(data) & 3 == 0:
            x = array('I')
            x.frombytes(bytes(data))
            if sys.byteorder == 'little':
                x.byteswap()
            self.M[a >> 2:(a >> 2) + len(x)] = x
        else:
            for i, b in enumerate(data):
                self.wb(a + i, b)

    def read(self, a, n):
        a0 = a & ~3
        x = self.M[a0 >> 2:((a + n + 3) & ~3) >> 2]
        if sys.byteorder == 'little':
            x.byteswap()
        return x.tobytes()[a - a0:a - a0 + n]

    # ---- linker
    def link(self, files, stubs, base=0x8000):
        objs = [(name, parse_aof(d)) for name, d in files.items()]
        p, self.areas, self.fn = base, [], []
        for kind in ('code', 'data', 'zidata'):
            for name, o in objs:
                for a in o['areas']:
                    if a['name'].lower() != 'c$$' + kind:
                        continue
                    p = (p + 15) & ~15
                    for y in o['syms']:
                        if y['name'] in self.place and y['attr'] & 3 == 3 and y['area'] == a['name']:
                            p += (self.place[y['name']] - p - y['val']) & 255
                    a['base'] = p
                    if a['data'] is not None:
                        self.write(p, a['data'] + b'\0' * (-len(a['data']) % 4))
                    self.areas.append((p, a['size'], name, a['name']))
                    p += a['size']
        for name, o in objs:
            o['map'] = {a['name']: a for a in o['areas']}
            for s in o['syms']:
                if s['attr'] & 3 == 3 and s['area'] is not None:        # exported
                    self.sym[s['name']] = o['map'][s['area']]['base'] + s['val']
                    if s['area'].lower() == 'c$$code':
                        self.fn.append((self.sym[s['name']], s['name']))
        self.fn.sort()
        for name, f in stubs.items():
            self.stub(name, f)
        for name, o in objs:
            for a in o['areas']:
                for off, flags in a['rel']:
                    self.relocate(o, a, off, flags)

    def relocate(self, o, a, off, flags):
        sid, by_symbol, relative, field = flags & 0xFFFFFF, flags >> 27 & 1, flags >> 26 & 1, flags >> 24 & 3
        if by_symbol:
            s = o['syms'][sid]
            if s['attr'] & 3 == 2 or s['name'] in self.stubbed:         # external, or replaced by a stub
                if s['name'] not in self.sym:
                    self.stub(s['name'], None)
                v = self.sym[s['name']]
            else:
                v = o['map'][s['area']]['base'] + s['val']
        else:
            v = o['areas'][sid]['base']
        at = a['base'] + off
        w = self.rw(at)
        if field == 3 and (w >> 25) & 7 == 1:                           # ADRL: sub rd,pc,#hi ; sub rd,rd,#lo
            self.adrl[at], self.adrl[at + 4] = (w >> 12 & 15, v), None
        elif field == 3:                                                # B, BL: assembled as if the target were at 0
            assert relative and (w >> 25) & 7 == 5
            d = w & 0xFFFFFF
            d = (d - (1 << 24) if d >> 23 else d) * 4
            self.ww(at, (w & 0xFF000000) | ((off + 8 + d + v - (at + 8)) >> 2 & 0xFFFFFF))
        elif field == 2:
            self.ww(at, w + v - (a['base'] if relative else 0))
        else:
            raise Fault('relocation type %x' % flags)

    def stub(self, name, f):
        """name is a Python function from now on (f(machine) -> r0 or None); f None: a call is an error"""
        a = self.stub_next
        self.stub_next += 4
        self.sym[name] = a
        self.stubbed.add(name)

        def missing(m):
            raise Fault('call of %s from %s' % (name, m.where(m.R[14])))
        self.stubs[a] = f or missing

    def replace(self, name, f):
        """a linked function does f instead"""
        self.stubs[self.sym[name]] = f

    def before(self, name, f):
        """f(machine) runs whenever the linked function is entered"""
        a = self.sym[name]
        block = self.translate(a)

        def g(R, M, F_):
            f(self)
            return block(R, M, F_)
        self.blocks[a] = g

    def where(self, a):
        i = bisect.bisect_right(self.fn, (a, '~')) - 1
        return '%x (%s + %x)' % (a, self.fn[i][1], a - self.fn[i][0]) if i >= 0 else hex(a)

    # ---- run
    def call(self, fn, *args):
        """up to four arguments (more would go on the stack; nothing here needs them)"""
        stop = 0x7FFFFC
        R, M, F_, blocks, stubs = self.R, self.M, self.F, self.blocks, self.stubs
        for i, v in enumerate(args):
            R[i] = v & M32
        sp, R[14], pc, n = R[13], stop, self.sym[fn], 0
        while pc != stop:
            if pc in stubs:
                lr = R[14]
                r = stubs[pc](self)
                if r is not None:
                    R[0] = r & M32
                pc = lr & ~3
                continue
            b = blocks.get(pc) or self.translate(pc)
            pc = b(R, M, F_) & ~3
            n += 1
            if n > self.limit:
                raise Fault('runaway at ' + self.where(pc))
        R[13] = sp
        return s32(R[0])

    def _bad(self, ad, pc):
        raise Fault('unaligned access %x at %s' % (ad, self.where(pc)))

    # ---- translator: one basic block -> Python source -> function(R, M, F) that returns the next address
    def translate(self, pc0):
        out, pc, used, wrote, done, count = [], pc0, set(), set(), False, 0

        def rd(r, ahead=8):
            if r == 15:
                return str(pc + ahead)
            used.add(r)
            return 'r%d' % r

        def wr(r):
            used.add(r)
            wrote.add(r)
            return 'r%d' % r

        def shift_by_constant(m, kind, n):
            """-> (operand, carry out)"""
            top = '%s>>31' % m
            if kind == 0:                                               # LSL
                return ('((%s<<%d)&4294967295)' % (m, n), '(%s>>%d)&1' % (m, 32 - n)) if n else (m, 'C')
            if kind == 1:                                               # LSR, #0 = #32
                return ('(%s>>%d)' % (m, n), '(%s>>%d)&1' % (m, n - 1)) if n else ('0', top)
            if kind == 2:                                               # ASR, #0 = #32
                return ('(((%s-((%s&2147483648)<<1))>>%d)&4294967295)' % (m, m, n or 31),
                        '(%s>>%d)&1' % (m, n - 1) if n else top)
            if n:                                                       # ROR, #0 = RRX
                return '((%s>>%d)|(%s<<%d)&4294967295)' % (m, n, m, 32 - n), '(%s>>%d)&1' % (m, n - 1)
            return '((%s>>1)|((1 if C else 0)<<31))' % m, m + '&1'

        def shift_by_register(L, m, kind, rs):
            """the count is the register's low byte: 32 and more shift everything out"""
            L.append('sh=%s&255' % rs)
            if kind == 0:
                L.append('op2=(%s<<sh)&4294967295 if sh<32 else 0' % m)
                return '(%s>>(32-sh))&1 if 0<sh<=32 else (C if sh==0 else 0)' % m
            if kind == 1:
                L.append('op2=%s>>sh if sh<32 else 0' % m)
                return '(%s>>(sh-1))&1 if 0<sh<=32 else (C if sh==0 else 0)' % m
            if kind == 2:
                L.append('sx=%s-((%s&2147483648)<<1)' % (m, m))
                L.append('op2=(sx>>min(sh,31))&4294967295')
                return '(sx>>(min(sh,32)-1))&1 if sh else C'
            L.append('sq=sh&31')
            L.append('op2=((%s>>sq)|(%s<<(32-sq)))&4294967295' % (m, m))
            return '(op2>>31) if sh else C'

        while not done:
            w = self.rw(pc)
            cond = w >> 28
            L = []
            always = cond == 14
            if pc in self.adrl:
                if self.adrl[pc]:
                    L.append('%s=%d' % (wr(self.adrl[pc][0]), self.adrl[pc][1]))
            elif (w >> 25) & 7 == 5:                                    # B, BL
                d = w & 0xFFFFFF
                d = (d - (1 << 24) if d >> 23 else d) * 4
                if w >> 24 & 1:
                    L.append('%s=%d' % (wr(14), pc + 4))
                L.append('RET %d' % ((pc + 8 + d) & M32))
                done = always
            elif (w >> 24) & 15 == 15:
                raise Fault('swi %06x at %s' % (w & 0xFFFFFF, self.where(pc)))
            elif (w >> 22) & 63 == 0 and (w >> 4) & 15 == 9:            # MUL, MLA
                d = w >> 16 & 15
                e = '%s*%s' % (rd(w & 15), rd(w >> 8 & 15))
                if w >> 21 & 1:
                    e += '+' + rd(w >> 12 & 15)
                L.append('%s=(%s)&4294967295' % (wr(d), e))
                if w >> 20 & 1:
                    L.append('N=r%d>>31;Z=r%d==0' % (d, d))
            elif (w >> 26) & 3 == 0:                                    # data processing
                done = self._alu(w, L, rd, wr, shift_by_constant, shift_by_register, pc) and always
            elif (w >> 26) & 3 == 1:                                    # LDR, STR
                done = self._ldr_str(w, L, rd, wr, shift_by_constant, pc) and always
            elif (w >> 25) & 7 == 4:                                    # LDM, STM
                done = self._ldm_stm(w, L, rd, wr, pc) and always
            else:
                raise Fault('undefined %08x at %s' % (w, self.where(pc)))
            if COND[cond] is None:
                out += [(0, x) for x in L]
            else:
                out += [(0, 'if %s:' % COND[cond])] + [(1, x) for x in L]
            pc += 4
            count += 1
            if not done and count >= 200:
                out.append((0, 'RET %d' % pc))
                done = True
        save = ''.join('R[%d]=r%d;' % (r, r) for r in sorted(wrote)) + 'F[0]=N;F[1]=Z;F[2]=C;F[3]=V'
        src = ['def f(R,M,F):', ' N,Z,C,V=F'] + [' r%d=R[%d]' % (r, r) for r in sorted(used)]
        for ind, x in out:
            sp = ' ' * (1 + ind)
            src += [sp + save, sp + 'return ' + x[4:]] if x.startswith('RET ') else [sp + x]
        ns = {'bad': self._bad}
        exec('\n'.join(src), ns)
        self.blocks[pc0] = ns['f']
        return ns['f']

    def _alu(self, w, L, rd, wr, by_constant, by_register, pc):
        op, S, rn, d = w >> 21 & 15, w >> 20 & 1, w >> 16 & 15, w >> 12 & 15
        if op in (8, 9, 10, 11) and not S:
            raise Fault('mrs / msr at ' + self.where(pc))
        logical = op in (0, 1, 8, 9, 12, 13, 14, 15)
        carry = S and logical and d != 15
        ahead = 8
        if w >> 25 & 1:                                                 # immediate, rotated
            rot, v = (w >> 8 & 15) * 2, w & 255
            if rot:
                v = ((v >> rot) | (v << (32 - rot))) & M32
            b, c = str(v), str(v >> 31) if rot else 'C'
        elif w >> 4 & 1:
            ahead = 12
            m = rd(w & 15, 12)
            c = by_register(L, m, w >> 5 & 3, rd(w >> 8 & 15, 12))
            b = 'op2'
        else:
            b, c = by_constant(rd(w & 15), w >> 5 & 3, w >> 7 & 31)
        if carry:
            L.append('SC=' + c)
        a = rd(rn, ahead) if op not in (13, 15) else ''
        if logical:
            e = {0: '%s&%s' % (a, b), 8: '%s&%s' % (a, b), 1: '%s^%s' % (a, b), 9: '%s^%s' % (a, b), 12: '%s|%s' % (a, b),
                 13: b, 14: '%s&~%s&4294967295' % (a, b), 15: '%s^4294967295' % b}[op]
            if op in (8, 9):                                            # TST, TEQ
                L.append('t=' + e)
                L.append('N=t>>31;Z=t==0;C=SC' if carry else 'N=t>>31;Z=t==0')
            elif d == 15:
                L.append('RET ' + e)
            elif S:
                L.append('t=' + e)
                L.append('%s=t;N=t>>31;Z=t==0;C=SC' % wr(d))
            else:
                L.append('%s=%s' % (wr(d), e))
        else:                                                           # SUB RSB ADD ADC SBC RSC CMP CMN
            x, y, how = {2: (a, b, '-'), 10: (a, b, '-'), 3: (b, a, '-'), 4: (a, b, '+'), 11: (a, b, '+'), 5: (a, b, '+c'),
                         6: (a, b, '-c'), 7: (b, a, '-c')}[op]
            if S and d != 15 or op in (10, 11):
                L.append('a_=%s;b_=%s' % (x, y))
                L.append({'-': 'q=a_-b_', '+': 'q=a_+b_', '+c': 'q=a_+b_+(1 if C else 0)', '-c': 'q=a_-b_-(0 if C else 1)'}[how])
                L.append('t=q&4294967295')
                if how[0] == '-':
                    L.append('C=1 if q>=0 else 0;V=((a_^b_)&(a_^t))>>31')
                else:
                    L.append('C=1 if q>>32 else 0;V=(~(a_^b_)&(a_^t)&4294967295)>>31')
                L.append('N=t>>31;Z=t==0')
                if op not in (10, 11):
                    L.append('%s=t' % wr(d))
            else:
                e = {'-': '(%s-%s)', '+': '(%s+%s)', '+c': '(%s+%s+(1 if C else 0))', '-c': '(%s-%s-(0 if C else 1))'}[how] % (x, y)
                L.append(('RET %s&4294967295' % e) if d == 15 else '%s=%s&4294967295' % (wr(d), e))
        return d == 15 and op not in (8, 9, 10, 11)

    def _ldr_str(self, w, L, rd, wr, by_constant, pc):
        reg, pre, up, byte, wb, load = (w >> k & 1 for k in (25, 24, 23, 22, 21, 20))
        rn, d = w >> 16 & 15, w >> 12 & 15
        o = by_constant(rd(w & 15), w >> 5 & 3, w >> 7 & 31)[0] if reg else str(w & 4095)
        base, sign = rd(rn), '+' if up else '-'
        moved = '(%s%s%s)&4294967295' % (base, sign, o) if o != '0' else base
        L.append('ad=' + (moved if pre else base))
        after = ('ad' if wb else None) if pre else moved
        if not byte:
            L.append('if ad&3:bad(ad,%d)' % pc)
        if load:
            v = '(M[ad>>2]>>(24-8*(ad&3)))&255' if byte else 'M[ad>>2]'
            if after:
                L.append('t=' + v)
                L.append('%s=%s' % (wr(rn), after))
                v = 't'
            L.append('RET ' + v if d == 15 else '%s=%s' % (wr(d), v))
            return d == 15
        if byte:
            L.append('s_=24-8*(ad&3)')
            L.append('M[ad>>2]=M[ad>>2]&(4294967295^(255<<s_))|((%s&255)<<s_)' % rd(d, 12))
        else:
            L.append('M[ad>>2]=%s' % rd(d, 12))
        if after:
            L.append('%s=%s' % (wr(rn), after))
        return False

    def _ldm_stm(self, w, L, rd, wr, pc):
        pre, up, wb, load = (w >> k & 1 for k in (24, 23, 21, 20))
        rn = w >> 16 & 15
        regs = [i for i in range(16) if w >> i & 1]
        k = 4 * len(regs)
        first = {(1, 0): 0, (1, 1): 4, (0, 1): -k, (0, 0): 4 - k}[(up, pre)]
        base = rd(rn)
        L += ['ad=(%s%+d)&4294967295' % (base, first), 'if ad&3:bad(ad,%d)' % pc, 'i=ad>>2']
        if wb:
            L.append('nb=(%s%+d)&4294967295' % (base, k if up else -k))
        if load:
            if wb:
                L.append('%s=nb' % wr(rn))
            for j, r in enumerate(regs):
                L.append('%s=M[i+%d]' % ('npc' if r == 15 else wr(r), j))
            if 15 in regs:
                L.append('RET npc')
            return 15 in regs
        for j, r in enumerate(regs):
            L.append('M[i+%d]=%s' % (j, rd(r, 12)))
        if wb:
            L.append('%s=nb' % wr(rn))
        return False


# ------------------------------------------------------------------------------------------------------------------
# the game

SHIP_FIELDS = C.SHIP_FIELDS[:-1]                    # Ship_Struct.h, in order, after the 12 bytes of link header
SHIP_SIZE = 228
POINTERS = ('who_owns_me', 'what_hit_me', 'who_hit_me', 'target', 'target2', 'target3')
LASER_FIELDS = ('x_pos', 'y_pos', 'z_pos', 'x_pos2', 'y_pos2', 'z_pos2', 'type', 'counter', 'who_owns_me', 'x_vel', 'y_vel',
                'z_vel')
SILENT = ('make_sound sound_playsample sound_stopsample sound_update message_add message_text message_addtimer '
          'message_addweapon message_pilot message_decode message_bonus message_initialise message_addlife UpdateTextInCel '
          'control_searchcamera control_changecamera arm_initialisecache arm_generatemaps armburn_addexplosion '
          'pyramid_initialisegame pyramid_objectdestroyed plot_land_constants printf sprintf vsprintf strcpy').split()
PLOTTING = ('rotate_land update_engine_sounds setup_rotations arm_addmonocel machine_code_flat_land_plot armzsort_add '
            'rotate_sky_node find_2d_distance arm_rendersky rotate_2d_node arm_plotsky plot_stars plot_space_stars plot_planets '
            'machine_code_land_plot').split()
KEYPAD = {1: 0x20000000, 2: 0x10000000, 4: 0x40000000, 8: 0x80000000, 16: 0x02000000}    # flight_sim's key mask -> control pad
KEY_FIRE, KEY_THRUST = 0x08000000, 0x02000000


def divide(m):
    """__rt_sdiv: r1 / r0, remainder in r1"""
    b, a = s32(m.R[0]), s32(m.R[1])
    q = abs(a) // abs(b)
    q = -q if (a < 0) != (b < 0) else q
    m.R[1] = (a - q * b) & M32
    return q


def udivide(m):
    b, a = m.R[0], m.R[1]
    m.R[1] = a % b
    return a // b


def memcpy(m):
    m.write(m.R[0], m.read(m.R[1], m.R[2]))
    return m.R[0]


def memset(m):
    m.write(m.R[0], bytes([m.R[1] & 255]) * m.R[2])
    return m.R[0]


_FILES = None


class Original(Machine):
    """the linked game with a mission loaded, driven with the inputs of our fixtures"""
    silent = SILENT

    def __init__(self, sim, perf, hangars=False):
        """sim: a constructed, not booted oracle: the source of the maps and the graphics file"""
        global _FILES
        super().__init__()
        _FILES = _FILES or object_files()
        stubs = {n: (lambda m: 0) for n in self.silent}
        stubs.update({'__rt_sdiv': divide, '__rt_udiv': udivide, 'memcpy': memcpy, 'memset': memset})
        self.link(_FILES, stubs)
        for n in PLOTTING:
            self.replace(n, lambda m: 0)
        self.replace('scan_poly_map_2', lambda m: m.ww(m.R[2], -1))     # no ground objects to plot
        self.R[13] = 0x7E0000
        S = self.sym
        for name in ('Cosine', 'Tangent'):
            with open(os.path.join(D.RES, 'Data', name), 'rb') as fh:
                self.write(S[name.lower() + '_table'], fh.read())
        self.player = S['ships'] + 12
        self.seed = [a for a in self.areas if a[2] == 'SF_ARMUtils.s.o'][0][0]
        for i, v in enumerate(list(perf[:3]) + list(perf[3])):
            self.ww(S['player_performance'] + 4 * i, v)
        self.boot(sim, hangars)
        self.stick = self.fire = None
        self.keys = 0
        self.can_see = None
        self.before('update_bonus_crystal_adder', Original.inputs)      # the first call after the controls are read
        self.before('explode_ship_from_collision_box', lambda m: m.write(m.R[13] - 1024, bytes(1024)))

    def boot(self, sim, hangars):
        """control_startmission, as far as the simulation needs it"""
        S, mission = self.sym, self.sym['mission']
        with open(os.path.join(D.RES, 'Missions', sim.mission['id'].split('/')[0], 'MISS_' + sim.mission['id'].split('/')[1]),
                  'rb') as fh:
            self.write(mission, fh.read())
        if not hangars:
            self.wb(mission + 32, 0)                                    # hangar_capacity
        self.wb(mission + 12, getattr(sim, 'starting_docked', 0))       # as the oracle flies it
        self.wb(mission + 13, 1)                                        # dock_to_finish: no 'mission completed'
        self.ww(mission + 840, 0)                                       # groundcount
        kept = []
        if hasattr(sim, 'sdbs'):
            import fighter_sim as X
            kept = X.mission_ship_bytes(sim.mission['id'])
        self.sdb0 = mission + 4924 - 72 - 32 * 44                       # ship_special[0]
        self.ww(self.sdb0 - 4, len(kept))                               # special_ships: the ones the oracle has
        for i, (_, e) in enumerate(kept):
            self.write(self.sdb0 + 44 * i, e)
        self.write(S['height_map'], bytes(sim.h))
        self.write(S['poly_map'], bytes(sim.poly))
        self.write(S['graphics_data'], sim.gr.data[:76000])
        self.call('arm_randominit')
        self.call('war_addmissionships', S['player_performance'])
        self.call('setup_tables')
        if self.rs(S['players_ship']) != self.player:
            raise Fault('the player is not in the first slot')
        st = S['status']                                                # status, status_count, status_decrement, lives
        for off, v in ((0, C.STATUS_CONTINUE), (4, -1), (8, 1), (56, 3)):
            self.ww(st + off, v)
        iomap = [self.rw(S['keypad_iomap'] + 4 * i) for i in range(7)]
        cfg = S['configuration']                                        # fire on A, thrust on C, no flip, control pad
        for off, v in ((12, iomap.index(KEY_FIRE)), (14, iomap.index(KEY_THRUST)), (17, 0), (19, 0), (5, 0)):
            self.wb(cfg + off, v)
        self.call('control_initialisecameras')
        for k in (0, 1):                                                # camera_data: 14 longs, view_ship, .., zoom 12
            self.ww(S['camera'] + 56 * k, self.player)
        self.ww(S['camera'] + 12, 1100)

    # ---- fields
    def field(self, a, f):
        return self.rs(a + 12 + 4 * SHIP_FIELDS.index(f))

    def set_field(self, a, f, v):
        self.ww(a + 12 + 4 * SHIP_FIELDS.index(f), v)

    def entries(self, name):
        out, a = [], self.rw(self.sym[name])
        while self.rw(a + 8) == 1:
            out.append(a)
            a = self.rw(a + 4)
        return out

    def slot(self, v):
        return ('slot', (v - self.player) // SHIP_SIZE) if v > 16384 else v

    # ---- a frame
    def inputs(self):
        """the stick and the weapons that are not on the A button, put on the ship after the controls were read"""
        p = self.player
        if self.field(p, 'shields') > 0:
            if self.stick is not None:
                for k, v in zip(('x', 'y', 'z', 'thrust'), self.stick):
                    self.ww(self.sym['players_%s_control' % k], v)
                    self.set_field(p, k + '_control', v)
            if self.fire is not None:
                self.set_field(p, 'fire_request', self.fire)
                self.set_field(p, 'last_fire_request', self.fire)
        if self.can_see is not None:
            self.set_field(p, 'can_see', self.can_see)

    def apply(self, ops):
        p = self.player
        for op in ops:
            k = op[0]
            if k == 'pose':
                for f, v in zip(('x_pos', 'y_pos', 'z_pos', 'x_rot', 'y_rot', 'z_rot', 'x_dir', 'y_dir', 'speed'), op[1:]):
                    self.set_field(p, f, v)
            elif k == 'keys':
                self.keys, self.stick = op[1], None
            elif k == 'stick':
                self.keys, self.stick = 0, op[1:5]
            elif k == 'fire':
                self.fire = op[1]
            elif k == 'shields':
                self.set_field(p, 'shields', op[1])
            elif k == 'target':
                self.set_field(p, 'target', 0 if op[1] is None else self.entries('ships')[op[1]])
            elif k == 'hit':
                self.set_field(self.entries('ships')[op[1]], 'shields', op[2])
            elif k == 'move':
                for f, v in zip(('x_pos', 'y_pos', 'z_pos'), op[2:5]):
                    self.set_field(self.entries('ships')[op[1]], f, v)
            elif k == 'rates':                                          # mission.performances[b]: laser, missile, launch rate
                for i, v in enumerate(op[2:5]):
                    self.ww(self.sym['mission'] + 44 + 76 * op[1] + 64 + 4 * i, v)
            elif k == 'ammo':
                self.ww(self.rw(p + 12 + 4 * SHIP_FIELDS.index('performance')) + 12 + 4 * op[1], op[2])
            elif k == 'pods':
                for _ in range(op[1]):
                    self.call('add_wing_pod', p)
            elif k == 'view':
                self.ww(self.sym['camera'] + 56 + 16, 1 if op[1] == 'cockpit' else 0)      # camera[1].type
            else:
                raise KeyError(k)

    def frame(self, ops, draw):
        self.apply(ops)
        pad = sum(v for k, v in KEYPAD.items() if self.keys & k)
        self.call('update_frame', pad)
        self.call('status_updatestatus')
        self.mushrooms()
        if draw:                                                        # Star3000.c:655-665
            dead = self.rs(self.sym['status']) in (C.STATUS_CRASHED, C.STATUS_GAMEOVERWAIT)
            self.call('draw_frame', 0 if dead else 1)

    def mushrooms(self):
        for a in self.entries('smokes'):                                # MEDIUM_MUSHROOM_CLOUD, see the top
            if self.rs(a + 44) == 10 and self.rs(a + 36) > 100:
                self.ww(a + 36, 8)
        return 0

    # ---- comparison
    def ship_row(self, a):
        out = []
        for i, f in enumerate(SHIP_FIELDS):
            v = self.rs(a + 12 + 4 * i)
            if f == 'performance':
                v = v != 0
            elif f == 'special_data':
                v = (v - self.sdb0) // 44 if 0 <= v - self.sdb0 < 32 * 44 else \
                    {0: None, self.sym['player_special_data']: 'player', self.sym['pleb_special_data']: 'pleb'}[v]
            elif f in POINTERS:
                v = self.slot(v)
            out.append(v)
        return out

    def differences(self, sim, camera):
        out, S = [], self.sym
        slot = lambda v: ('slot', (v - C.ADDR_BASE) // C.ADDR_STEP) if v > 16384 else v  # noqa: E731
        if (self.rw(self.seed), self.rw(self.seed + 4)) != (sim.rng.s1, sim.rng.s2):
            out.append('random seeds')
        ours, theirs = sim.ships.active(), self.entries('ships')
        if [n.id for n in ours] != [(a - self.player) // SHIP_SIZE for a in theirs]:
            out.append('ships list: slots %s, ours %s' % ([(a - self.player) // SHIP_SIZE for a in theirs], [n.id for n in ours]))
        else:
            for n, a in zip(ours, theirs):
                for f, v in zip(SHIP_FIELDS, self.ship_row(a)):
                    w = getattr(n.d, f)
                    if f == 'performance':
                        w = w is not None
                    elif f in POINTERS:
                        w = slot(s32(w))
                    elif f == 'can_see':
                        if not camera or (n.d.type >> 4) not in (0, 1, 2):  # ours keeps it for the player and the ships
                            continue
                    elif f == 'special_data':
                        w = getattr(w, 'i', w)
                    else:
                        w = s32(w)
                    if v != w:
                        out.append('slot %d type %d %s: %s, ours %s' % (n.id, n.d.type, f, v, w))
        a = [[self.slot(v) if k == 8 else v for k, v in enumerate(self.rs(x + 12 + 4 * k) for k in range(12))]
             for x in self.entries('lasers')]
        b = [[slot(s32(getattr(n.d, k))) if k == 'who_owns_me' else s32(getattr(n.d, k)) for k in LASER_FIELDS]
             for n in sim.lasers.active()]
        if a != b:
            out.append('lasers: %d, ours %d' % (len(a), len(b)))
        for name, buf in (('height_map', sim.h), ('poly_map', sim.poly), ('collision_map', sim.coll)):
            if self.read(S[name], len(buf)) != bytes(buf):
                out.append(name)
        st = S['status']
        a = {'score': self.rs(st + 48), 'lives': self.rs(st + 56), 'status': self.rs(st)}
        for k, v in a.items():
            if v != getattr(sim, k):
                out.append('%s: %s, ours %s' % (k, v, getattr(sim, k)))
        for sd in getattr(sim, 'sdbs', ()):
            at = self.sdb0 + 44 * sd.i
            for k, off in sd.FIELDS:
                if self.rb(at + off) != getattr(sd, k):
                    out.append('data block %d %s: %s, ours %s' % (sd.i, k, self.rb(at + off), getattr(sd, k)))
            v = self.rs(at + 28)
            path = v - (S['mission'] + 1360)                            # a flight path: its address there, its number here
            if path % 260 == 0 and 0 <= path < 8 * 260 and sd.mode == 1 and path // 260 == sd.command:
                continue
            if self.slot(v) != slot(s32(sd.command)):
                out.append('data block %d command_address: %s, ours %s' % (sd.i, self.slot(v), slot(s32(sd.command))))
        if hasattr(sim, 'sdbs'):
            a = self.rs(st + 32), self.rs(st + 36), self.rb(st + 69)
            b = sim.friendly_fire, sim.enemy_aircount, sim.flag_allshipdead & 255
            if a != b:
                out.append('friendly fire, enemy ships, ships to destroy: %s, ours %s' % (a, b))
            a = [self.slot(self.rs(S['formation'] + 16 * k)) for k in range(1, 8)] + [self.slot(self.rs(st + 88))] + \
                [self.rs(S['docked'] + 4 * k) for k in (0, 2, 3)]
            b = [slot(v) for v in sim.formation[1:] + [sim.docked]] + [sim.dock_this_frame, sim.dock_counter, sim.dock_status]
            if a != b:
                out.append('formation, docked: %s, ours %s' % (a, b))
        if camera:
            a = tuple(self.rs(S['camera_%s_position' % k]) for k in 'xyz')
            if a != (sim.camera.x, sim.camera.y, sim.camera.z):
                out.append('camera: %s, ours %s' % (a, (sim.camera.x, sim.camera.y, sim.camera.z)))
        return out


class OriginalBattle(Original):
    """game_demo() itself: its loop, its camera, its end. The oracle flies along from inside the call that reads the control pad"""
    silent = [n for n in SILENT if n != 'control_searchcamera'] + (
        'screen_base screen_update armburn_updateexplosions arm_updatecache armtex_updateall message_update '
        'controlpad_constant').split()
    FILES = 'load_mission load_missionfiles load_gamecels load_backdrop menuswitch_next controlpad_debounce'.split()

    def __init__(self, sim, seeds):
        self.seeds = seeds
        super().__init__(sim, C.RESET_PERF, hangars=True)

    def link(self, files, stubs):
        self.place = {'ships': (0x3b19c) & 255}                         # as in the released executable: fighter_sim.LASER_LEVEL_AT
        super().link(files, stubs)

    def boot(self, sim, hangars):
        S, mission = self.sym, self.sym['mission']
        set_, name = sim.mission['id'].split('/')

        def load_mission(m):
            with open(os.path.join(D.RES, 'Missions', set_, 'MISS_' + name), 'rb') as fh:
                self.write(mission, fh.read())
            return 1

        def load_missionfiles(m):
            self.write(S['height_map'], bytes(sim.h))
            self.write(S['poly_map'], bytes(sim.poly))
            self.write(S['graphics_data'], sim.gr.data[:76000])
            return 1

        def randominit(m):
            self.ww(self.seed, self.seeds[0])
            self.ww(self.seed + 4, self.seeds[1])
            return 0
        self.sdb0 = mission + 4924 - 72 - 32 * 44
        self.wb(S['planet_info'] + 17, int(sim.which_set == D.SPACE_GFX))         # space_mission: Space.info
        for n in self.FILES:
            self.replace(n, {'load_mission': load_mission, 'load_missionfiles': load_missionfiles}.get(n, lambda m: 0))
        self.replace('arm_randominit', randominit)
        self.replace('message_update', lambda m: self.mushrooms())      # between status_updatestatus and draw_frame
        self.ww(S['status'] + 56, 3)
        self.call('control_initialisecameras')

    def fly(self, booted, frames):
        """-> (frames that agree, differences)"""
        out = [0, ['the original never read the pad']]

        def frame(m):
            booted.tick()
            out[1] = self.differences(booted, True) if out[0] < frames else ['the original goes on after %d frames' % frames]
            if out[1]:
                return 1                                                # a key: it stops
            out[0] += 1
            return 0
        self.replace('controlpad_debounce', frame)
        self.limit = 1 << 40
        self.call('game_demo')
        if not out[1] and out[0] < frames:
            out[1] = ['the original ended after %d frames' % out[0]]
        return tuple(out)

    def differences(self, sim, camera):
        out, c, at = super().differences(sim, camera), sim.camera, self.sym['camera']
        import fighter_sim as X
        a = [self.slot(self.rs(at))] + [self.rs(at + 4 * k) for k in (1, 4, 5, 6, 13)]
        b = [('slot', c.ship.id), c.x_rot, X.CAMERA_NUMBER[c.type], c.side, c.instance, c.counter]
        if a != b:
            out.append('camera[0] ship, x_rot, type, view, instance, counter: %s, ours %s' % (a, b))
        return out


STATUS_LONGS = ('status', 'status_count', 'status_dec', None, None, None, 'clock1', 'clock2', 'friendly_fire', 'enemy_aircount',
                'enemy_groundcount', None, 'score', 'clock3', 'lives', None, 'formation_mode')                        # SF_Status.h
STATUS_CHARS = ('flag_allgrounddead', 'flag_allshipdead', 'flag_defendland', 'flag_waitingtodock', 'pickup_count', 'pickups[0]',
                'pickups[1]', 'pickups[2]', 'pickups[3]', 'fast_crystals', 'mega_ship', 'chain_next', 'chain_timer', 'display_lives')


class OriginalMission(Original):
    """game_play(): control_startmission on the whole mission file, the update_frame before the loop, then the loop's calls. What the
    loop asks the control pad for (map, camera, weapon, menu) is left out; the orders call the menu's own functions"""
    silent = [n for n in SILENT if n not in ('control_searchcamera', 'control_changecamera')] + ['message_addcamera']
    ORDERS = {'normal': ('menu_changeformmode', 0), 'aggressive': ('menu_changeformmode', 1), 'defensive': ('menu_changeformmode', 2),
              'regroup': ('menu_formationgroup', 0), 'attack': ('menu_formationattack', 1)}

    def link(self, files, stubs):
        self.place = {'ships': (0x3b19c) & 255}                         # as in the released executable: fighter_sim.LASER_LEVEL_AT
        super().link(files, stubs)

    def boot(self, sim, hangars):
        S, mission = self.sym, self.sym['mission']
        set_, name = sim.mission['id'].split('/')
        with open(os.path.join(D.RES, 'Missions', set_, 'MISS_' + name), 'rb') as fh:
            data = fh.read()
        self.write(mission, data)
        self.sdb0 = mission + 4924 - 72 - 32 * 44                       # ship_special[0]
        planet = data[808:824].split(b'\0')[0].decode('latin1')         # mission.planettype
        self.write(S['planet_info'], next(v for k, v in from_history(INFO).items() if k.lower() == ('%s/%s.info' % (INFO, planet)).lower())[:24])
        self.write(S['height_map'], bytes(sim.h))
        self.write(S['poly_map'], bytes(sim.poly))
        self.write(S['graphics_data'], sim.gr.data[:76000])
        self.ww(S['status'] + 56, 3)                                    # control_startgame: lives
        iomap = [self.rw(S['keypad_iomap'] + 4 * i) for i in range(7)]
        cfg = S['configuration']                                        # fire on A, thrust on C, no flip, control pad
        for off, v in ((12, iomap.index(KEY_FIRE)), (14, iomap.index(KEY_THRUST)), (17, 0), (19, 0), (5, 0)):
            self.wb(cfg + off, v)
        self.call('control_initialisecameras')
        self.call('control_startmission', 0)
        if self.rs(S['players_ship']) != self.player:
            raise Fault('the player is not in the first slot')

    def apply(self, ops):
        for op in ops:
            if op[0] == 'order':
                self.call(*self.ORDERS[op[1]])
            elif op[0] == 'lock':
                self.set_field(self.player, 'target', op[1])
            else:
                super().apply([op])

    def frame(self, ops, draw):
        S = self.sym
        self.apply(ops)
        self.call('update_frame', sum(v for k, v in KEYPAD.items() if self.keys & k))
        self.call('status_updatestatus')
        self.mushrooms()
        cam = self.rs(S['status'] + 12)                                 # Star3000.c:648-662
        if self.rs(S['status']) in (C.STATUS_CRASHED, C.STATUS_GAMEOVERWAIT):
            cam = 0
        elif self.rs(S['camera'] + 56 * cam + 24) == -1:
            cam = 1
        self.call('draw_frame', cam)

    def differences(self, sim, camera):
        out, S, st, mission = super().differences(sim, camera), self.sym, self.sym['status'], self.sym['mission']
        have = {k: self.rs(st + 4 * i) for i, k in enumerate(STATUS_LONGS) if k}
        have.update({k: self.rb(st + 68 + i) for i, k in enumerate(STATUS_CHARS)})
        want = {k: getattr(sim, k) for k in have if hasattr(sim, k)}
        want.update({'pickups[%d]' % i: sim.pickups[i] for i in range(4)})
        want['flag_allgrounddead'] &= 255
        want['flag_allshipdead'] &= 255
        for k, off in (('mission_timer', 20), ('defence_timer', 24), ('scanner_bust', 15), ('hits_allowed', 34), ('dock_to_finish', 13)):
            have[k], want[k] = (self.rs if k.endswith('timer') else self.rb)(mission + off), getattr(sim, k)
        have['ground objects'] = [list(self.read(mission + 844 + 4 * i, 4)) for i in range(len(sim.ground))]
        want['ground objects'] = [list(g) for g in sim.ground]
        have["the pilot's own block"] = [self.rs(S['player_performance'] + 4 * i) for i in range(16)]
        want["the pilot's own block"] = sim.player_perf.words()[:16]
        have['the block flown'] = [self.rs(self.rw(self.player + 12 + 4 * SHIP_FIELDS.index('performance')) + 4 * i) for i in range(16)]
        want['the block flown'] = sim.player.performance.words()[:16]
        for k, v in want.items():
            if have[k] != v:
                out.append('%s: %s, ours %s' % (k, have[k], v))
        return out


def compare(name, fresh, booted, perf, inputs, frames, can_see=None, camera=False, original=Original):
    """replays recorded inputs on both sides -> (frames that agree, differences)"""
    o = original(fresh, perf, hangars=camera)
    o.can_see = can_see
    o.call('update_frame', 0)                                           # Star3000.c:593, before the loop
    by_frame = {r[0]: r[1:] for r in inputs}
    for f in range(1, frames + 1):
        ops = by_frame.get(f, [])
        booted.tick(ops)
        o.frame(ops, camera)
        d = o.differences(booted, camera)
        if d:
            return f - 1, d
    return frames, []


def job(j):
    t = time.time()
    try:
        if j[0] == 'flight':
            _, mapname, i = j
            rec = F.fly(mapname, i)
            name, frames = '%s:%d' % (mapname, i), F.FRAMES
            good, d = compare(name, F.Flight(mapname), F.new_flight(mapname, rec.perf, rec.can_see), rec.perf, rec.inputs,
                              frames, can_see=rec.can_see)
        elif j[0] == 'mission':
            import space_sim as Y
            _, mid, name = j
            with open(os.path.join(D.ROOT, 'tests', 'fixtures', 'space_%s.json' % mid.replace('/', ''))) as fh:
                fl = json.load(fh)['flights'][name]
            inputs, frames = json.loads(zlib.decompress(base64.b64decode(fl['inputs']))), fl['frames']
            perf = fl['perf'][:3] + [fl['perf'][3:]]
            sim = Y.Mission(mid)
            sim.player_perf = C.Perf(perf, 'normal')
            sim.boot()
            name = '%s:%s' % (mid, name)
            good, d = compare(name, Y.Mission(mid), sim, perf, inputs, frames, camera=True, original=OriginalMission)
        elif j[0] == 'battle':
            import fighter_sim as X
            _, mid, i = j
            seeds = X.BATTLE_SEEDS[i]
            name, frames = '%s:%d' % (mid, i), X.BATTLE_FRAMES
            sim = X.DemoBattle(mid, seeds)
            sim.boot()
            good, d = OriginalBattle(X.DemoBattle(mid), seeds).fly(sim, frames)
        else:
            import fighter_sim as X
            _, mapname, scn = j
            run = X.run_scenario(mapname, scn)
            name, frames = '%s:%s' % (mapname, scn), len(run.vecs) - 1
            good, d = compare(name, X.fresh(mapname), X.booted(mapname, run.perf), run.perf, run.inputs, frames, camera=True)
    except Fault as e:
        return '%s:%s' % (j[1], j[2]), 0, 1, ['the original stopped: %s' % e], time.time() - t
    return name, good, frames, d, time.time() - t


def calls(fn):
    fresh = F.Flight(F.MAPS[0])
    o = Original(fresh, (4, 4, 4, (3, 10, 10, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0)))
    names = {v: k for k, v in o.sym.items()}
    a = o.sym[fn]
    end = next((x for x, _ in o.fn if x > a), a + 4096)
    for at in range(a, end, 4):
        w = o.rw(at)
        if (w >> 24) & 15 == 11 and at not in o.adrl:
            d = w & 0xFFFFFF
            print('+%x  %s' % (at - a, names.get((at + 8 + 4 * (d - (1 << 24) if d >> 23 else d)) & M32, '?')))


def main(argv):
    if not os.path.isdir(os.path.join(CLONE, '.git')):
        D.dent_sim.need_original()
        sys.exit('arm_referee needs the clone with its history: git clone https://github.com/trapexit/3do-star-fighter source/3do-star-fighter (or SF_CLONE)')
    if argv and argv[0] == 'calls':
        return calls(argv[1])
    kind = argv[0] if argv else 'all'
    if kind not in ('all', 'flights', 'fighters', 'battles', 'missions'):
        print(__doc__.encode('ascii', 'replace').decode('ascii'))
        sys.exit(2)
    jobs = []
    if kind in ('all', 'fighters'):
        import fighter_sim as X
        jobs += [('fighters', m, s[0]) for m in X.MAPS for s in X.SCENARIOS[m]
                 if len(argv) < 2 or '%s:%s' % (m, s[0]) in argv[1:] or m in argv[1:]]
    if kind in ('all', 'missions'):
        import space_sim as Y
        jobs = [('mission', m, s[0]) for m, scripts in Y.SCRIPTS.items() for s in scripts
                if len(argv) < 2 or '%s:%s' % (m, s[0]) in argv[1:] or m in argv[1:]] + jobs
    if kind in ('all', 'battles'):                                      # the longest first
        import fighter_sim as X
        jobs = [('battle', m, i) for m in X.BATTLES + ('D/1',) for i in range(len(X.BATTLE_SEEDS))
                if len(argv) < 2 or '%s:%d' % (m, i) in argv[1:]] + jobs
    if kind in ('all', 'flights'):
        jobs += [('flight', m, i) for m in F.MAPS for i in range(F.FLIGHTS)
                 if len(argv) < 2 or '%s:%d' % (m, i) in argv[1:] or m in argv[1:]]
    from concurrent.futures import ProcessPoolExecutor
    t, good, frames, bad = time.time(), 0, 0, 0
    with ProcessPoolExecutor(min(F.workers(), len(jobs)) or 1) as ex:
        for name, ok, n, d, sec in ex.map(job, jobs):
            frames += ok
            if d:
                bad += 1
                print('DIFFERENT %s: %d of %d frames agree, then' % (name, ok, n))
                for x in d[:8]:
                    print('    ' + x)
            else:
                good += 1
                if len(jobs) <= 20:
                    print('identical %s: %d frames (%.1f s)' % (name, n, sec))
    print('%d of %d runs identical to the original\'s machine code, %d frames, %.0f s' % (good, len(jobs), frames, time.time() - t))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    main(sys.argv[1:])

# made with ❤ by idlebg.com
