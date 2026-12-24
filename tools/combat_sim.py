"""Reference port of Star Fighter (3DO, 1995) combat (M5) - the oracle for demo/js M5 (sf_combat.js / sf_game.js).

Written straight from the C / ARM sources in source/final_code/ (and the original data files), without looking at the
JS port or its specs. It builds on this lane's earlier oracles: tools/destr_sim.py (static destruction, bits, smoke,
explosion queue, sections, SF_ARMLink.s lists, rotate_node_from_c), tools/dent_sim.py (dent_ground, arm_random) and
tools/rack_sim.py (bonus_addpickup + crystal_awards).

Ported here (every arm_random draw in the original order, 32-bit wrap everywhere):
  Update_Frame.c     update_frame (turret mode, see below), the dead-player branch, comets roll
  SF_Status.c        status_register, status_updatestatus (+ the CRASHED respawn), control_gameover (SF_Control.c)
  Ship_Control.c     ship_control (collision, damage, counter, the whole fire block), add_ship, parachute_control
  Weapons.c          weapon_control, add_air_to_ground, air_to_air_control, add_air_to_air, add_sam, mega bomb,
                     mines, wing_pod_control, add_wing_pod
  Laser_Control.c    laser_update, aim_laser, add_laser, start/stop/update_beam_lasers, small_fighter_lasers
  Setup_Tables.c     the 32 beam segments (sorttolist + suspend), missile_aim fix, ground rates, hangar capacity
  Ground_Control.c   ground_update;  Maths_Stuff.s scan_poly_map, target_finder, find_rotation, divide
  Collision_Update.c collision_update, bonus/parachute/missile/small_ship_collision
  SF_War.c           war_updatemissionships (only the player has an SDB), ship_setmultipletargets
  SF_ARMLink.s       armcol_collisioncheck (both halves), armlink_suspenditem / releaseitem (+ destr_sim's list ops)
  Collision.s        bonus_collision_ref (set by check_collision_boxes)
  SF_Bonus.c         bonus_addpickup (rack_sim), awards, bonus_parachute, bonus_wingpod, megasetup start/cancel,
                     deletewingpods, bonus_downgrade_ship;  SF_ARMUtils.s arm_randomvalue
  Bonus_Control.c    bonus_control, add_bonus, update_bonus_crystal_adder, add_bonus_from_collision_box
  Explosion.c        explode_ship (all classes that occur), explode_ship_from_collision_box (ship + section paths,
                     crystals), add_ship_explosion_section, ship_explosion_section_control, explode_static_from_
                     collision_box crystals (add_bonus is real now)
  SF_Control.c       control_registerdeath;  Ship_Command.c small_ship_damaged, small_fighter_damage_wobble
  SF_Message.c       message_addscore's extra life (checked once per frame, see DEMO CHOICES)

DEMO CHOICES (invented on the JS side, mirrored exactly - part of the test contract): no mission is loaded; the first
mission (T, E, M, H, D; MISS_n ascending) whose location_variation equals the map name gives difficulty,
ground_lasertype and defence_timer; hangar capacity forced to 0; power-on globals; the invented spawn; turret mode
(the flight model, check_shippy_collision, ramming and thrust are skipped); can_see 0; no comets (the roll is drawn);
game over -> GAMEOVERWAIT 64 -> (invented) reset performance, 3 lives, CRASHED respawn steps; extra life checked at
the end of status_updatestatus; no mission objectives (no MISSIONCOMPLETED).
Argument evaluation order: the ARM C compiler evaluates call arguments right to left - verified in the original
object file SF3000/SFlib/SF_Status.c.o (the parachute's add_ship(arm_random(), arm_random(), ...) draws y first).

THE TEST FRAME: inputs (pose, target, fire/thrust, ammo, pods, kill) -> update_frame -> status_updatestatus ->
bonus_addpickup(fed ids). The pre-loop frame (game start) is update_frame(0) only.

Not modelled (unreachable with the demo's choices; the oracle raises if a scenario gets there): big ships, cars,
satellites, docking, comets, the hidden destroy-order jackpot, mission objectives / timer. Enemy fighters, mines and
multi-missiles are behind a gate: the hangar capacity is 0 here (the hangar roll is drawn, nothing launches), so mines
and multi-missiles find no enemy SDB ship. tools/fighter_sim.py opens the gate; tools/flight_sim.py flies the player.

SCENARIOS (reactive scripts: inputs are generated from the oracle state and stored in the fixture; see SCENARIOS,
REQUIRED for the coverage each must reach). A missile that reads a ships-list slot reused after its target died is
the accepted JS deviation: scenarios are designed around it (target_ops clears the player's lock; scn_weapons has
variants that run_scenario tries until no missile reads a reused slot).

    python tools/combat_sim.py                          # self-tests
    python tools/combat_sim.py --make-fixtures [MAP|units ...]   # writes tests/fixtures/combat_*.json
    python tools/combat_sim.py --trace MAP:SCENARIO FROM TO      # per-frame dump, the same text as
                                                        # COMBAT_TRACE=MAP:SCENARIO:FROM:TO node tests/combat_test.js
    python tools/combat_sim.py --list [MAP[:SCENARIO]]  # scenarios, inputs, notes, coverage counters

made with ❤ by idlebg.com
"""
import base64, copy, json, os, struct, sys, zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import destr_sim as D  # noqa: E402
import rack_sim  # noqa: E402
from dent_sim import XorShift32, fnv1a, load_map  # noqa: E402
from destr_sim import (s32, asr, cdiv, u32le, M32, MIN32, ROT_LIMIT, COS, SIN, rotate_node_from_c,  # noqa: E402
                       ArmList, BONUS, PARACHUTE, PLAYERS_SHIP, SMALL_SHIP, BIG_SHIP, SATELLITE, WEAPON, CAR,
                       SECTION, SHIP_SECTION, PARACHUTE_NO_EXPLODE, STYLE_NORMAL, STYLE_MEGA_BOMB,
                       STYLE_LOADS_OF_BITS, GROUP_0, GROUP_1, GROUP_2, GROUP_3, GROUP_4, GROUP_5, SPACE_GFX,
                       DEATH_STAR, EARTH_LAND, MISSILE_SMOKE, LASER_HIT_SMOKE, WING_POD_SMOKE,
                       SMALL_EXPLOSION_SMOKE, BIG_EXPLOSION_SMOKE, SMALL_DAMAGE_SMOKE, SECTION_SMOKE)

sys.setrecursionlimit(50000)

ROOT = D.ROOT
RES = D.RES
FINAL = D.FINAL
FIXDIR = D.FIXDIR

# ------------------------------------------------------------------------------------------------------------------
# constants (headers)

# Ship_Struct.h
WEAPON_NOTHING = 255
W_LASER, W_ATG, W_ATA, W_MEGA, W_BEAM, W_MULTI, W_MINE, W_ECM = range(8)
W_WING_POD, W_LAUNCH = 11, 12
DAMAGE_NOTHING, DAMAGE_SLIGHT, DAMAGE_MEDIUM, DAMAGE_BAD, DAMAGE_VERY_BAD = range(5)
DAMAGE_COUNTER = {1: 30, 2: 50, 3: 70, 4: 90}
DAMAGE_MEDIUM_COUNTER = 50
DAMAGE_HILL_BOUNCE_BIT = 1 << 8
COMMAND_ATTACK_FAR = 17
# Weapons.h
AIR_TO_GROUND, AIR_TO_AIR, MINE, MEGA_BOMB, WING_POD, SAM_TO_AIR = 96, 97, 98, 99, 100, 101
POD_1, POD_2, POD_3, POD_4 = 1, 2, 4, 8
# Laser_Control.h
BEAM_LASER = 7
LT_SMALL_SHIP, LT_GUN_BASE = 0, 1
MAX_LASERS = 256
# SF_Status.h
STATUS_ZOOMIN, STATUS_CONTINUE, STATUS_MISSIONCOMPLETED, STATUS_CRASHED, STATUS_GAMEOVERWAIT, STATUS_GAMEOVER, \
    STATUS_MISSIONCOMPLETEDWAIT = range(7)
STATUS_NAMES = {1: 'continue', 3: 'crashed', 4: 'gameoverwait', 5: 'gameover'}
# Setup_Tables.h
SAM_FIRE_RATE, LASER_FIRE_RATE = 650, 800
# SF_War.h
WAR_SR_LOCAL = 40 << 24
SDB_SIDE_ENEMY, SDB_SIDE_FRIEND = 0, 1
# SF_Bonus.c
MAX_NICEAWARDS = 18

ADDR_BASE, ADDR_STEP = 0x100000, 0x100        # invented ship_stack addresses (> 16384): the player (node 0) = 1048576
PLAYER_ADDR = ADDR_BASE

# Star3000.c
RESET_PERF = (0, 0, 2, (2, 10, 10, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0))
MEGA_PERF = (7, 7, 7, (7, 1000, 1000, 1000, 1000, 1000, 1000, 50, 0, 0, 0, 0, 0))


class Perf:
    __slots__ = ('engine', 'control', 'shields', 'weapons', 'name')

    def __init__(self, src, name):
        self.engine, self.control, self.shields, w = src
        self.weapons = list(w)
        self.name = name

    def words(self):
        return [self.engine, self.control, self.shields] + list(self.weapons)


def addr(node):
    return ADDR_BASE + node.id * ADDR_STEP


# ------------------------------------------------------------------------------------------------------------------
# data: tangent table, graphics records (statics' laser / missile / aim; ships 0..127), missions

_TAN = None


def tan_table():
    global _TAN
    if _TAN is None:
        raw = open(os.path.join(RES, 'Data', 'Tangent'), 'rb').read()
        _TAN = struct.unpack('>%di' % (len(raw) // 4), raw)
        assert len(_TAN) == 1025
    return _TAN


class Rec:
    """graphics_details record + the lists hanging off it (Graphic_Struct.h), from the big-endian file."""
    __slots__ = ('idx', 'raw', 'score', 'boxes', 'box_counter', 'nodes', 'node_counter', 'lasers', 'missiles',
                 'ship_data', 'missile_aim', 'sections')


def _decode_rec(d, base, i):
    L = lambda o: struct.unpack_from('>i', d, o)[0]   # noqa: E731
    off = base + i * 64
    raw = [L(off + 4 * k) for k in range(16)]
    r = Rec()
    r.idx, r.raw, r.score = i, raw, raw[1]
    r.boxes = r.nodes = r.lasers = r.missiles = r.ship_data = r.sections = None
    r.box_counter = r.node_counter = None
    r.missile_aim = raw[14]
    if raw[4]:
        a = base + raw[4]
        r.box_counter = L(a)
        r.boxes = []
        for k in range(max(r.box_counter, 0) + 1):
            b = a + 12 + 28 * k
            bx = D.Box()
            bx.type, bx.colour, bx.group = d[b], d[b + 1], d[b + 2]
            bx.x, bx.y, bx.z, bx.x2, bx.y2, bx.z2 = (L(b + 4 + 4 * j) for j in range(6))
            r.boxes.append(bx)
    if raw[3]:
        a = base + raw[3]
        r.node_counter = L(a)
        r.nodes = [tuple(L(a + 12 + 36 * k + 4 * j) for j in range(9)) for k in range(max(r.node_counter + 1, 0))]
    if raw[9]:
        a = base + raw[9]
        c = L(a)
        r.lasers = (c, [tuple(L(a + 4 + 12 * k + 4 * j) for j in range(3)) for k in range(c + 1)])
    if raw[10]:
        a = base + raw[10]
        c = L(a)
        r.missiles = (c, [tuple(L(a + 4 + 12 * k + 4 * j) for j in range(3)) for k in range(c + 1)])
    if raw[11]:
        a = base + raw[11]
        r.ship_data = tuple(L(a + 4 * j) for j in range(4))
    if raw[15]:
        g = base + raw[15]
        r.sections = []
        for gi in range(7):
            go = L(g + 4 * gi)
            if not go:
                r.sections.append(None)
                continue
            s = base + go
            c = L(s)
            r.sections.append([tuple(L(s + 4 + 40 * k + 4 * j) for j in range(10)) for k in range(c + 1)])
    return r


class GfxRecs:
    def __init__(self, name):
        d = open(os.path.join(RES, 'Graphics', name), 'rb').read()
        self.data = d
        h = struct.unpack_from('>4i', d, 0)
        self.sbase = h[0] >> 2 << 2
        self.shbase = h[1] >> 2 << 2
        self.statics = [_decode_rec(d, self.sbase, i) for i in range(64)]
        for r in self.statics:              # Setup_Tables.c: missile_aim < 1<<22 -> 1<<22 (first relocation)
            if r.missile_aim < (1 << 22):
                r.missile_aim = 1 << 22
        self.ships = [_decode_rec(d, self.shbase, i) for i in range(128)]

    def static_aim(self, t):
        if not 0 <= t < 64:
            raise RuntimeError('missile_aim of static type %d: outside the 64 static records (avoid this target)' % t)
        return self.statics[t].missile_aim


_GR = {}


def gfx_recs(name):
    if name not in _GR:
        _GR[name] = GfxRecs(name)
    return _GR[name]


MISSION_SETS = 'TEMHD'


def mission_for(mapname):
    """demo choice 1: the first mission whose location_variation folder equals the map name."""
    root = os.path.join(RES, 'Missions')
    for s in MISSION_SETS:
        d = os.path.join(root, s)
        if not os.path.isdir(d):
            continue
        for f in sorted((f for f in os.listdir(d) if f.startswith('MISS_')), key=lambda f: int(f[5:])):
            b = open(os.path.join(d, f), 'rb').read()
            assert len(b) == 4924
            t = b[-72:]
            loc = t[32:52].split(b'\0')[0].decode('latin1')
            var = t[52:72].split(b'\0')[0].decode('latin1')
            if (loc + '_' + var).upper() == mapname.upper():
                return {'id': '%s/%s' % (s, f[5:]), 'defence_timer': struct.unpack_from('>i', b, 24)[0],
                        'difficulty': struct.unpack_from('>i', b, 28)[0], 'hangar_capacity_file': b[32],
                        'ground_lasertype': struct.unpack_from('b', b, 33)[0],
                        'mission_timer_file': struct.unpack_from('>i', b, 20)[0]}
    return None


# ------------------------------------------------------------------------------------------------------------------
# Maths_Stuff.s


def divide(a, b):
    """Maths_Stuff.s divide: sign of the quotient = sign(a) xor sign(b); |a| // |b| (shift-subtract); b == 0 -> &7FFFFFFF"""
    a, b = s32(a), s32(b)
    neg = (a < 0) != (b < 0)
    a, b = abs(a) & M32, abs(b) & M32
    q = 0x7FFFFFFF if b == 0 else a // b
    return s32(-q if neg else q)


def _tan(q):
    if not 0 <= q <= 1024:
        raise IndexError('tangent_table[%d]' % q)
    return tan_table()[q]


def find_rotation(r0, r1):
    r0, r1 = s32(r0), s32(r1)
    if r0 == 0 and r1 == 0:
        return 0
    r11, r12 = r0, r1
    r9, r10 = abs(r11), abs(r12)
    if r9 > r10:
        r6 = _tan(divide(r10 << 10, r9))
        if r11 < 0:                                         # East
            return r6 + 256 * 1024 if r12 < 0 else 256 * 1024 - r6
        return r6 + 768 * 1024 if r12 >= 0 else 768 * 1024 - r6   # West
    r6 = _tan(divide(r9 << 10, r10))
    if r12 > 0:                                             # North
        r0 = r6 if r11 < 0 else -r6
        return r0 + 1024 * 1024 if r0 < 0 else r0
    return r6 + 512 * 1024 if r11 >= 0 else 512 * 1024 - r6       # South


def target_finder(x_pos, y_pos, z_pos, x_aim, y_aim, z_aim):
    """-> (x_rot, y_rot, distance) exactly as the asm (words 6, 7, 8 of target_struct)"""
    dx = asr(s32(x_aim - x_pos), 14)
    dy = asr(s32(y_pos - y_aim), 14)
    dz = asr(s32(z_pos - z_aim), 14)
    xr = find_rotation(dx, dy)
    i = asr(xr, 10)
    c, s = abs(COS(i)), abs(SIN(i))
    xy = asr(s32(s32(abs(dy) * c) + s32(abs(dx) * s)), 12)
    yr = find_rotation(dz, xy)
    i = asr(yr, 10)
    c, s = abs(COS(i)), abs(SIN(i))
    dist = s32(s32(s32(s * abs(dz)) + s32(c * xy)) << 2)
    return xr, yr, dist


def scan_poly_map(poly, r0, r1):
    """Maths_Stuff.s scan_poly_map: 8 words x 32 rows from (x & ~3, y), wrapping; refs of bytes 1..8 in order"""
    r0 &= ~3
    out = []
    r12 = 31
    while True:
        r11 = 31
        while True:
            r4 = r0 + (r1 << 7)
            for k in range(4):
                v = poly[r4 + k]
                if v != 0 and v <= 8:
                    out.append(r4 + k)
            r11 -= 4
            if r11 >= 0:
                r0 = (r0 + 4) & 127
                continue
            break
        r0 -= 28
        if r0 < 0:
            r0 &= 127
        r12 -= 1
        if r12 >= 0:
            r1 = (r1 + 1) & 127
            continue
        break
    return out


def arm_randomvalue(rng, n):
    """SF_ARMUtils.s arm_randomvalue: one arm_random, bits 15..0 added greedily, dropped if the sum > n (signed)"""
    r2 = rng.next()
    v = 0
    bit = 1 << 16
    while True:
        bit >>= 1
        if bit == 0:
            return v
        if r2 & bit:
            v += bit
            if v > n:
                v -= bit


def armcol_lasers(lasers, ships, own):
    """SF_ARMLink.s armcol_collisioncheck, laser half only (the ship-ship half never moves the laser pointer).
    lasers: [(x, y, z, owner)], ships: [(x, y, z, collision_size, who_owns_me, self_addr)] in list order,
    own(owner) -> the owning ship's who_owns_me. Returns [(laser index, ship index)] in temp_store order."""
    out = []
    nl, ns = len(lasers), len(ships)

    def ab(v):
        v = s32(v)
        return s32(-v) if v < 0 else v
    li = 0
    for si in range(ns):
        r3, r4, r5, r6 = ships[si][0], ships[si][1], ships[si][2], ships[si][3]
        while li < nl:                                              # armcol_newlaser
            r11 = lasers[li][0]
            if not ab(r3 - r11) <= r6:
                if s32(r11) > s32(r3):
                    break                                           # next ship
                if s32(r11) < s32(r3):
                    li += 1
                    continue
            r10 = si                                                # armcol_laserwithin
            c3, c4, c5, c6 = r3, r4, r5, r6
            while True:                                             # armcol_checknext
                if ab(r11 - c3) > c6:
                    break
                if not (ab(lasers[li][1] - c4) > c6 or ab(lasers[li][2] - c5) > c6):
                    o = lasers[li][3]
                    if s32(o) <= 16384:
                        out.append((li, r10))
                    elif ships[r10][5] != o and ships[r10][4] != o and ships[r10][5] != own(o):
                        out.append((li, r10))
                r10 += 1                                            # armcol_next
                if r10 >= ns:
                    break
                c3, c4, c5, c6 = ships[r10][0], ships[r10][1], ships[r10][2], ships[r10][3]
            li += 1                                                 # armcol_newlaserrestorenext
    return out


# ------------------------------------------------------------------------------------------------------------------
# list items


SHIP_FIELDS = ('x_pos', 'y_pos', 'z_pos', 'x_rot', 'y_rot', 'z_rot', 'type', 'collision_size', 'who_owns_me',
               'what_hit_me', 'group_mask', 'counter', 'ref', 'who_hit_me', 'fire_request', 'last_fire_request',
               'x_dir', 'y_dir', 'thrust_control', 'x_control', 'y_control', 'z_control', 'speed', 'x_vel', 'y_vel',
               'z_vel', 'performance', 'can_see', 'special_data', 'shields', 'target', 'target2', 'target3',
               'goto_x', 'goto_y', 'goto_z', 'command', 'command_counter', 'attacker', 'attacker_rating',
               'misc_counter', 'aim_counter', 'aim_goto_x', 'aim_goto_y', 'aim_goto_z', 'aim_x_rot', 'aim_y_rot',
               'aim_z_rot', 'aim_x_vel', 'aim_y_vel', 'aim_z_vel', 'z_roller', 'damage', 'damage_counter',
               'target_gen')


class CShip:
    """ship_stack (Ship_Struct.h). target / target2 / target3 / what_hit_me hold ints: 0 = NULL, a grid ref, or a
    ship address (addr()). performance / special_data are Python objects or None. target_gen: oracle bookkeeping
    (the generation of the node 'target' pointed at when it was set) to detect reads of a reused slot."""
    __slots__ = SHIP_FIELDS

    def __init__(self):
        self.clear()

    def clear(self):
        for k in SHIP_FIELDS:
            setattr(self, k, 0)
        self.performance = None
        self.special_data = None


class Laser:
    __slots__ = ('x_pos', 'y_pos', 'z_pos', 'x_pos2', 'y_pos2', 'z_pos2', 'type', 'counter', 'who_owns_me',
                 'x_vel', 'y_vel', 'z_vel')

    def __init__(self):
        for k in self.__slots__:
            setattr(self, k, 0)


def node_x(node):
    return node.d.x_pos


def suspenditem(L, r0):
    """SF_ARMLink.s armlink_suspenditem: unlink, status stays 1"""
    r2, r3 = r0.prev, r0.next
    r3.prev = r2
    if r2 is not None:
        r2.next = r3
    else:
        L.start = r3


def releaseitem(L, r0):
    """SF_ARMLink.s armlink_releaseitem: back to the start of the list"""
    r3 = L.start
    L.start = r0
    r0.prev, r0.next = None, r3
    r3.prev = r0


class Ctrl:
    __slots__ = ('x', 'y', 'z', 'thrust', 'fire')

    def __init__(self):
        self.x = self.y = self.z = self.thrust = 0
        self.fire = None


# ------------------------------------------------------------------------------------------------------------------
# the simulation


class Combat(D.Sim):
    def __init__(self, mapname, H=None, P=None, gfx_name=None, mission_map=None):
        super().__init__(mapname, H, P, gfx_name)
        self.gr = gfx_recs(gfx_name or D.graphics_for(mapname))
        self.mission = mission_for(mission_map or mapname) or {'id': None, 'defence_timer': 0, 'difficulty': 0,
                                                                 'ground_lasertype': 0}
        self.ships = ArmList(64, CShip)
        self.lasers = ArmList(MAX_LASERS, Laser)
        self.by_addr = {addr(n): n for n in self.ships.nodes}
        self.gen = {addr(n): 0 for n in self.ships.nodes}
        self.hangar_capacity = 0                 # demo choice: forced to 0 (enemy fighters: tools/fighter_sim.py)
        self.difficulty = self.mission['difficulty']
        self.ground_laser_rate = (self.difficulty * LASER_FIRE_RATE) >> 10
        self.ground_sam_rate = (self.difficulty * SAM_FIRE_RATE) >> 12
        self.ground_ship_rate = self.difficulty >> 4
        self.ground_laser_type = self.mission['ground_lasertype']
        self.defence_timer = self.mission['defence_timer']
        self.comet_rate = 0
        # power-on globals (demo choice 2)
        self.laser_counter = 0
        self.missile_counter = 0
        self.hangar_counter = 0
        self.pod_counter = 0
        self.pod_shield_adder = 7
        self.dead_player_counter = 0
        self.bonus_collision_this_frame = 0
        self.bonus_toggle = 7
        self.bonus_collision_ref = 0
        self.adder = [0, 0, 0, 0]                # bonus_crystal_adder x, y, z, counter
        self.beam_on, self.beam_xb, self.beam_yb = 0, 0, 0
        self.beam_nodes = []
        self.status, self.status_count, self.status_dec = STATUS_CONTINUE, -1, 1
        self.lives = 3
        self.clock1 = self.clock2 = self.clock3 = 0
        self.pickups = [0, 0, 0, 0]
        self.pickup_count = 0
        self.fast_crystals = 0
        self.mega_ship = 0
        self.display_lives = 0
        self.crashed = [0, 0, 0]
        self.player_perf = Perf(RESET_PERF, 'normal')
        self.mega_perf = Perf(RESET_PERF, 'mega')   # mission.performances[0], overwritten by megasetup_start
        self.player = None
        self.pnode = None
        self.ctrl = Ctrl()
        self.feed = []
        self.cov = {}
        self.frame_no = 0

    # ---------------------------------------------------------------- helpers
    def count(self, k, n=1):
        self.cov[k] = self.cov.get(k, 0) + n

    def node(self, a):
        return self.by_addr[a]

    def on_alloc(self, n):
        self.gen[addr(n)] += 1
        nl = len(self.ships.active())
        if nl > self.cov.get('max_ships', 0):
            self.cov['max_ships'] = nl

    def deref_target(self, s):
        """read the ship a weapon / the player points at (C: a raw pointer, maybe to a freed or reused slot)"""
        a = s.target
        if self.gen[a] != s.target_gen:
            self.count('stale_target_reuse_read')
        n = self.by_addr[a]
        if n.status != 1 and n is not self.pnode:
            self.count('stale_target_dead_read')
        return n.d

    def set_target(self, s, a):
        s.target = a
        s.target_gen = self.gen[a] if a in self.gen else 0

    # ---------------------------------------------------------------- boot (power-on, new game)
    def boot(self):
        """Star3000.c game_play -> control_startmission: arm_randominit, war_addmissionships (the player's add_ship:
        1 draw), setup_tables (beams, relocation, maps, stars), then the invented spawn and the pre-loop frame."""
        self.pnode = self.add_ship(0, 0, 0, 0, PLAYERS_SHIP << 4, 'player', self.player_perf)
        self.player = self.pnode.d
        assert self.pnode.id == 0
        for _ in range(32):                       # Setup_Tables.c: grab 32 lasers for the beam, suspended
            n = self.lasers.sorttolist(0, node_x)
            n.d.type = BEAM_LASER
            n.d.x_vel = n.d.y_vel = n.d.z_vel = 0
            n.d.who_owns_me = PLAYER_ADDR
            suspenditem(self.lasers, n)
            self.beam_nodes.append(n)
        self.beam_on = self.beam_xb = self.beam_yb = 0
        self.setup()
        self.spawn()
        self.pre_draws = self.rng.draws
        self.update_frame()
        self.boot_draws = self.rng.draws

    def spawn(self):
        H = self.h
        top = 17
        for dy in range(-24, 25, 2):
            for dx in range(-24, 25, 2):
                v = H[(((128 + dy) & 255) << 8) | ((128 + dx) & 255)]
                if v > top:
                    top = v
        p = self.player
        p.x_pos = s32(128 << 24)
        p.y_pos = s32(128 << 24)
        p.z_pos = s32(((top - 17) << 21) + (4 << 24))
        p.x_rot = p.y_rot = p.z_rot = 0
        p.x_dir = p.y_dir = 0
        p.speed = 2048
        p.x_vel = p.y_vel = p.z_vel = 0
        p.damage = p.damage_counter = 0
        p.counter = 0
        self.spawn_top = top

    # ---------------------------------------------------------------- Ship_Control.c add_ship
    def add_ship(self, x_pos, y_pos, z_pos, x_rot, type_, sdb, perf):
        n = self.ships.sorttolist(s32(x_pos), node_x)
        if n is None:
            self.count('ships_list_full')
            return None
        s = n.d
        s.clear()
        s.x_pos, s.y_pos, s.z_pos = s32(x_pos), s32(y_pos), s32(z_pos)
        s.x_rot = x_rot & ROT_LIMIT
        s.y_rot = s.z_rot = 0
        s.type = type_
        s.x_dir, s.y_dir = s.x_rot, s.y_rot
        s.thrust_control = 1024
        s.performance = perf
        s.special_data = sdb
        s.z_roller = 0
        s.misc_counter = 0
        s.shields = (perf.shields << 5) if perf is not None else 100
        s.who_owns_me = addr(n)
        s.fire_request = WEAPON_NOTHING
        if (type_ >> 4) == BIG_SHIP or (type_ >> 4) == CAR:
            s.collision_size = 1 << 26
        elif (type_ >> 4) == PLAYERS_SHIP:
            s.collision_size = 1 << 22
        else:
            s.collision_size = 1 << 23
        if sdb is not None:
            s.command = COMMAND_ATTACK_FAR              # player_special_data.control_mode = SDB_MODE_ATTACK
        s.command_counter = 0
        s.aim_counter = self.rand() & 7
        s.aim_x_rot, s.aim_y_rot, s.aim_z_rot = s.x_rot, s.y_rot, s.z_rot
        s.last_fire_request = -1
        s.who_hit_me = -1
        self.on_alloc(n)
        return n

    # ---------------------------------------------------------------- Update_Frame.c update_frame (turret mode)
    def update_frame(self):
        p = self.player
        c = self.ctrl
        self.laser_counter = 1 - self.laser_counter
        if p.shields > 0:
            # demo turret mode: controls straight from the test inputs (no joypad ramp)
            self.pxc, self.pyc, self.pzc, self.pthr = c.x, c.y, c.z, c.thrust
            if c.fire is not None:
                p.fire_request = c.fire
                p.last_fire_request = c.fire
        else:
            p.fire_request = WEAPON_NOTHING
            self.pxc = self.pyc = 0
            self.pthr = 0
            self.pzc = getattr(self, 'pzc', 0)
        p.x_control = self.pxc
        p.y_control = self.pyc
        p.z_control = self.pzc
        p.thrust_control = self.pthr
        if self.bonus_collision_this_frame > 0:
            self.bonus_collision_this_frame -= 1
        self.update_bonus_crystal_adder()
        self.smoke_update()
        self.laser_update()
        self.bit_update()
        self.explosion_update()
        if self.defence_timer <= 0 and p.shields > 0 and s32(p.z_pos) < (40 << 24):
            self.ground_update()
        if p.shields > 0:
            self.player_ship_control()
            self.dead_player_counter = 0
        else:
            if self.beam_on != 0:
                self.stop_beam_lasers()
                self.count('beam_stopped_by_death')
            p.x_pos = s32(p.x_pos + p.x_vel)
            p.y_pos = s32(p.y_pos + p.y_vel)
            p.z_pos = s32(p.z_pos + p.z_vel)
            if self.which_set != SPACE_GFX:
                p.z_vel = s32(p.z_vel - (1 << 17))
                gh = self.find_ground_height(p.x_pos, p.y_pos)
                if p.z_pos < s32(gh):
                    p.z_pos = s32(self.find_ground_height(p.x_pos, p.y_pos))
                    if p.z_vel < 0:
                        p.z_vel = s32(-p.z_vel)
            dpc = self.dead_player_counter
            if dpc < 16 or (dpc < 32 and (dpc & 1) == 0):
                self.explode_ship_from_collision_box(self.pnode, 8, PLAYER_ADDR, STYLE_LOADS_OF_BITS, 255, 1)
                self.count('dead_player_blasts')
            self.dead_player_counter += 1
            p.x_vel = s32(p.x_vel - asr(p.x_vel, 6))
            p.y_vel = s32(p.y_vel - asr(p.y_vel, 6))
            p.z_vel = s32(p.z_vel - asr(p.z_vel, 6))
        self.pod_counter = (self.pod_counter + 1) & 3
        n = self.ships.start
        while n.status == 1:
            t = n.d.type >> 4
            if t == PLAYERS_SHIP:
                pass
            elif t == BONUS:
                self.bonus_control(n)
            elif t == PARACHUTE:
                self.parachute_control(n)
            elif t == WEAPON:
                self.weapon_control(n)
            elif t == SMALL_SHIP:
                self.small_ship_update(n)
            elif t == BIG_SHIP:
                self.big_ship_control(n)
            elif t in (SATELLITE, CAR):
                self.craft_control(n)
            else:
                self.explosion_section_control(n)
            n = n.next
        self.collision_update()
        # comets: the roll is always drawn. Here the camera is unknown (0, never above 64 cells): none falls. tools/space_sim.py knows it
        r = self.rand() & 1023
        if r < self.comet_rate:
            self.comet()

    def comet(self):
        pass

    # ---------------------------------------------------------------- the enemy fighters' gate: tools/fighter_sim.py
    # replaces these. Here no hangar has a ship (capacity 0), so none of them is ever reached.
    def small_ship_update(self, n):
        raise NotImplementedError('enemy fighter: tools/fighter_sim.py')

    def hangar_launch(self, f, t, x_grid, y_grid):
        raise NotImplementedError('hangar launch (enemy fighters): tools/fighter_sim.py')

    def mine_control(self, n):
        raise NotImplementedError('mine_control (needs an enemy SDB ship): tools/fighter_sim.py')

    def ship_v_ship(self, n, o):
        raise NotImplementedError('ship v ship collision with type %d: tools/fighter_sim.py' % o.type)

    def big_ship_control(self, n):
        raise NotImplementedError('big ship: tools/fighter_sim.py (MissionFighters)')

    def craft_control(self, n):
        raise NotImplementedError('ship class %d: tools/fighter_sim.py (MissionFighters)' % (n.d.type >> 4))

    def big_ship_collision_check(self, big, small):
        raise NotImplementedError('big_ship_collision_check: tools/fighter_sim.py (MissionFighters)')

    def is_friend(self, o):
        """Collision_Update.c:263-271: special_data->side != SDB_SIDE_ENEMY; the only SDB here is the player's"""
        return True

    # ---------------------------------------------------------------- the player's ship_control (turret mode)
    def player_ship_control(self):
        n = self.pnode
        s = n.d
        if s.what_hit_me != 0:
            self.small_ship_collision(n)
        # docking: docked.status is always DOCKING_OUT
        if s.damage != DAMAGE_NOTHING:
            self.small_ship_damaged(n)
        # turret mode: skips the control rates ... thrust block (no movement / bounce / ram / ceiling / thrust)
        if s.counter > 0:
            s.counter -= 1
        if s.fire_request != WEAPON_NOTHING and s.counter == 0:
            fr = s.fire_request
            perf = s.performance
            if fr != W_LASER:
                if perf.weapons[fr] <= 0:
                    s.fire_request = WEAPON_NOTHING
                    self.count('fire_refused_no_ammo')
                elif (fr == W_ATA or fr == W_ATG) and s.target == 0:
                    s.fire_request = WEAPON_NOTHING
                    self.count('fire_refused_no_lock')
                elif fr == W_MINE or fr == W_MULTI:
                    if self.ship_setmultipletargets(n, WAR_SR_LOCAL, SDB_SIDE_FRIEND) != 0:
                        perf.weapons[fr] -= 1
                    else:
                        s.fire_request = WEAPON_NOTHING
                        self.count('fire_refused_no_targets')
                else:
                    perf.weapons[fr] -= 1
            fr = s.fire_request
            if fr == W_LASER:
                self.small_fighter_lasers(n)
            elif fr == W_ATG or fr == W_ATA:
                self.count('fired_%s' % ('atg' if fr == W_ATG else 'ata'))
                if s32(s.target) < 16384:
                    self.add_air_to_ground(n)
                else:
                    self.add_air_to_air(n, s.target, s.target_gen)
            elif fr == W_MINE:
                raise NotImplementedError('mine fired (needs an enemy SDB ship)')
            elif fr == W_MEGA:
                self.count('fired_mega')
                self.add_mega_bomb(n)
            elif fr == W_BEAM:
                if self.beam_on == 0:
                    self.start_beam_lasers()
                s.counter = 0
                self.update_beam_lasers()
            elif fr == W_MULTI:
                raise NotImplementedError('multi-missile fired (needs an enemy SDB ship)')
            elif fr == W_ECM:
                self.count('fired_ecm')
                k = self.ships.start
                while k.status == 1:
                    o = k.d
                    if (o.type >> 4) == WEAPON and o.type != MEGA_BOMB and o.type != WING_POD:
                        o.shields = 0
                        self.count('ecm_kills')
                    k = k.next
                for _ in range(64):
                    self.rand()                       # 3 velocity draws in add_smoke's argument list (cosmetic)
                    self.rand()
                    self.rand()
                    self.add_smoke(MISSILE_SMOKE)
                s.counter = 8
        if s.fire_request != W_BEAM and self.beam_on == 1:
            self.stop_beam_lasers()

    # ---------------------------------------------------------------- SF_War.c
    def ship_setmultipletargets(self, n, maxd, side):
        """only the player has an SDB (side FRIEND): nothing qualifies -> target, target2, target3 = NULL"""
        s = n.d
        targets = [0, 0, 0]
        k = self.ships.start
        while k.status == 1:
            sd = k.d.special_data
            if sd is not None and sd != 'player':
                raise NotImplementedError('SDB ship in the list')
            k = k.next
        s.target, s.target2, s.target3 = targets
        s.target_gen = 0
        return 0 if targets[0] == 0 else 1

    def war_updatemissionships(self):
        k = self.ships.start
        while k.status == 1:
            s = k.d
            if s.special_data is not None:                         # the player
                s.last_fire_request = s.fire_request
                s.fire_request = WEAPON_NOTHING
                if (self.clock2 & 7) == 7:                         # player_st = 7 (not docked)
                    if s.shields < (s.performance.shields << 5) and s.shields > 0:
                        s.shields += 1
                        self.count('shield_regen')
            k = k.next

    # ---------------------------------------------------------------- Laser_Control.c
    def laser_update(self):
        n = self.lasers.start
        while n.status == 1:
            L = n.d
            L.x_pos = s32(L.x_pos + L.x_vel)
            L.y_pos = s32(L.y_pos + L.y_vel)
            L.z_pos = s32(L.z_pos + L.z_vel)
            L.x_pos2 = s32(L.x_pos2 + L.x_vel)
            L.y_pos2 = s32(L.y_pos2 + L.y_vel)
            L.z_pos2 = s32(L.z_pos2 + L.z_vel)
            t = self.check_collision(L.x_pos, L.y_pos, L.z_pos)
            if t != 0 and L.who_owns_me != t:
                self.add_smoke(LASER_HIT_SMOKE)
                L.counter = 0
                if self.bonus_collision_ref >= 2 and L.who_owns_me == PLAYER_ADDR and (t & 16383) == t:
                    self.add_bonus_from_collision_box(self.bonus_collision_ref, t)
                if t > 0:
                    if L.who_owns_me > 16384:
                        self.static_explode(t, L.type)
                        self.count('%s_laser_static_hits' % ('player' if L.who_owns_me == PLAYER_ADDR else 'fighter'))
                    else:
                        self.count('gun_laser_static_hits')
                else:
                    self.terrain.dent_ground(L.x_pos & M32, L.y_pos & M32, L.type)
                    self.count('gun_digs' if L.who_owns_me <= 16384 else
                               'player_digs' if L.who_owns_me == PLAYER_ADDR else 'fighter_digs')
            L.counter = s32(L.counter - 1)
            tmp = n.next
            if L.counter < 0 and L.type != BEAM_LASER:
                self.lasers.deleteitem(n)
            n = tmp

    def add_laser(self, x_pos, y_pos, z_pos, x_vel, y_vel, z_vel, x_rot, y_rot, type_, ref, laser_ref):
        n = self.lasers.sorttolist(s32(x_pos), node_x)
        if type_ == BEAM_LASER:
            type_ += 1
        if n is None:
            self.count('laser_list_full')
            return
        nl = len(self.lasers.active())
        if nl > self.cov.get('max_lasers', 0):
            self.cov['max_lasers'] = nl
        xi, yi = asr(x_rot, 10), asr(y_rot, 10)
        if laser_ref == LT_GUN_BASE:
            x_dir = asr(s32(SIN(xi) * COS(yi)), 11)
            y_dir = asr(s32(COS(xi) * COS(yi)), 11)
            z_dir = SIN(yi) << 1
        else:
            x_dir = asr(s32(SIN(xi) * COS(yi)), 12)
            y_dir = asr(s32(COS(xi) * COS(yi)), 12)
            z_dir = SIN(yi)
        L = n.d
        L.x_pos, L.y_pos, L.z_pos = s32(x_pos), s32(y_pos), s32(z_pos)
        L.x_pos2 = s32(x_pos - (x_dir << 12) - (x_dir << 11))
        L.y_pos2 = s32(y_pos - (y_dir << 12) - (y_dir << 11))
        L.z_pos2 = s32(z_pos + (z_dir << 12) + (z_dir << 11))
        L.x_vel = s32(x_vel - (x_dir << 12))
        L.y_vel = s32(y_vel - (y_dir << 12))
        L.z_vel = s32(z_vel + (z_dir << 12))
        L.type = type_
        L.counter = 40
        L.who_owns_me = ref

    def aim_laser(self, x_pos, y_pos, z_pos, x_aim, y_aim, z_aim, yvx, yvy, yvz, tvx, tvy, tvz, type_, ref):
        _xr, _yr, dist = target_finder(x_pos, y_pos, z_pos, x_aim, y_aim, z_aim)
        x_aim = s32(x_aim + s32(asr(s32(tvx - yvx), 10) * asr(dist, 15)))
        y_aim = s32(y_aim + s32(asr(s32(tvy - yvy), 10) * asr(dist, 15)))
        z_aim = s32(z_aim + s32(asr(s32(tvz - yvz), 10) * asr(dist, 15)))
        xr, yr, _d = target_finder(x_pos, y_pos, z_pos, x_aim, y_aim, z_aim)
        self.add_laser(x_pos, y_pos, z_pos, yvx, yvy, yvz, xr, yr, type_, ref, LT_GUN_BASE)

    def start_beam_lasers(self):
        for b in self.beam_nodes:
            releaseitem(self.lasers, b)
        self.beam_on = 1
        self.beam_xb = self.beam_yb = 0
        self.count('beam_starts')

    def stop_beam_lasers(self):
        for b in self.beam_nodes:
            suspenditem(self.lasers, b)
        self.beam_on = 0
        self.count('beam_stops')

    def update_beam_lasers(self):
        p = self.player
        x_rot, y_rot = p.x_rot, p.y_rot
        x_pos, y_pos, z_pos = p.x_pos, p.y_pos, p.z_pos
        if s32(p.target) < 16384:
            if p.target != 0:
                xg, yg = p.target & 127, p.target >> 7
                t = self.poly[(yg << 7) | xg]
                ah = (self.h[((yg << 1) << 8) | (xg << 1)] - 17) << 21
                if ah < 0:
                    ah = 0
                ah = s32(ah + self.gr.static_aim(t))
                gx, gy, gz = s32(xg << 25), s32(yg << 25), ah
                self.count('beam_frames_ground')
            else:
                gx = s32(p.x_pos + s32(p.x_vel << 6))
                gy = s32(p.y_pos + s32(p.y_vel << 6))
                gz = s32(p.z_pos + s32(p.z_vel << 6))
                self.count('beam_frames_ahead')
        else:
            t = self.deref_target(p)
            gx, gy, gz = t.x_pos, t.y_pos, t.z_pos
            self.count('beam_frames_ship')
        for loop in range(32):
            txr, tyr, _ = target_finder(x_pos, y_pos, z_pos, gx, gy, gz)
            txr = s32(txr - x_rot)
            if txr > 512 * 1024:
                txr -= 1024 * 1024
            if txr < -512 * 1024:
                txr += 1024 * 1024
            txr = max(-128 * 1024, min(128 * 1024, txr))
            tyr = s32(tyr - y_rot)
            if tyr > 512 * 1024:
                tyr -= 1024 * 1024
            if tyr < -512 * 1024:
                tyr += 1024 * 1024
            tyr = max(-128 * 1024, min(128 * 1024, tyr))
            x_rot = s32(x_rot + asr(s32(txr * (loop + 8)), 5))
            y_rot = s32(y_rot + asr(s32(tyr * (loop + 8)), 5))
            x_rot = (x_rot + (COS(((loop << 6) + asr(self.beam_xb, 8)) & 1023) << 3)) & ROT_LIMIT
            y_rot = (y_rot + (SIN(((loop << 6) + asr(self.beam_yb, 8)) & 1023) << 3)) & ROT_LIMIT
            L = self.beam_nodes[loop].d
            L.x_pos, L.y_pos, L.z_pos = x_pos, y_pos, z_pos
            if L.z_pos < 0:
                L.z_pos = s32(-L.z_pos)
            x_pos = s32(x_pos - s32(s32(SIN(x_rot >> 10) * COS(y_rot >> 10)) << 1))
            y_pos = s32(y_pos - s32(s32(COS(x_rot >> 10) * COS(y_rot >> 10)) << 1))
            z_pos = s32(z_pos + s32(SIN(y_rot >> 10) << 13))
            L.x_pos2, L.y_pos2, L.z_pos2 = x_pos, y_pos, z_pos
            if L.z_pos2 < 0:
                L.z_pos2 = s32(-L.z_pos2)
        self.beam_xb = s32(self.beam_xb + ((self.rand() & 16383) - 8192))
        self.beam_xb = max(-(128 * 1024), min(128 * 1024, self.beam_xb))
        self.beam_yb = s32(self.beam_yb + ((self.rand() & 16383) - 8192))
        self.beam_yb = max(-(128 * 1024), min(128 * 1024, self.beam_yb))

    def small_fighter_lasers(self, n):
        s = n.d
        lt = s.performance.weapons[W_LASER]
        if lt == 255:
            lt = (addr(n) >> 5) & 7
        lh = self.gr.ships[s.type].lasers
        pts = lh[1]
        plan = {0: ((0, 2),), 1: ((0, 3),), 2: ((1, 2), (2, 2)), 3: ((1, 3), (2, 3)), 4: ((1, 4), (2, 4)),
                5: ((0, 4), (1, 3), (2, 3)), 6: ((0, 5), (1, 4), (2, 4)), 7: ((0, 6), (1, 5), (2, 5))}.get(lt, ())
        for k, power in plan:
            nx, ny, nz = rotate_node_from_c(pts[k][0], pts[k][1], pts[k][2], s.x_rot, s.y_rot, s.z_rot)
            self.add_laser(s32(s.x_pos + nx), s32(s.y_pos + ny), s32(s.z_pos + nz), s.x_vel, s.y_vel, s.z_vel,
                           s.x_rot, s.y_rot, power, addr(n), LT_SMALL_SHIP)
        self.count('laser_level_%d' % lt)
        s.counter = 2

    # ---------------------------------------------------------------- Ground_Control.c
    def ground_update(self):
        p = self.player
        xg = (asr(p.x_pos, 25) - 16) & 127
        yg = (asr(p.y_pos, 25) - 16) & 127
        found = scan_poly_map(self.poly, xg, yg)
        if self.missile_counter > 0:
            self.missile_counter -= 1
        if self.hangar_counter > 0:
            self.hangar_counter -= 1
        for f in found:
            x_grid, y_grid = f & 127, f >> 7
            t = self.poly[(y_grid << 7) | x_grid]
            if t <= 3 and (self.rand() & 1023) < self.ground_laser_rate and (f & 1) == self.laser_counter:
                x_pos, y_pos = s32(x_grid << 25), s32(y_grid << 25)
                z_pos = s32((self.h[((y_grid << 1) << 8) | (x_grid << 1)] - 17) << 21)
                c, pts = self.gr.statics[t].lasers
                k = (self.rand() & 1) if c > 0 else 0
                lx, ly, lz = pts[k]
                self.aim_laser(s32(x_pos - lx), s32(y_pos - ly), s32(z_pos + lz), p.x_pos, p.y_pos, p.z_pos,
                               0, 0, 0, p.x_vel, p.y_vel, p.z_vel, self.ground_laser_type + c + (t - 1), f)
                self.count('gun_lasers')
            if 4 <= t <= 6 and (self.rand() & 1023) < self.ground_sam_rate and self.missile_counter == 0:
                x_pos, y_pos = s32(x_grid << 25), s32(y_grid << 25)
                z_pos = s32((self.h[((y_grid << 1) << 8) | (x_grid << 1)] - 17) << 21)
                c, pts = self.gr.statics[t].missiles
                k = (self.rand() & 1) if c > 0 else 0
                mx, my, mz = pts[k]
                self.add_sam(s32(x_pos - mx), s32(y_pos - my), s32(z_pos + mz), PLAYER_ADDR, f)
                self.missile_counter = 8
                self.count('sam_launches')
            if t >= 7 and (self.rand() & 1023) < self.ground_ship_rate and self.hangar_counter == 0 and \
                    self.coll[(y_grid << 7) | ((x_grid + 1) & 127)] > 0:
                self.hangar_launch(f, t, x_grid, y_grid)

    # ---------------------------------------------------------------- Weapons.c
    def weapon_control(self, n):
        t = n.d.type
        if t in (AIR_TO_GROUND, AIR_TO_AIR, SAM_TO_AIR):
            self.air_to_air_control(n)
        elif t == MEGA_BOMB:
            self.mega_bomb_control(n)
        elif t == MINE:
            self.mine_control(n)
        elif t == WING_POD:
            self.wing_pod_control(n)

    def add_air_to_ground(self, n):
        s = n.d
        s.counter = 8
        m = self.ships.sorttolist(s.x_pos, node_x)
        if m is None:
            self.count('ships_list_full')
            return
        a = m.d
        a.clear()
        xg, yg = s.target & 127, s.target >> 7
        t = self.poly[(yg << 7) | xg]
        ah = (self.h[((yg << 1) << 8) | (xg << 1)] - 17) << 21
        if ah < 0:
            ah = 0
        ah = s32(ah + self.gr.static_aim(t))
        a.x_pos, a.y_pos, a.z_pos = s.x_pos, s.y_pos, s.z_pos
        a.x_rot = (s.x_rot + 16 * ((self.rand() & 2047) - 1024)) & ROT_LIMIT
        a.y_rot = (s.y_rot + 16 * ((self.rand() & 2047) - 1024)) & ROT_LIMIT
        a.z_rot = s.z_rot
        a.x_vel, a.y_vel, a.z_vel = s.x_vel, s.y_vel, s.z_vel
        a.speed = s.speed
        a.type = AIR_TO_GROUND
        a.shields = 120
        a.who_owns_me = addr(n)
        a.goto_x, a.goto_y, a.goto_z = s32(xg << 25), s32(yg << 25), ah
        a.what_hit_me = a.who_hit_me = 0
        a.collision_size = 1 << 22
        self.on_alloc(m)
        self.count('atg_launched')

    def add_air_to_air(self, n, target, tgen):
        s = n.d
        s.counter = 8
        m = self.ships.sorttolist(s.x_pos, node_x)
        if m is None:
            self.count('ships_list_full')
            return
        a = m.d
        a.clear()
        a.x_pos, a.y_pos, a.z_pos = s.x_pos, s.y_pos, s.z_pos
        a.x_rot = (s.x_rot + 16 * ((self.rand() & 2047) - 1024)) & ROT_LIMIT
        a.y_rot = (s.y_rot + 16 * ((self.rand() & 2047) - 1024)) & ROT_LIMIT
        a.z_rot = s.z_rot
        a.x_vel, a.y_vel, a.z_vel = s.x_vel, s.y_vel, s.z_vel
        a.speed = s.speed
        a.type = AIR_TO_AIR
        a.shields = 120
        a.target, a.target_gen = target, tgen
        a.who_owns_me = addr(n)
        a.collision_size = 1 << 22
        self.on_alloc(m)
        self.count('ata_launched')
        tn = self.by_addr[target]
        self.count('ata_at_type_%d' % tn.d.type)

    def add_sam(self, x_pos, y_pos, z_pos, target, ref):
        m = self.ships.sorttolist(s32(x_pos), node_x)
        if m is None:
            self.count('ships_list_full')
            return
        a = m.d
        a.clear()
        a.x_pos, a.y_pos, a.z_pos = x_pos, y_pos, z_pos
        a.x_rot, a.y_rot, a.z_rot = 0, 256 * 1024, 0
        a.type = SAM_TO_AIR
        a.shields = 120
        self.set_target(a, target)
        a.who_owns_me = ref
        a.collision_size = 1 << 22
        self.on_alloc(m)

    def air_to_air_control(self, n):
        a = n.d
        if a.type == AIR_TO_GROUND:
            ax, ay, az = a.goto_x, a.goto_y, a.goto_z
        else:
            t = self.deref_target(a)
            ax, ay = t.x_pos, t.y_pos
            az = s32(t.z_pos + ((1 << 23) + (1 << 22))) if (t.type >> 4) == CAR else t.z_pos
        txr, tyr, _ = target_finder(a.x_pos, a.y_pos, a.z_pos, ax, ay, az)
        x_aim = s32(txr - a.x_rot)
        y_aim = s32(tyr - a.y_rot)
        if x_aim > 512 * 1024:
            x_aim -= 1024 * 1024
        if y_aim > 512 * 1024:
            y_aim -= 1024 * 1024
        if x_aim < -512 * 1024:
            x_aim += 1024 * 1024
        if y_aim < -512 * 1024:
            y_aim += 1024 * 1024
        x_aim = max(-64 * 1024, min(64 * 1024, x_aim))
        y_aim = max(-64 * 1024, min(64 * 1024, y_aim))
        a.x_control = s32(a.x_control + x_aim)
        a.y_control = s32(a.y_control + y_aim)
        a.x_control = s32(a.x_control - asr(a.x_control, 2))
        a.y_control = s32(a.y_control - asr(a.y_control, 2))
        a.x_rot = (a.x_rot + asr(a.x_control, 4)) & ROT_LIMIT
        a.y_rot = (a.y_rot + asr(a.y_control, 4)) & ROT_LIMIT
        a.z_rot = (a.z_rot + 32 * 1024) & ROT_LIMIT
        a.speed = s32(a.speed + 48)
        a.speed = s32(a.speed - asr(a.speed, 7))
        self._dir_vel(a, a.x_rot, a.y_rot)
        a.x_pos = s32(a.x_pos + a.x_vel)
        a.y_pos = s32(a.y_pos + a.y_vel)
        a.z_pos = s32(a.z_pos + a.z_vel)
        a.shields = s32(a.shields - 1)
        cc = self.check_collision(a.x_pos, a.y_pos, a.z_pos)
        if cc != 0 and cc != a.who_owns_me:
            if cc > 0:
                self.static_explode(cc, 64)
                self.count('missile_static_hits')
            else:
                self.terrain.dent_ground(a.x_pos & M32, a.y_pos & M32, 12)
                self.count('missile_digs')
            a.x_vel, a.y_vel, a.z_vel = s32(-a.x_vel), s32(-a.y_vel), s32(-a.z_vel)
            a.speed = s32(-a.speed)
            a.shields = 0
        if a.what_hit_me != 0:
            self.missile_collision(n)
        self.add_smoke(MISSILE_SMOKE)

    @staticmethod
    def _dir_vel(a, xr, yr):
        a.x_vel = s32(-s32(asr(s32(SIN(xr >> 10) * COS(yr >> 10)), 12) * a.speed))
        a.y_vel = s32(-s32(asr(s32(COS(xr >> 10) * COS(yr >> 10)), 12) * a.speed))
        a.z_vel = s32(SIN(yr >> 10) * a.speed)

    def mega_bomb_control(self, n):
        m = n.d
        m.shields = s32(m.shields - 1)
        m.x_pos = s32(m.x_pos + m.x_vel)
        m.y_pos = s32(m.y_pos + m.y_vel)
        m.z_pos = s32(m.z_pos + m.z_vel)
        if self.which_set != SPACE_GFX:
            m.x_vel = s32(m.x_vel - asr(m.x_vel, 7))
            m.y_vel = s32(m.y_vel - asr(m.y_vel, 7))
            m.z_vel = s32(m.z_vel - asr(m.z_vel, 7))
            m.z_vel = s32(m.z_vel - (1 << 17))
            m.y_rot = (m.y_rot - COS(m.y_rot >> 10)) & ROT_LIMIT
        cc = self.check_collision(m.x_pos, m.y_pos, m.z_pos)
        if cc != 0:
            if cc > 0:
                self.static_explode(cc, 255)
                self.count('mega_static_hits')
            else:
                self.terrain.dent_ground(m.x_pos & M32, m.y_pos & M32, 20)
                self.count('mega_digs')
            m.shields = 0
        if m.what_hit_me != 0:
            self.missile_collision(n)

    def add_mega_bomb(self, n):
        s = n.d
        s.counter = 16
        m = self.ships.sorttolist(s.x_pos, node_x)
        if m is None:
            self.count('ships_list_full')
            return
        b = m.d
        b.clear()
        b.x_pos, b.y_pos, b.z_pos = s.x_pos, s.y_pos, s.z_pos
        b.x_rot, b.y_rot, b.z_rot = s.x_rot, s.y_rot, s.z_rot
        b.x_vel = s32(s.x_vel + asr(s.x_vel, 1))
        b.y_vel = s32(s.y_vel + asr(s.y_vel, 1))
        b.z_vel = s32(s.z_vel + asr(s.z_vel, 1))
        b.type = MEGA_BOMB
        b.shields = 400
        b.who_owns_me = addr(n)
        b.collision_size = 1 << 22
        self.on_alloc(m)

    def wing_pod_control(self, n):
        pod = n.d
        ship = self.by_addr[pod.who_owns_me].d
        self.pod_shield_adder -= 1
        if self.pod_shield_adder <= 0:
            if pod.shields < 120:
                pod.shields += 1
            self.pod_shield_adder = 7
        nx = ny = nz = None
        if pod.ref & POD_1:
            nx, ny, nz = 512 * 3 + 256 + 128, -(256 * 4) + pod.goto_y, 0
        if pod.ref & POD_2:
            nx, ny, nz = -512 * 3 - 256 - 128, -(256 * 4) + pod.goto_y, 0
        if pod.ref & POD_3:
            nx, ny, nz = 512 * 4 + 256 + 128, -(256 * 5) + pod.goto_y, 256
        if pod.ref & POD_4:
            nx, ny, nz = -512 * 4 - 256 - 128, -(256 * 5) + pod.goto_y, 256
        if nx is None:
            raise RuntimeError('wing pod without a slot bit (node_data uninitialised)')
        rx, ry, rz = rotate_node_from_c(s32(nx << 11), s32(ny << 11), s32(nz << 11), ship.x_rot, ship.y_rot,
                                        ship.z_rot)
        pod.x_pos = s32(ship.x_pos + rx)
        pod.y_pos = s32(ship.y_pos + ry)
        pod.z_pos = s32(ship.z_pos + rz)
        pod.x_rot, pod.y_rot, pod.z_rot = ship.x_rot, ship.y_rot, ship.z_rot
        pod.x_vel, pod.y_vel, pod.z_vel = ship.x_vel, ship.y_vel, ship.z_vel
        pod.speed = ship.speed
        pod.goto_y = s32(pod.goto_y - asr(pod.goto_y, 2))
        if ship.fire_request == W_LASER and pod.ref == (1 << self.pod_counter):
            lt = 2 if (pod.ref & POD_1 or pod.ref & POD_2) else 4
            self.add_laser(pod.x_pos, pod.y_pos, pod.z_pos, pod.x_vel, pod.y_vel, pod.z_vel, pod.x_rot, pod.y_rot,
                           lt, pod.who_owns_me, LT_SMALL_SHIP)
            pod.goto_y = s32(pod.goto_y - 256)
            self.count('pod_lasers')
        if ship.thrust_control != 0:
            self.add_smoke(WING_POD_SMOKE)
            ship.speed = s32(ship.speed + 16)
            pod.goto_y = s32(pod.goto_y + 32)
            self.count('pod_thrust')
        cc = self.check_collision(pod.x_pos, pod.y_pos, pod.z_pos)
        if cc != 0 and cc != ship.who_owns_me:
            if cc > 0:
                self.static_explode(cc, asr(pod.speed, 2))
                self.count('pod_static_hits')
            else:
                self.terrain.dent_ground(pod.x_pos & M32, pod.y_pos & M32, 8)
                self.count('pod_digs')
            pod.shields = s32(pod.shields - asr(pod.speed, 2))
        if ship.shields <= 0:
            pod.shields = 0
        if pod.shields <= 0:
            ship.ref = ship.ref & ~pod.ref
        if pod.what_hit_me != 0:
            self.missile_collision(n)

    def add_wing_pod(self, n):
        s = n.d
        pn = -1
        if (s.ref & POD_4) == 0:
            pn = POD_4
        if (s.ref & POD_3) == 0:
            pn = POD_3
        if (s.ref & POD_2) == 0:
            pn = POD_2
        if (s.ref & POD_1) == 0:
            pn = POD_1
        if pn >= 0:
            m = self.ships.sorttolist(s.x_pos, node_x)
            if m is not None:
                p = m.d
                p.clear()
                p.type = WING_POD
                p.shields = 120
                p.who_owns_me = addr(n)
                p.goto_y = 0
                p.counter = 0
                p.ref = pn
                p.collision_size = 1 << 22
                s.ref = s.ref | pn
                self.on_alloc(m)
                self.count('pods_added')
            else:
                self.count('ships_list_full')

    # ---------------------------------------------------------------- Ship_Control.c parachute_control
    def parachute_control(self, n):
        c = n.d
        c.x_rot = (c.x_rot - 16 * 1024) & ROT_LIMIT
        c.z_pos = s32(c.z_pos - (1 << 21))
        c.z_vel = -(1 << 21)
        if c.what_hit_me != 0:
            self.parachute_collision(n)
        cc = self.check_collision(c.x_pos, c.y_pos, c.z_pos)
        if cc != 0:
            c.shields = 0
        if c.z_pos < 0:
            c.shields = 0

    # ---------------------------------------------------------------- Bonus_Control.c
    def bonus_control(self, n):
        b = n.d
        spin = 128 - b.counter
        if spin < 16:
            spin = 16
        spin <<= 9
        if (b.type & 1) == 0:
            b.x_rot = (b.x_rot - spin) & ROT_LIMIT
        else:
            b.x_rot = (b.x_rot + spin) & ROT_LIMIT
        b.x_pos = s32(b.x_pos + b.x_vel)
        b.y_pos = s32(b.y_pos + b.y_vel)
        b.z_pos = s32(b.z_pos + b.z_vel)
        b.x_vel = s32(b.x_vel - asr(b.x_vel, 4))
        b.y_vel = s32(b.y_vel - asr(b.y_vel, 4))
        b.z_vel = s32(b.z_vel - asr(b.z_vel, 4))
        b.shields = s32(b.shields - 1)
        if b.what_hit_me != 0:
            self.bonus_collision(n)
        if self.which_set != SPACE_GFX:
            b.z_pos = s32(b.z_pos + (1 << 18))
            cc = self.find_ground_height(b.x_pos, b.y_pos)
            if s32(cc) > b.z_pos:
                b.z_pos = s32(cc)
                if b.z_vel < 0:
                    b.z_vel = s32(-b.z_vel)

    def update_bonus_crystal_adder(self):
        a = self.adder
        if a[3] >= 0:
            if (a[3] & 31) == 0:
                t = self.rand() & 7
                self.add_bonus(a[0], a[1], a[2], 0, 0, 1 << 22, t, 'adder')
            a[3] -= 1
            if a[3] == 0:
                self.poly[((a[1] & M32) >> 25 << 7) | ((a[0] & M32) >> 25)] = 0

    def add_bonus(self, x_pos, y_pos, z_pos, x_vel, y_vel, z_vel, type_, why='?'):
        n = self.ships.sorttolist(s32(x_pos), node_x)
        if n is None:
            self.count('ships_list_full')
            return
        b = n.d
        b.clear()
        b.x_pos, b.y_pos, b.z_pos = s32(x_pos), s32(y_pos), s32(z_pos)
        b.x_vel, b.y_vel, b.z_vel = s32(x_vel), s32(y_vel), s32(z_vel)
        b.x_rot = self.rand() & ROT_LIMIT
        b.y_rot = b.z_rot = 0
        b.type = (BONUS << 4) + type_
        b.shields = 128 + (self.rand() & 127)
        b.collision_size = 1 << 23
        b.what_hit_me = 0
        b.who_owns_me = 0
        self.on_alloc(n)
        self.count('crystals_%s' % why)

    def add_bonus_from_collision_box(self, ref, grid_ref):
        if self.bonus_collision_this_frame > 0:
            return
        self.bonus_collision_this_frame = 32
        xg, yg = grid_ref & 127, grid_ref >> 7
        z_pos = (self.h[((yg << 1) << 8) | (xg << 1)] - 17) << 21
        if z_pos < 0:
            z_pos = 0
        t = self.poly[(yg << 7) | xg]
        x_pos, y_pos = s32(xg << 25), s32(yg << 25)
        for bx in self.g.statics[t].boxes:
            if bx.type == ref:
                x_pos = s32(x_pos + asr(s32(bx.x + bx.x2), 1))
                y_pos = s32(y_pos + asr(s32(bx.y + bx.y2), 1))
                z_pos = s32(z_pos + asr(s32(bx.z + bx.z2), 1))
                break
        self.add_bonus(x_pos, y_pos, z_pos, 0, 0, 1 << 22, (self.bonus_toggle - (ref - 2)) & 7, 'box')
        self.bonus_toggle = 7 - self.bonus_toggle

    # ---------------------------------------------------------------- Collision.s: bonus_collision_ref
    def check_collision_boxes(self, t, rx, ry, rz):
        r = super().check_collision_boxes(t, rx, ry, rz)
        self.bonus_collision_ref = (r - 1) if r else 0
        return r

    # ---------------------------------------------------------------- Explosion.c (crystals are real now)
    def explode_static_from_collision_box(self, grid_ref, ev, owner, style, bit_mask):
        x_rot = self.rand() & 1023
        y_rot = self.rand() & 1023
        xg, yg = grid_ref & 127, grid_ref >> 7
        z_pos = (self.h[((yg << 1) << 8) | (xg << 1)] - 17) << 21
        if z_pos < 0:
            z_pos = 0
        t = self.poly[(yg << 7) | xg]
        x_pos, y_pos = s32(xg << 25), s32(yg << 25)
        st = self.g.statics[t]
        if st.boxes is None:
            raise RuntimeError('explode_static_from_collision_box: type %d has no collision data' % t)
        for bx in st.boxes:
            if (bit_mask & ((1 << bx.group) if bx.group < 32 else 0)) == 0:
                continue
            size, bit_size, ((xc, xs, xv), (yc, ys, yv), (zc, zs, zv)) = self._box_steps(bx, (3 << 24) // 9)
            too_many = min(48, s32(zc * xc * yc + (st.box_counter << 2)))
            if size == 0:
                smoke = SMALL_EXPLOSION_SMOKE
            elif bit_size >= 6:
                smoke = BIG_EXPLOSION_SMOKE
            else:
                smoke = D.EXPLOSION_SMOKE
            xpe = xs
            for _xl in range(xc):
                ype = ys
                for _yl in range(yc):
                    zpe = zs
                    for _zl in range(zc):
                        if (self.rand() & 63) > too_many:
                            bs = bit_size + (self.rand() & 3)
                            self.add_bit(s32(x_pos + xpe), s32(y_pos + ype), s32(z_pos + zpe),
                                         asr(xpe, 4), asr(ype, 4), asr(zpe, 4), bx.colour, 0, bs, ev >> 1, owner,
                                         style)
                        if (self.rand() & 63) > too_many:
                            for _ in range(2):
                                self.add_smoke(smoke)
                                x_rot = (x_rot + 64 + (self.rand() & 63)) & 1023
                                y_rot = (y_rot + 128 + (self.rand() & 127)) & 1023
                        zpe = s32(zpe + zv)
                    ype = s32(ype + yv)
                xpe = s32(xpe + zv)                     # sic: x_pos_exp += z_vel
        for nd in (st.nodes or ()):
            if nd[7] == 8:
                if (self.rand() & 7) == 0:
                    ct = self.rand() & 7
                    self._static_node_bonus(x_pos, y_pos, z_pos, nd, ct)
            else:
                self._static_node_bonus(x_pos, y_pos, z_pos, nd, nd[7] & 7)
            self.bonus_calls += 1

    def _static_node_bonus(self, x_pos, y_pos, z_pos, nd, ct):
        nx, ny, nz = s32(nd[0] + nd[0]), s32(nd[1] + nd[1]), s32(nd[2] + nd[2])     # sic: x_pos + x_pos
        self.add_bonus(s32(x_pos + asr(nx, 1)), s32(y_pos + asr(ny, 1)), s32(z_pos + asr(nz, 1)),
                       asr(nx, 5), asr(ny, 5), asr(nz, 7), ct, 'static')

    def add_explosion_section(self, x_pos, y_pos, z_pos, x_vel, y_vel, z_vel, t, group_mask, centre_group):
        n = super().add_explosion_section(x_pos, y_pos, z_pos, x_vel, y_vel, z_vel, t, group_mask, centre_group)
        if n is None:
            self.count('ships_list_full')
            return None
        s = n.d
        s.who_owns_me = addr(n)
        s.performance = None
        s.special_data = None
        self.on_alloc(n)
        self.count('static_sections')
        return n

    def explosion_section_control(self, n):
        if n.d.type >= SHIP_SECTION:
            self.ship_explosion_section_control(n)
            return
        super().explosion_section_control(n)

    def add_ship_explosion_section(self, n, group_mask, centre_group):
        ship = n.d
        rec = self.gr.ships[ship.type]
        m = self.ships.sorttolist(ship.x_pos, node_x)
        if m is None:
            self.count('ships_list_full')
            return None
        s = m.d
        s.clear()
        self._group_centre(rec, s, centre_group)
        s.x_rot, s.y_rot, s.z_rot = ship.x_rot, ship.y_rot, ship.z_rot
        nx, ny, nz = rotate_node_from_c(-s.aim_goto_x, -s.aim_goto_y, -s.aim_goto_z, s.x_rot, s.y_rot, s.z_rot)
        s.goto_x, s.goto_y, s.goto_z = s32(ship.x_pos + nx), s32(ship.y_pos + ny), s32(ship.z_pos + nz)
        nx, ny, nz = rotate_node_from_c(s.aim_goto_x, s.aim_goto_y, s.aim_goto_z, s.x_rot, s.y_rot, s.z_rot)
        s.x_pos, s.y_pos, s.z_pos = s32(s.goto_x + nx), s32(s.goto_y + ny), s32(s.goto_z + nz)
        s.type = SHIP_SECTION + ship.type
        s.x_vel = s32(ship.x_vel + (((self.rand() & 255) * (1 << 14)) - (1 << 21)))
        s.y_vel = s32(ship.y_vel + (((self.rand() & 255) * (1 << 14)) - (1 << 21)))
        s.z_vel = s32(ship.z_vel + (((self.rand() & 255) * (1 << 14)) - (1 << 21)))
        s.can_see = 0
        s.shields = 300
        s.who_owns_me = addr(m)
        s.misc_counter = centre_group
        s.group_mask = group_mask
        s.collision_size = -(1 << 26)
        s.x_control = 32 * ((self.rand() & 1023) - 512)
        s.y_control = 32 * ((self.rand() & 1023) - 512)
        self.on_alloc(m)
        self.count('ship_sections')
        return m

    @staticmethod
    def _group_centre(rec, s, which):
        counter = 0
        x = y = z = 0
        for bx in rec.boxes:
            if bx.group == which:
                counter += 2
                x = s32(x + s32(bx.x + bx.x2))
                y = s32(y + s32(bx.y + bx.y2))
                z = s32(z + s32(bx.z + bx.z2))
        if counter == 0:
            s.aim_goto_x = s.aim_goto_y = s.aim_goto_z = 0
        else:
            s.aim_goto_x, s.aim_goto_y, s.aim_goto_z = s32(-cdiv(x, counter)), s32(-cdiv(y, counter)), \
                s32(-cdiv(z, counter))

    def ship_explosion_section_control(self, n):
        s = n.d
        rec = self.gr.ships[s.type - SHIP_SECTION]
        s.goto_x = s32(s.goto_x + s.x_vel)
        s.goto_y = s32(s.goto_y + s.y_vel)
        s.goto_z = s32(s.goto_z + s.z_vel)
        nx, ny, nz = rotate_node_from_c(s.aim_goto_x, s.aim_goto_y, s.aim_goto_z, s.x_rot, s.y_rot, s.z_rot)
        s.x_pos, s.y_pos, s.z_pos = s32(s.goto_x + nx), s32(s.goto_y + ny), s32(s.goto_z + nz)
        if self.which_set != SPACE_GFX:
            s.z_vel = s32(s.z_vel - (1 << 17))
        s.x_vel = s32(s.x_vel - asr(s.x_vel, 6))
        s.y_vel = s32(s.y_vel - asr(s.y_vel, 6))
        s.z_vel = s32(s.z_vel - asr(s.z_vel, 6))
        s.y_rot = (s.y_rot + s.x_control) & ROT_LIMIT
        s.z_rot = (s.z_rot + s.y_control) & ROT_LIMIT
        s.shields = s32(s.shields - 1)
        rots = (s.x_rot, s.y_rot, s.z_rot)
        if rec.sections is not None:
            hdr = rec.sections[s.misc_counter] if 0 <= s.misc_counter <= 6 else None
            if hdr is not None:
                for ent in hdr:
                    rotate_node_from_c(ent[1], ent[2], ent[3], *rots)
                    self.rand()                           # add_section_smoke: r = arm_random()&31
                    self.add_smoke(SECTION_SMOKE + ent[0])
        big = ((s.type - SHIP_SECTION) >> 4) == BIG_SHIP
        for bx in rec.boxes:
            if (s.group_mask & ((1 << bx.group) if bx.group < 32 else 0)) == 0 or not big:
                corners = ((bx.x, bx.y, bx.z), (bx.x2, bx.y, bx.z), (bx.x2, bx.y2, bx.z), (bx.x, bx.y2, bx.z),
                           (bx.x, bx.y, bx.z2), (bx.x2, bx.y, bx.z2), (bx.x2, bx.y2, bx.z2), (bx.x, bx.y2, bx.z2))
                for k, (cx, cy, cz) in enumerate(corners):
                    nx, ny, nz = rotate_node_from_c(cx, cy, cz, *rots)
                    cc = self.check_collision(s32(s.x_pos + nx), s32(s.y_pos + ny), s32(s.z_pos + nz))
                    if cc != 0:
                        if k == 0:
                            s.shields = 0
                        else:
                            s.shields = s32(s.shields - 50)
                    if cc > 0:
                        self.static_explode(cc, 256)
                        self.count('ship_section_static_hits')

    def explode_ship(self, n):
        s = n.d
        if (s.type >> 4) != BONUS and s.shields != PARACHUTE_NO_EXPLODE:
            group_mask = 255
            style = STYLE_NORMAL
            ev = 8
            ec = 0
            if s.type >= SECTION:
                group_mask = s32(~s.group_mask)
            if s.type == MEGA_BOMB:
                s.x_vel = s32(s.x_vel << 1)
                s.y_vel = s32(s.y_vel << 1)
                s.z_vel = asr(s32(-s.z_vel), 1)
                ev = 4
                style = STYLE_MEGA_BOMB
                ec = 8
                self.count('mega_blasts')
            cls = s.type >> 4
            if cls in (BIG_SHIP, PLAYERS_SHIP, SMALL_SHIP, SATELLITE):
                if cls in (PLAYERS_SHIP, SMALL_SHIP, SATELLITE):
                    ec = 4 if cls == PLAYERS_SHIP else 2
                    ev = 8
                    style = STYLE_LOADS_OF_BITS
                else:
                    ev = 16
                allg = GROUP_0 + GROUP_1 + GROUP_2 + GROUP_3 + GROUP_4 + GROUP_5
                for g in range(5):
                    if (self.rand() & 1) == 0:
                        keep = allg - (1 << g)
                        group_mask = group_mask & keep
                        self.add_ship_explosion_section(n, keep, g)
                if cls in (PLAYERS_SHIP, SMALL_SHIP, SATELLITE):
                    group_mask = 255
            if SECTION <= s.type < SHIP_SECTION:
                ev = 22
            if s.type >= SHIP_SECTION:
                if ((s.type & 255) >> 4) == BIG_SHIP:
                    ev = 16
                else:
                    ev = 8
                    style = STYLE_LOADS_OF_BITS
            owner = -1 if cls == PARACHUTE else addr(n)
            for loop in range(ec + 1):
                self.explode_ship_from_collision_box(n, ev, owner, style, group_mask, loop)
            self.count('explode_%s' % self._kind(s.type))
        self.control_registerdeath(n)

    @staticmethod
    def _kind(t):
        if t >= SHIP_SECTION:
            return 'ship_section'
        if t >= SECTION:
            return 'static_section'
        return {0: 'player', 3: 'crystal', 4: 'parachute', 6: 'weapon_%d' % t}.get(t >> 4, 'type_%d' % t)

    def explode_ship_from_collision_box(self, n, ev, owner, style, bit_mask, bonus_counter):
        s = n.d
        x_rot = self.rand() & 1023
        y_rot = self.rand() & 1023
        t = s.type
        randy = 0
        if t >= SHIP_SECTION:
            t -= SHIP_SECTION
            randy = 1
            rec = self.gr.ships[t]
        elif t >= SECTION:
            t -= SECTION
            randy = 1
            rec = self.g.statics[t]
        else:
            rec = self.gr.ships[t]
        x_pos, y_pos, z_pos = s.x_pos, s.y_pos, s.z_pos
        nd = [0, 0, 0]                  # node_data is uninitialised in the C until the first bit (invented: 0, 0, 0)
        for bx in rec.boxes:
            if (bit_mask & ((1 << bx.group) if bx.group < 32 else 0)) == 0:
                continue
            size, bit_size, ((xc, xs, xv), (yc, ys, yv), (zc, zs, zv)) = self._box_steps(bx, (2 << 24) // 9)
            too_many = min(48, s32(zc * xc * yc))
            smoke = SMALL_EXPLOSION_SMOKE if size == 0 else BIG_EXPLOSION_SMOKE
            xpe = xs
            for _xl in range(xc):
                ype = ys
                for _yl in range(yc):
                    zpe = zs
                    for _zl in range(zc):
                        if (self.rand() & 63) > too_many:
                            nd = list(rotate_node_from_c(xpe, ype, zpe, s.x_rot, s.y_rot, s.z_rot))
                            bs = bit_size + (self.rand() & 3)
                            self.add_bit(s32(x_pos + nd[0]), s32(y_pos + nd[1]), s32(z_pos + nd[2]),
                                         s32(s.x_vel + asr(nd[0], 4)), s32(s.y_vel + asr(nd[1], 4)),
                                         s32(s.z_vel + asr(nd[2], 4)), bx.colour, 0, bs, ev >> 1, owner, style)
                        if randy == 1 and (self.rand() & 15) == 0:
                            ct = self.rand() & 7
                            self.add_bonus(s32(x_pos + nd[0]), s32(y_pos + nd[1]), s32(z_pos + nd[2]),
                                           s.x_vel, s.y_vel, s32(s.z_vel + (1 << 22)), ct, 'section')
                            self.bonus_calls += 1
                        if (self.rand() & 63) > too_many:
                            for _ in range(2):
                                self.add_smoke(smoke)
                                x_rot = (x_rot + 64 + (self.rand() & 63)) & 1023
                                y_rot = (y_rot + 128 + (self.rand() & 127)) & 1023
                        zpe = s32(zpe + zv)
                    ype = s32(ype + yv)
                xpe = s32(xpe + zv)                         # sic
        if randy == 0:
            if rec.node_counter is not None and rec.node_counter >= 0 and bonus_counter == 0 and \
                    (s.type >> 4) != WEAPON:
                big = (s.type >> 4) == BIG_SHIP
                for e in rec.nodes:
                    nx, ny, nz = asr(s32(e[0] + e[0]), 1), asr(s32(e[1] + e[1]), 1), asr(s32(e[2] + e[2]), 1)
                    if e[7] == 8:
                        if (self.rand() & 7) == 0:
                            ct = self.rand() & 7
                        else:
                            continue
                    else:
                        ct = e[7] & 7
                    if big:
                        self.add_bonus(s32(x_pos + nx), s32(y_pos + ny), s32(z_pos + nz), s32(s.x_vel + asr(nx, 3)),
                                       s.y_vel, s32(s.z_vel + asr(nz, 3)), ct, 'ship')
                    else:
                        self.add_bonus(s32(x_pos + (nx << 1)), s32(y_pos + (ny << 1)), s32(z_pos + (nz << 1)),
                                       s32(s.x_vel + nx), s.y_vel, s32(s.z_vel + nz), ct, 'ship')

    # ---------------------------------------------------------------- SF_Control.c control_registerdeath
    def control_registerdeath(self, n):
        if n is self.pnode:
            suspenditem(self.ships, n)
            p = n.d
            self.crashed = [p.x_pos, p.y_pos, p.z_pos]
            p.fire_request = WEAPON_NOTHING
            self.count('player_deaths')
            if self.status == STATUS_CONTINUE:
                self.lives -= 1
                if self.lives < 1:
                    self.control_gameover()
                else:
                    self.status_register(STATUS_CRASHED, 64, 1)
            if self.mega_ship > 0:
                self.mega_ship = 0
                self.bonus_megasetup_cancel()
                self.count('megaship_cancel_by_death')
                if p.shields > 0:
                    self.count('shields_refill_quirk')
            self.pickups = [0, 0, 0, 0]
        else:
            self.ships.deleteitem(n)

    def control_gameover(self):
        if self.status in (STATUS_MISSIONCOMPLETEDWAIT, STATUS_MISSIONCOMPLETED):
            return
        self.status_register(STATUS_GAMEOVERWAIT, 64, 1)
        self.count('gameovers')

    def status_register(self, t, sset, dec):
        if self.status == STATUS_MISSIONCOMPLETEDWAIT and t != STATUS_MISSIONCOMPLETED:
            return
        if self.status == STATUS_GAMEOVERWAIT and t != STATUS_GAMEOVER:
            return
        self.status, self.status_count, self.status_dec = t, sset, dec
        self.display_lives = 0

    # ---------------------------------------------------------------- Ship_Command.c
    def small_ship_damaged(self, n):
        s = n.d
        s.damage_counter = s32(s.damage_counter - 1)
        d = s.damage & 127
        self.count('damage_frames_%d' % d)
        if d == DAMAGE_SLIGHT:
            self.damage_wobble(n, 1 + (self.rand() & 1))
            if s.damage_counter <= 0:
                s.damage, s.damage_counter = DAMAGE_NOTHING, 0
            if (s.damage_counter >> 1) == (30 >> 1):
                s.damage &= 127
        elif d == DAMAGE_MEDIUM:
            self.damage_wobble(n, 2 + (self.rand() & 1))
            if s.damage_counter <= 0:
                if (self.rand() & 1) == 0:
                    s.damage, s.damage_counter = DAMAGE_SLIGHT, 30
                else:
                    s.damage, s.damage_counter = DAMAGE_NOTHING, 0
            if (s.damage_counter >> 1) == (50 >> 1):
                s.damage &= 127
        elif d == DAMAGE_BAD:
            self.damage_wobble(n, 3 + (self.rand() & 3))
            if s.damage_counter <= 0:
                if (self.rand() & 1) == 0:
                    s.damage, s.damage_counter = DAMAGE_SLIGHT, 30
                else:
                    s.damage, s.damage_counter = DAMAGE_MEDIUM, 50
            if (s.damage_counter >> 1) == (70 >> 1):
                s.damage &= 127
        elif d == DAMAGE_VERY_BAD:
            self.damage_wobble(n, 5 + (self.rand() & 3))
            if s.y_dir < (256 * 1024) and s.y_dir > (3 * 256 * 1024):
                s.y_dir = s32(s.y_dir + 128 * (self.rand() & 1023))
            else:
                s.y_dir = s32(s.y_dir - 128 * (self.rand() & 1023))
            if s.damage_counter <= 0:
                if (self.rand() & 1) == 0:
                    s.damage, s.damage_counter = DAMAGE_BAD, 70
                else:
                    s.damage, s.damage_counter = DAMAGE_MEDIUM, 50
            if (s.damage_counter >> 1) == (90 >> 1):
                s.damage &= 127

    def damage_wobble(self, n, hb):
        s = n.d
        if s.z_roller >= 0:
            s.z_roller = s32(s.z_roller + hb * ((self.rand() & 4095) - 512))
        else:
            s.z_roller = s32(s.z_roller - hb * ((self.rand() & 4095) - 512))
        s.thrust_control = s32(s.thrust_control + hb * ((self.rand() & 63) - 32))
        s.y_rot = s32(s.y_rot + hb * ((self.rand() & 1023) - 512))
        s.x_control = s32(s.x_control - asr(s32(hb * (self.rand() & 127) * s.x_control), 10))
        s.y_control = s32(s.y_control - asr(s32(hb * (self.rand() & 127) * s.y_control), 10))
        smoke = SMALL_DAMAGE_SMOKE if (self.rand() & 1) == 0 else SMALL_EXPLOSION_SMOKE
        self.rand()                                 # 3 position draws in add_smoke's argument list (cosmetic)
        self.rand()
        self.rand()
        self.add_smoke(smoke)

    # ---------------------------------------------------------------- Collision_Update.c
    def collision_update(self):
        self.war_updatemissionships()
        n = self.ships.start
        while n.status == 1:
            s = n.d
            s.who_hit_me = -1
            s.what_hit_me = 0
            tmp = n.next
            if s.shields <= 0:
                if s.type == WING_POD:
                    o = self.by_addr[s.who_owns_me].d
                    o.ref = o.ref & ~s.ref
                self.explode_ship(n)
            n = tmp
        self.lasers.resortlist(node_x)
        self.ships.resortlist(node_x)
        pairs = self.armcol()
        self.count('armcol_laser_pairs', len(pairs))
        for ln, sn in pairs:
            L, s = ln.d, sn.d
            if (s.type >> 4) == BONUS:
                self.count('laser_crystal_pairs_ignored')
                continue
            if (s.type >> 4) in (BIG_SHIP, CAR) and self.big_ship_collision_check(s, L) == 0:     # 108-111
                continue
            if (s.type >> 4) == PLAYERS_SHIP and not self.player_out():                            # 121: in a docking bay
                continue
            L.counter = 0
            s.shields = s32(s.shields - L.type)
            s.z_roller = 32 * ((self.rand() & 2047) - 1024)
            s.who_hit_me = L.who_owns_me
            if (s.type >> 4) == WEAPON and L.who_owns_me == PLAYER_ADDR and s.who_owns_me != PLAYER_ADDR:
                s.shields = s32(s.shields - ((1 + L.type) << 1))
            else:
                s.shields = s32(s.shields - (1 + L.type))
            self.count('laser_hits_%s' % self._kind(s.type))
            if (s.type >> 4) == PLAYERS_SHIP:
                if s.shields <= 0 and s.damage <= DAMAGE_MEDIUM_COUNTER:
                    self.count('laser_survival_rolls')
                    if (self.rand() & 3) == 2:
                        s.shields = 10
                        s.damage, s.damage_counter = DAMAGE_BAD, 70
                        self.bonus_downgrade_ship(self.rand() & 3)
                        self.count('laser_survivals')
                elif s.shields <= 0:
                    self.count('laser_survival_gate_closed')
                if (self.rand() & 15) == 0 and s.shields < 32:
                    self.bonus_downgrade_ship(0)
                    self.count('downgrade_1_16')
                if (self.rand() & 31) == 0:
                    self.bonus_downgrade_ship(0)
                    self.count('downgrade_1_32')
            self.add_smoke(LASER_HIT_SMOKE)

    def player_out(self):
        """docked.status == DOCKING_OUT: always, without a mothership"""
        return True

    def armcol(self):
        """SF_ARMLink.s armcol_collisioncheck, literally (both halves); returns [(laser node, ship node)]"""
        out = []
        r1 = self.lasers.start
        r2 = self.ships.start
        by = self.by_addr

        def ab(v):
            v = s32(v)
            return s32(-v) if v < 0 else v
        while True:                                                     # armcol_newship
            if r2.status != 1:
                return out
            r11 = r2.next
            S = r2.d
            r3, r4, r5, r6 = S.x_pos, S.y_pos, S.z_pos, S.collision_size
            while r11.status == 1:                                      # armcol_newshipcheck
                T = r11.d
                r10 = s32(T.collision_size + r6)
                if ab(T.x_pos - r3) > r10:
                    break
                if ab(T.y_pos - r4) > r10 or ab(T.z_pos - r5) > r10:
                    r11 = r11.next
                    continue
                o1, o2 = T.who_owns_me, S.who_owns_me
                if o1 != o2 and o1 != addr(r2) and o2 != addr(r11):
                    T.what_hit_me = addr(r2)
                    S.what_hit_me = addr(r11)
                    self.count('ship_ship_pairs')
                r11 = r11.next
            next_ship = False
            while not next_ship:                                        # armcol_newlaser
                if r1.status != 1:
                    r2 = r2.next
                    break
                lx = r1.d.x_pos
                if not ab(r3 - lx) <= r6:
                    if lx > r3:
                        r2 = r2.next
                        break
                    if lx < r3:
                        r1 = r1.next
                        continue
                r10 = r2                                                # armcol_laserwithin
                c3, c4, c5, c6 = r3, r4, r5, r6
                while True:                                             # armcol_checknext
                    if ab(lx - c3) > c6:
                        break
                    if not (ab(r1.d.y_pos - c4) > c6 or ab(r1.d.z_pos - c5) > c6):
                        o = r1.d.who_owns_me
                        if s32(o) <= 16384:
                            out.append((r1, r10))
                        elif addr(r10) != o and r10.d.who_owns_me != o and addr(r10) != by[o].d.who_owns_me:
                            out.append((r1, r10))
                    r10 = r10.next                                      # armcol_next
                    if r10.status != 1:
                        break
                    c3, c4, c5, c6 = r10.d.x_pos, r10.d.y_pos, r10.d.z_pos, r10.d.collision_size
                r1 = r1.next                                            # armcol_newlaserrestorenext

    def bonus_collision(self, n):
        b = n.d
        o = self.by_addr[b.what_hit_me].d
        if (o.type >> 4) == PLAYERS_SHIP:
            b.shields = 0
            self.count('crystal_pickups')
            self.bonus_addpickup((b.type & 15) + 1)
        if o.what_hit_me == addr(n):
            o.what_hit_me = 0
        b.what_hit_me = 0

    def parachute_collision(self, n):
        c = n.d
        o = self.by_addr[c.what_hit_me].d
        if (o.type >> 4) == PLAYERS_SHIP:
            c.shields = PARACHUTE_NO_EXPLODE
            self.count('parachute_pickups')
            self.bonus_parachute(1)
        if o.what_hit_me == addr(n):
            o.what_hit_me = 0
        c.what_hit_me = 0

    def missile_collision(self, n):
        m = n.d
        o = self.by_addr[m.what_hit_me].d
        if (o.type >> 4) == BONUS or (o.type >> 4) == PARACHUTE:
            self.count('missile_vs_bonus_ignored')
            return
        if (o.type >> 4) == PLAYERS_SHIP and not self.player_out():     # 237-243
            o.what_hit_me = m.what_hit_me = m.shields = 0
            self.count('missile_vs_docked_player')
            return
        if (o.type >> 4) == PLAYERS_SHIP and (self.rand() & 3) == 0:
            m.who_owns_me = PLAYER_ADDR
            o.what_hit_me = 0
            m.what_hit_me = 0
            m.shields = 4 + (self.rand() & 3)
            self.count('missile_near_misses')
            return
        if m.type == WING_POD and o.special_data is not None and self.is_friend(o):
            # the only SDB here is the player's (SDB_SIDE_FRIEND): "stop yer pods from hitting ... your friends"
            o.what_hit_me = 0
            m.what_hit_me = 0
            self.count('pod_vs_friend_ignored')
            return
        if (o.type >> 4) in (BIG_SHIP, CAR) and self.big_ship_collision_check(o, m) == 0:             # 273-281
            o.what_hit_me = 0
            m.what_hit_me = 0
            return
        m.shields = 0
        if (o.type >> 4) == PLAYERS_SHIP:
            o.shields = s32(o.shields - 30)
            self.count('missile_hits_player')
        else:
            o.shields = s32(o.shields - 50)
            self.count('missile_hits_%s' % self._kind(o.type))
        o.z_roller = 64 * ((self.rand() & 2047) - 1024)
        if (self.rand() & 7) == 0:
            o.damage, o.damage_counter = DAMAGE_MEDIUM, 50
            self.count('missile_medium_damage')
            if (o.type >> 4) == PLAYERS_SHIP:
                self.bonus_downgrade_ship(self.rand() & 1)
        if (o.type >> 4) == PLAYERS_SHIP and o.shields <= 0 and o.damage <= DAMAGE_MEDIUM_COUNTER:
            self.count('missile_survival_rolls')
            if (self.rand() & 3) == 0:
                o.shields = 10
                o.damage, o.damage_counter = DAMAGE_VERY_BAD, 90
                self.bonus_downgrade_ship(self.rand() & 3)
                self.count('missile_survivals')
        if o.what_hit_me == addr(n):
            o.what_hit_me = 0
        m.what_hit_me = 0
        o.who_hit_me = m.who_owns_me

    def small_ship_collision(self, n):
        s = n.d
        o = self.by_addr[s.what_hit_me].d
        if o.type >= SECTION:
            self.count('player_vs_section')
            return
        if (o.type >> 4) == BONUS:
            o.what_hit_me = addr(n)
            self.bonus_collision(self.by_addr[s.what_hit_me])
            return
        if (o.type >> 4) == PARACHUTE:
            o.what_hit_me = addr(n)
            self.parachute_collision(self.by_addr[s.what_hit_me])
            return
        if (o.type >> 4) == WEAPON:
            o.what_hit_me = addr(n)
            self.missile_collision(self.by_addr[s.what_hit_me])
            return
        self.ship_v_ship(n, o)

    # ---------------------------------------------------------------- SF_Bonus.c
    def bonus_addpickup(self, pt):
        self.pickup_count = 16
        idx = rack_sim.add_pickup_idx(self.pickups, pt)
        if idx >= 0:
            self.count('award_%d' % idx)
            self.award(idx)

    def award(self, idx):
        if idx == 0:
            return self.bonus_wingpod(1)
        if idx == 1:
            return self.bonus_wingpod(2)
        w = {2: (W_LASER, 1), 3: (W_ATG, 10), 4: (W_ATA, 10), 5: (W_MEGA, 15), 6: (W_BEAM, 250), 7: (W_MULTI, 10),
             8: (W_MINE, 10), 9: (W_ECM, 5), 10: (W_MULTI, 3), 11: (W_ECM, 50)}
        if idx in w:
            return self.bonus_weapon(*w[idx])
        if 12 <= idx <= 14:
            return self.bonus_performance(1, ('shields', 'engine', 'control')[idx - 12])
        if idx == 15:
            self.fast_crystals = 10
            return 1
        if idx == 16:
            self.fast_crystals = 20
            return 1
        if idx == 17:
            return self.bonus_megasetup_start(40)
        return self.bonus_performance(-1, ('shields', 'engine', 'control')[idx - 18])

    def bonus_weapon(self, t, value):
        pp = self.player_perf
        if t == W_LASER and pp.weapons[t] >= 7:
            return 0
        pp.weapons[t] = s32(pp.weapons[t] + value)
        if t == W_LASER and pp.weapons[t] > 7:
            pp.weapons[t] = 7
        return 1

    def bonus_wingpod(self, value):
        p = self.player
        c = sum(1 for b in (POD_4, POD_3, POD_2, POD_1) if p.ref & b)
        if c >= 4:
            return 0
        while value > 0 and c < 4:
            value -= 1
            self.add_wing_pod(self.pnode)
            c += 1
        return 1

    def bonus_performance(self, value, what):
        pp = self.player_perf
        v = getattr(pp, what)
        if v <= 1 and value < 0:
            return 0
        if v >= 7 and value > 0:
            return 0
        v += value
        v = max(1, min(7, v))
        setattr(pp, what, v)
        if self.player.shields > (pp.shields << 5):
            self.player.shields = pp.shields << 5
        return 1

    def bonus_megasetup_start(self, value):
        p = self.player
        if p.performance is self.player_perf:
            p.performance = self.mega_perf
            self.mega_perf.engine, self.mega_perf.control, self.mega_perf.shields, w = MEGA_PERF
            self.mega_perf.weapons = list(w)
            self.player_perf.weapons[W_WING_POD] = 0
            k = self.ships.start
            while k.status == 1:
                if k.d.type == WING_POD:
                    self.player_perf.weapons[W_WING_POD] += 1
                k = k.next
            for _ in range(4):
                self.add_wing_pod(self.pnode)
            p.shields = p.performance.shields << 5
            self.mega_ship = value
            self.count('megaship_starts')
        else:
            self.count('megaship_restart_ignored')
        return 1

    def bonus_megasetup_cancel(self):
        p = self.player
        p.performance = self.player_perf
        self.bonus_deletewingpods()
        for _ in range(self.player_perf.weapons[W_WING_POD]):
            self.add_wing_pod(self.pnode)
        p.shields = p.performance.shields << 5
        self.count('megaship_cancels')

    def bonus_deletewingpods(self):
        k = self.ships.start
        while k.status == 1:
            if k.d.type == WING_POD:
                o = self.by_addr[k.d.who_owns_me].d
                o.ref = o.ref & ~k.d.ref
                nx = k.next
                self.ships.deleteitem(k)
                k = nx
            else:
                k = k.next

    def bonus_parachute(self, display):
        a = arm_randomvalue(self.rng, MAX_NICEAWARDS - 1)
        self.count('parachute_award_%d' % a)
        self.award(a)

    def bonus_downgrade_ship(self, dr):
        self.count('downgrades')
        pp = self.player_perf
        st = arm_randomvalue(self.rng, 10)
        if st <= 7:
            widx = (W_LASER, W_ATG, W_ATA, W_MEGA, W_BEAM, W_MULTI, W_MINE, 0)[st]
            get = lambda: pp.weapons[widx]          # noqa: E731

            def put(v):
                pp.weapons[widx] = v
        else:
            what = ('shields', 'engine', 'control')[st - 8]
            get = lambda: getattr(pp, what)         # noqa: E731

            def put(v):
                setattr(pp, what, v)
        orig = get()
        minimum = 0 if st <= 6 else 1
        if st <= 6:
            # A hard bounce or ram passes (damage-16)>>4, 30 and more (Ship_Control.c:440, 723). The C's shift by a
            # negative count is `asr` by a register on the ARM, which reads the count's low byte: 32 and over leaves
            # only the sign, so such a hit takes nothing off a weapon (checked against SF_Bonus.c.o).
            take = arm_randomvalue(self.rng, asr(orig, min((3 - dr) & 255, 31)))
        else:
            take = dr >> 1
        if take <= 0 or orig <= minimum:
            return
        v = orig - take
        if v < minimum:
            v = minimum
        put(v)
        if v == orig:
            return
        self.count('downgrade_effective')
        if self.player.shields > (pp.shields << 5):
            self.player.shields = pp.shields << 5

    # ---------------------------------------------------------------- SF_Status.c status_updatestatus
    def status_updatestatus(self, score_before):
        if self.display_lives > 0:
            self.display_lives -= 1
        if self.status_count >= 0:
            self.status_count -= self.status_dec
        if self.pickup_count > 0:
            self.pickup_count -= 4
        self.clock1 = (self.clock1 + 1) & 3
        self.clock2 = (self.clock2 + 1) & 31
        if self.clock3 < 1023:
            self.clock3 += 1
        if self.clock1 == 0:
            if self.fast_crystals > 0:
                self.fast_crystals -= 1
                self.count('fast_crystals_added')
                self.bonus_addpickup(1 + (self.rand() & 7))
        if self.clock2 == 0:
            if self.mega_ship > 0:
                self.mega_ship = (self.mega_ship - 1) & 255
                if self.mega_ship <= 0:
                    self.bonus_megasetup_cancel()
                    self.count('megaship_cancel_by_timer')
        if (self.rand() & 2047) == 2047 and self.space_mission == 0:
            y = self.rand()                       # right-to-left argument evaluation (SF_Status.c.o)
            x = self.rand()
            n = self.add_ship(x, y, 90 << 24, 0, PARACHUTE << 4, None, None)
            self.count('parachutes_added')
            del n
        st = self.status
        if st == STATUS_CONTINUE:
            if self.defence_timer > 0:
                self.defence_timer -= 1
        elif st == STATUS_CRASHED:
            if self.status_count < 0:
                self.respawn()
                self.count('respawns')
        elif st == STATUS_GAMEOVERWAIT:
            if self.status_count < 0:
                self.status_register(STATUS_GAMEOVER, 0, 0)
                # invented: instead of the menus, a new game on the same map. As agreed with the builder lane after
                # D2 (control_startgame's status memset in spirit): a running megaship is cancelled first, then
                # performance = player_resetperformance, rack / pickup_count / fast crystals / score cleared, 3 lives
                if self.mega_ship > 0:
                    self.mega_ship = 0
                    self.bonus_megasetup_cancel()
                self.player_perf.engine, self.player_perf.control, self.player_perf.shields, w = RESET_PERF
                self.player_perf.weapons = list(w)
                self.pickups = [0, 0, 0, 0]
                self.pickup_count = 0
                self.fast_crystals = 0
                self.score = 0
                self.lives = 3
                self.respawn()
                self.count('invented_restarts')

    def add_score(self, n):
        """message_addscore (SF_Message.c ~295-313): control_newlife at the moment of the add, when the score passes
        a multiple of 250,000 (at most one per add), up to 7 lives"""
        old = self.score
        self.score = D.s32(old + n)
        if (old % 250000) > (self.score % 250000) and self.lives < 7:
            self.lives += 1
            self.display_lives = 32
            self.count('extra_lives')

    def respawn(self):
        """SF_Status.c STATUS_CRASHED, status_count < 0"""
        self.status_register(STATUS_CONTINUE, 32, 1)
        self.display_lives = 32
        releaseitem(self.ships, self.pnode)
        p = self.player
        p.shields = p.performance.shields << 5
        p.damage = p.damage_counter = 0
        p.x_vel = p.y_vel = p.z_vel = 0
        p.x_dir = p.x_rot
        p.y_dir = 0
        p.x_control = p.y_control = 0
        p.z_roller = 0
        p.thrust_control = 0
        p.command = 0
        p.speed = 0
        p.y_rot = p.z_rot = 0
        p.x_pos, p.y_pos = self.crashed[0], self.crashed[1]
        p.z_pos = s32(self.crashed[2] + (2 << 24))
        k = self.ships.start
        while k.status == 1:
            if k.d.type == AIR_TO_AIR and k.d.who_owns_me != PLAYER_ADDR:
                k.d.shields = 0
                self.count('respawn_ata_kills')
            k = k.next

    # ---------------------------------------------------------------- the test frame
    def suspended(self):
        n = self.ships.start
        while n.status == 1:
            if n is self.pnode:
                return False
            n = n.next
        return True

    def apply_inputs(self, ops):
        p = self.player
        for op in ops:
            k = op[0]
            if k == 'pose':
                if not (p.shields > 0 and not self.suspended()):
                    raise RuntimeError('pose while dead / suspended (frame %d)' % (self.frame_no + 1))
                (p.x_pos, p.y_pos, p.z_pos, p.x_rot, p.y_rot, p.z_rot, p.x_vel, p.y_vel, p.z_vel, p.speed) = \
                    [s32(v) for v in op[1:11]]
            elif k == 'target':
                self.set_target(p, op[1] if op[1] is not None else 0)
            elif k == 'target_ship':
                n = self.find_type(op[1])
                if n is None:
                    raise RuntimeError('no live ship of type %d to target' % op[1])
                self.set_target(p, addr(n))
            elif k == 'fire':
                self.ctrl.fire = op[1]
            elif k == 'thrust':
                self.ctrl.thrust = op[1]
            elif k == 'ammo':
                p.performance.weapons[op[1]] = op[2]
            elif k == 'pods':
                for _ in range(op[1]):
                    self.add_wing_pod(self.pnode)
            elif k == 'kill':
                p.shields = 0
                self.count('kills')
            elif k == 'feed':
                self.feed.append(op[1])
            else:
                raise KeyError(k)

    def find_type(self, t):
        n = self.ships.start
        while n.status == 1:
            if n.d.type == t:
                return n
            n = n.next
        return None

    def tick(self, ops=()):
        self.apply_inputs(ops)
        d0 = self.rng.draws
        score_before = self.score
        self.update_frame()
        self.status_updatestatus(score_before)
        fed, self.feed = self.feed, []
        for c in fed:
            self.bonus_addpickup(c)
        self.frame_no += 1
        return self.rng.draws - d0

    # ---------------------------------------------------------------- observables
    def ship_row(self, n):
        s = n.d
        r = [s.type, s.x_pos & M32, s.y_pos & M32, s32(s.z_pos), s32(s.shields)]
        if 96 <= s.type <= 101:
            r += [s.x_vel, s.y_vel, s.z_vel, s.x_rot, s.y_rot, s.z_rot, s.speed, s.counter, s.ref]
        elif (s.type >> 4) == BONUS:
            r += [s.x_vel, s.y_vel, s.z_vel, s.x_rot]
        return r

    def ship_rows(self):
        return [self.ship_row(n) for n in self.ships.active()]

    def laser_rows(self):
        out = []
        for n in self.lasers.active():
            L = n.d
            o = L.who_owns_me
            ok = o if 0 <= o < 16384 else (1048576 if o == PLAYER_ADDR else M32)
            out.append([L.x_pos & M32, L.y_pos & M32, L.z_pos, L.x_pos2 & M32, L.y_pos2 & M32, L.z_pos2, L.x_vel,
                        L.y_vel, L.z_vel, L.type, L.counter, ok])
        return out

    def player_words(self):
        p = self.player
        w = [p.x_pos & M32, p.y_pos & M32, p.z_pos, p.x_rot, p.y_rot, p.z_rot, p.x_vel, p.y_vel, p.z_vel, p.speed,
             p.shields, p.damage, p.damage_counter, p.z_roller, p.counter, p.fire_request, p.ref,
             self.dead_player_counter] + p.performance.words()
        if p.performance is self.mega_perf:
            w += [1] + self.player_perf.words()
        else:
            w += [0]
        return w

    def bonus_words(self):
        return list(self.pickups) + [self.pickup_count, self.fast_crystals, self.mega_ship, self.clock1, self.clock2,
                                     self.clock3, self.bonus_collision_this_frame, self.bonus_toggle,
                                     self.adder[0] & M32, self.adder[1] & M32, self.adder[2], self.adder[3]]

    def smoke_rows(self):
        return [[n.d.counter] for n in self.smokes.active()]



# ------------------------------------------------------------------------------------------------------------------
# checksums + frame vectors (reproduced in tests/combat_test.js)


def rows_fnv(rows):
    h = 0x811C9DC5
    for r in rows:
        h = fnv1a(b''.join(u32le(v) for v in r), h)
    return h


def words_fnv(ws):
    return fnv1a(b''.join(u32le(v) for v in ws))


def map_fnv(sim, key, buf):
    """fnv1a of a live map, cached while the bytes do not change (65536 bytes a frame is slow in Python)"""
    c = sim.__dict__.setdefault('_fnvc', {})
    b = bytes(buf)
    e = c.get(key)
    if e is None or e[0] != b:
        e = c[key] = (b, fnv1a(b))
    return e[1]


CHECKSUM_DOC = (
    'FNV-1a 32 (h=0x811c9dc5; per byte h ^= b; h = h * 0x01000193 mod 2^32) over little-endian uint32 words. '
    'height/poly/coll_fnv: over the 65536 / 16384 / 16384 map bytes. lasers_fnv: per live laser in list order '
    '[x, y, z, x2, y2, z2, xv, yv, zv, type, counter, owner] with owner = grid ref (0..16383) or 1048576 (the '
    'player) else 0xffffffff. ships_fnv: per live ships-list entry in list order [type, x, y, z, shields] + for '
    'types 96..101 [xv, yv, zv, xr, yr, zr, speed, counter, ref] + for crystals (48..63) [xv, yv, zv, xr]; the '
    'player row is [0, x_pos, y_pos, z_pos, shields]. player_fnv: [x_pos, y_pos, z_pos, x_rot, y_rot, z_rot, x_vel, '
    'y_vel, z_vel, speed, shields, damage, damage_counter, z_roller, counter, fire_request (255 = none), podBits, '
    'deadPlayerCounter, perf.engine, perf.control, perf.shields, perf.weapons[0..12], then 0 if normalPerf is null '
    'else 1 + normalPerf (16 words)]. bonus_fnv: [pickups[0..3], pickupCount, fastCrystals, megaShip, clock1, clock2, '
    'clock3, collisionThisFrame, toggle, adder.x, adder.y, adder.z, adder.counter]. smokes_fnv: live smoke counters '
    'in list order. bits_fnv: [x, y, z, xv, yv, zv, type, counter, owner_key] (owner_key = owner if 0 <= owner < '
    '16384 else 0xffffffff). expl_fnv: [grid, counter] per live explosion. status: 1 continue, 3 crashed, '
    '4 gameoverwait, 5 gameover.')

FRAME_FIELDS = ('frame', 's1', 's2', 'height_fnv', 'poly_fnv', 'coll_fnv', 'nlasers', 'lasers_fnv', 'nships',
                'ships_fnv', 'player_fnv', 'status', 'status_count', 'status_dec', 'lives', 'defence_timer',
                'beam_on', 'beam_xb', 'beam_yb', 'laser_counter', 'missile_counter', 'hangar_counter', 'pod_counter',
                'pod_shield_adder', 'bonus_fnv', 'nsmokes', 'smokes_fnv', 'nbits', 'bits_fnv', 'nexpl', 'expl_fnv',
                'score', 'destroyed', 'draws')
COMPARED = FRAME_FIELDS[1:-1]


def frame_vector(sim, frame, draws):
    lr = sim.laser_rows()
    sr = sim.ship_rows()
    sm = sim.smoke_rows()
    br = sim.bit_rows()
    ex = sim.expl_rows()
    return [frame, sim.rng.s1, sim.rng.s2, map_fnv(sim, 'h', sim.h), map_fnv(sim, 'p', sim.poly),
            map_fnv(sim, 'c', sim.coll), len(lr), rows_fnv(lr), len(sr), rows_fnv(sr), words_fnv(sim.player_words()),
            sim.status, sim.status_count, sim.status_dec, sim.lives, sim.defence_timer, sim.beam_on, sim.beam_xb,
            sim.beam_yb, sim.laser_counter, sim.missile_counter, sim.hangar_counter, sim.pod_counter,
            sim.pod_shield_adder, words_fnv(sim.bonus_words()), len(sm), rows_fnv(sm), len(br), rows_fnv(br), len(ex),
            rows_fnv(ex), sim.score, sim.destroyed, draws]


def zb64(b):
    return base64.b64encode(zlib.compress(bytes(b), 9)).decode('ascii')


def _diff(a, b, row):
    out = []
    if a == b:
        return out
    for r0 in range(0, len(a), row):
        if a[r0:r0 + row] != b[r0:r0 + row]:
            out.extend(i for i in range(r0, r0 + row) if a[i] != b[i])
    return out


def _csv(r):
    return ','.join(str(v) for v in r)


def trace_text(sim, f, ops, vec, prev):
    """per-frame dump; tests/combat_test.js prints the same text for COMBAT_TRACE (diff the two)"""
    V = dict(zip(FRAME_FIELDS, vec))
    out = ['F%d in=%s rng=%d,%d draws=%d st=%d,%d,%d lives=%d dt=%d score=%d destroyed=%d lc=%d mc=%d hc=%d pc=%d '
           'psa=%d beam=%d,%d,%d' % (f, json.dumps(ops, separators=(',', ':')), V['s1'], V['s2'], V['draws'],
                                      V['status'], V['status_count'], V['status_dec'], V['lives'], V['defence_timer'],
                                      V['score'], V['destroyed'], V['laser_counter'], V['missile_counter'],
                                      V['hangar_counter'], V['pod_counter'], V['pod_shield_adder'], V['beam_on'],
                                      V['beam_xb'], V['beam_yb'])]
    out.append('  PL ' + _csv(sim.player_words()))
    out.append('  BO ' + _csv(sim.bonus_words()))
    for k, r in enumerate(sim.ship_rows()):
        out.append('  S%d %s' % (k, _csv(r)))
    for k, r in enumerate(sim.laser_rows()):
        out.append('  L%d %s' % (k, _csv(r)))
    for k, r in enumerate(sim.bit_rows()):
        out.append('  B%d %s' % (k, _csv(r)))
    out.append('  E ' + (' '.join('%d:%d' % r for r in sim.expl_rows()) or '-'))
    out.append('  M %d %s' % (len(sim.smokes.active()), _csv(r[0] for r in sim.smoke_rows())))
    pp, pc, ph = prev
    dp, dc, dh = _diff(pp, sim.poly, 128), _diff(pc, sim.coll, 128), _diff(ph, sim.h, 256)
    out.append('  MAP P %d %s | C %d %s | H %d %s' % (
        len(dp), ' '.join('%d,%d:%d>%d' % (i & 127, i >> 7, pp[i], sim.poly[i]) for i in dp[:12]),
        len(dc), ' '.join('%d,%d:%d>%d' % (i & 127, i >> 7, pc[i], sim.coll[i]) for i in dc[:12]),
        len(dh), ' '.join('%d,%d:%d>%d' % (i & 255, i >> 8, ph[i], sim.h[i]) for i in dh[:12])))
    return '\n'.join(out)


# ------------------------------------------------------------------------------------------------------------------
# scenario runner (inputs are recorded and stored in the fixture; the node test replays them)

YR_DOWN = 1024 * 1024 - 64 * 1024     # nose 22.5 degrees down; far from the 0 / 2^20 wrap (see WOBBLE_SAFE)
# Turret mode skips ship_control's rotation step, so small_fighter_damage_wobble's 'y_rot += how_bad * ((r&1023)-512)'
# is never masked or re-derived (in the C the next lines set y_rot = target.y_rot). A y_rot outside 0..2^20-1 would
# index outside the cosine table (rotate_node_from_c, add_laser). The scenarios pose y_rot inside this band every frame
# (one frame of wobble moves it at most 8 * 512).
WOBBLE_SAFE = 8192
INPUT_DOC = (
    '[frame, op, op, ...] applied in order before the frame (both sides at the same point). ops: '
    '["pose", x_pos(u32), y_pos(u32), z_pos(s32), x_rot, y_rot, z_rot, x_vel, y_vel, z_vel, speed] (only sent while '
    'the player is alive and not suspended); ["target", grid ref or null]; ["target_ship", T] (the first live '
    'ships-list entry of type T in list order); ["fire", weapon id or null] (ctrl.fire, persists); ["thrust", n] '
    '(ctrl.thrust, persists); ["ammo", i, n] (perf.weapons[i] = n on the block flown); ["pods", n] '
    '(add_wing_pod(player) n times); ["kill"] (shields = 0); ["feed", crystal id] (bonus_addpickup after the '
    "frame's status_updatestatus).")


def cellpos(xc, yc):
    """object cell -> position of its centre (uint32)"""
    return (xc << 25) & M32, (yc << 25) & M32


class Runner:
    def __init__(self, mapname, synth=None, trace=None, mock=None):
        if synth is not None:
            sim = Combat(synth['mission_map'], synth['H'], synth['P'], synth['graphics'])
            sim.name = mapname
        else:
            sim = Combat(mapname)
        if mock is not None:
            mock(sim)
        sim.boot()
        self.sim = sim
        self.name = mapname
        self.inputs = []
        self.vecs = [frame_vector(sim, 0, sim.boot_draws)]
        self.deltas = bytearray()
        self.base = (bytes(sim.poly), bytes(sim.coll), bytes(sim.h))
        self.prev = self.base
        self.trace = trace
        self.stale_frames = []
        self.notes = {}

    @property
    def p(self):
        return self.sim.player

    def alive(self):
        return self.p.shields > 0 and not self.sim.suspended()

    def frame(self, ops=()):
        sim = self.sim
        f = sim.frame_no + 1
        p = sim.player
        cur_pose = [p.x_pos & M32, p.y_pos & M32, s32(p.z_pos), p.x_rot, p.y_rot, p.z_rot, p.x_vel, p.y_vel, p.z_vel,
                    p.speed]
        ops = [list(o) for o in ops if not (o[0] == 'pose' and list(o[1:]) == cur_pose)]   # unchanged: not sent
        if ops:
            self.inputs.append([f] + ops)
        r0 = sim.cov.get('stale_target_reuse_read', 0)
        d = sim.tick(ops)
        if sim.cov.get('stale_target_reuse_read', 0) != r0:
            self.stale_frames.append(f)
        vec = frame_vector(sim, f, d)
        self.vecs.append(vec)
        cur = (bytes(sim.poly), bytes(sim.coll), bytes(sim.h))
        pp, pc, ph = self.prev
        dp, dc, dh = _diff(pp, cur[0], 128), _diff(pc, cur[1], 128), _diff(ph, cur[2], 256)
        self.deltas += struct.pack('<H', len(dp)) + b''.join(struct.pack('<HB', i, cur[0][i]) for i in dp)
        self.deltas += struct.pack('<H', len(dc)) + b''.join(struct.pack('<HB', i, cur[1][i]) for i in dc)
        self.deltas += struct.pack('<I', len(dh)) + b''.join(struct.pack('<HB', i, cur[2][i]) for i in dh)
        if self.trace and self.trace[0] <= f <= self.trace[1]:
            print(trace_text(sim, f, ops, vec, self.prev))
        self.prev = cur
        return d

    # ---- helpers for the scenario scripts
    def pose(self, x, y, z, xr=0, yr=YR_DOWN, zr=0, vel=(0, 0, 0), speed=0):
        yr = min(max(yr & ROT_LIMIT, WOBBLE_SAFE), ROT_LIMIT + 1 - WOBBLE_SAFE)
        return ['pose', x & M32, y & M32, s32(z), xr & ROT_LIMIT, yr, zr & ROT_LIMIT, s32(vel[0]), s32(vel[1]),
                s32(vel[2]), speed]

    def ground(self, x, y):
        return self.sim.find_height(x, y)

    def obj_pos(self, g, lift=0):
        xg, yg = g & 127, g >> 7
        z = (self.sim.h[((yg << 1) << 8) | (xg << 1)] - 17) << 21
        return (xg << 25) & M32, (yg << 25) & M32, max(z, 0) + lift

    @staticmethod
    def aim(src, dst):
        xr, yr, _ = target_finder(src[0], src[1], src[2], dst[0], dst[1], dst[2])
        return xr & ROT_LIMIT, yr & ROT_LIMIT

    def target_ops(self):
        """clear the player's ship target once that entry is gone (an input before the next frame: the C would read
        the freed slot, the JS keeps the dead object - the accepted deviation is kept out of the comparison)"""
        p, sim = self.p, self.sim
        t = s32(p.target)
        if t >= 16384:
            n = sim.by_addr[t]
            if n.status != 1 or sim.gen[t] != p.target_gen:
                return [['target', None]]
        return []

    def entries(self, t):
        return [n for n in self.sim.ships.active() if n.d.type == t]

    def entries_where(self, cond):
        return [n for n in self.sim.ships.active() if cond(n.d)]


def grid(xc, yc):
    return (xc & 127) + ((yc & 127) << 7)


# ---- ACADEMY1_M_09M_09 (mission M/1: difficulty 200, defence timer 50, ground laser type 3)

def scn_guns(run, frames=1000):
    """hover low over / beside the ring of 8 guns at object cells 62..64, 21..25 (and two other gun groups):
    gun lasers, laser-v-player hits (7 a hit), survival rolls, downgrades, digs, deaths, the 64-frame respawn,
    game over after the 3rd death and the invented restart. Once damaged (until DAMAGE_SLIGHT has been seen) the
    player retreats to a quiet spot and waits for the damage to wear off (BAD / MEDIUM -> SLIGHT -> NOTHING)"""
    sim = run.sim
    spots = [(63, 23, 2, 1), (59, 23, 1, 0), (63, 18, 3, 1), (52, 21, 1, 1), (66, 27, 2, 0)]
    quiet = cellpos(*_quiet_spot(sim))
    retreat = False
    for f in range(1, frames + 1):
        ops = run.target_ops()
        if run.alive():
            if run.p.damage and not sim.cov.get('damage_frames_1'):
                retreat = True
            if retreat and run.p.damage == 0:
                retreat = False
            xc, yc, zc, half = spots[(f // 180) % len(spots)]
            x, y = cellpos(xc, yc)
            x = (x + (half << 24)) & M32
            if retreat:
                x, y = quiet
            z = run.ground(x, y) + (zc << 24)
            ops.append(run.pose(x, y, z, xr=((f >> 3) * 24576) & ROT_LIMIT, yr=YR_DOWN - (((f >> 3) & 7) << 13)))
        run.frame(ops)
    run.notes['slight_damage_frames'] = sim.cov.get('damage_frames_1', 0)


def scn_sams(run, frames=900):
    """hover south of the SAM row (type 6 at y 26) and the gun row (type 2 at y 27): SAM launches (missile counter 8),
    missile-v-player hits (30), near misses (1/4: the SAM becomes the player's), MEDIUM damage (1/8) with downgrades,
    ECM fired with SAMs in the air (3 times), then an ECM with none left"""
    def sams3(r):
        return READY(r) and r.sim.frame_no >= 119 and len(r.entries(SAM_TO_AIR)) >= 3
    steps = []
    for k in range(3):
        steps += fire_once(W_ECM, name='ecm%d' % k, cond=sams3, gap=100)
    steps += fire_once(W_ECM, ['ammo', W_ECM, 0], name='ecm_none_left')
    eng = Steps(steps)
    for f in range(1, frames + 1):
        ops = run.target_ops()
        if run.alive():
            x, y = cellpos(90 if f < 400 else 98, 31)
            z = run.ground(x, y) + (4 << 24)
            ops.append(run.pose(x, y, z, xr=0, yr=YR_DOWN))
        ops += eng.ops(run, f)
        run.frame(ops)
    run.notes['steps'] = eng.done


class Steps:
    """a queue of (condition, ops, delay): the head step runs on the first frame its condition holds (ops = a list or
    a function of the runner), the next one is looked at 'delay' frames later. Keeps the scripts robust when the
    player is dead / suspended for a while."""

    def __init__(self, steps):
        self.q = list(steps)
        self.wait = 0
        self.done = []

    def ops(self, run, f):
        if f < self.wait or not self.q:
            return []
        cond, ops, delay, *name = self.q[0]
        if not cond(run):
            return []
        self.q.pop(0)
        self.wait = f + delay
        if name:
            self.done.append([name[0], f])
        return [list(o) for o in (ops(run) if callable(ops) else ops)]


def ALWAYS(run):
    return True


def ALIVE(run):
    return run.alive()


def READY(run):
    return run.alive() and run.p.counter == 0


def SAM_UP(run):
    return READY(run) and any(n.d.shields > 60 for n in run.entries(SAM_TO_AIR))


def fire_once(w, *pre, name=None, cond=READY, gap=1):
    """[pre ops + fire w] when cond, then fire off the next frame"""
    return [(cond, list(pre) + [['fire', w]], 1, name or 'fire%d' % w), (ALWAYS, [['fire', None]], gap)]


def scn_weapons(run, frames=900, variant=0):
    """every player weapon: laser levels 0..7 at a SAM base during the defence timer, then at the SAM 5 sites at
    21,92..100: ATG at a SAM base / no lock / grid 0 (= NULL) / an empty cell / no ammo, ATA with a grid target (-> an
    ATG missile), three mega bombs (9-pass blasts: a gun, a gun, a tower with sections), mines and multi-missiles refused
    without enemy ships (the lock is cleared), ECM, two ATA at SAM entries, ATG with a ship target (-> an ATA missile)"""
    sim = run.sim
    empty = next(g for g in (grid(26, 96), grid(27, 97), grid(25, 94), grid(27, 93)) if sim.poly[g] == 0)
    steps = []
    for k in range(8):
        steps.append((ALWAYS, [['ammo', W_LASER, k], ['fire', W_LASER]], 6, 'laser%d' % k))
    steps.append((ALWAYS, [['ammo', W_LASER, 2], ['fire', None]], 10))
    steps += fire_once(W_ATG, ['target', grid(21, 92)], name='atg_sam_base', gap=12)
    steps += fire_once(W_ATG, ['target', None], name='atg_no_lock')
    steps += fire_once(W_ATG, ['target', 0], name='atg_grid0')
    steps += fire_once(W_ATG, ['target', empty], name='atg_empty_cell', gap=12)
    steps += fire_once(W_ATG, ['ammo', W_ATG, 0], ['target', grid(21, 100)], name='atg_no_ammo')
    steps.append((ALWAYS, [['ammo', W_ATG, 5]], 1))
    steps += fire_once(W_ATA, ['target', grid(21, 98)], name='ata_grid_target', gap=12)
    steps.append((ALWAYS, [['ammo', W_MEGA, 3]], 1))
    for k in range(3):
        steps += fire_once(W_MEGA, name='mega%d' % k, gap=18)
    steps += fire_once(W_MINE, ['ammo', W_MINE, 5], ['target', grid(21, 95)], name='mine_refused')
    steps += fire_once(W_MULTI, ['ammo', W_MULTI, 5], ['target', grid(21, 95)], name='multi_refused')
    steps += fire_once(W_ECM, name='ecm', gap=20)
    # variant: extra frames before each missile at a SAM entry (run_scenario tries 0, 1, 2, ... until no missile reads
    # a reused ships-list slot - the accepted JS deviation - so the comparison stays clean)
    steps += [(ALWAYS, [], variant)] + fire_once(W_ATA, ['target_ship', SAM_TO_AIR], name='ata_sam', cond=SAM_UP, gap=30)
    steps += [(ALWAYS, [], variant)] + fire_once(W_ATG, ['target_ship', SAM_TO_AIR], name='atg_ship_target',
                                                 cond=SAM_UP, gap=30)
    steps += [(ALWAYS, [], variant)] + fire_once(W_ATA, ['target_ship', SAM_TO_AIR], name='ata_sam2', cond=SAM_UP,
                                                 gap=30)
    eng = Steps(steps)
    mega_over = (grid(21, 95), grid(21, 103), grid(16, 103))
    for f in range(1, frames + 1):
        ops = run.target_ops() + eng.ops(run, f)
        if run.alive():
            if f <= 48:                    # levels 0..3 at the base, 4..7 at its box 3 (ref 4: crystals from the box)
                x, y = cellpos(70, 31)
                z = run.ground(x, y) + (5 << 24)
                bx, by, bz = run.obj_pos(grid(67, 26), 1 << 24)
                if f > 24:
                    by, bz = (by + (2 << 24)) & M32, bz + (3 << 23)
                xr, yr = run.aim((x, y, z), (bx, by, bz))
            else:
                x, y = cellpos(28, 96)
                z = run.ground(x, y) + (4 << 24)
                xr, yr = ((f >> 3) * 16384) & ROT_LIMIT, YR_DOWN
                nxt = eng.q[0][3] if eng.q and len(eng.q[0]) > 3 else ''
                if nxt.startswith('mega'):
                    x, y, z = run.obj_pos(mega_over[int(nxt[4:])], 4 << 24)
            ops.insert(0, run.pose(x, y, z, xr=xr, yr=yr))
        run.frame(ops)
        if not eng.q and f > 600:
            break
    run.notes['steps'] = eng.done
    run.notes['variant'] = variant


scn_weapons.variants = range(0, 80)


def scn_beam(run, frames=600):
    """the beam laser among the SAM sites at 118..126 x 31..48: a ground target, no target, target 0 (= NULL: aims
    ahead), beam off and on, a SAM entry as target, a death while beaming (the dead branch stops it) and the beam again
    after the respawn, no ammo"""
    steps = [
        (ALWAYS, [['ammo', W_BEAM, 400], ['target', grid(120, 39)], ['fire', W_BEAM]], 40, 'beam_ground'),
        (ALWAYS, [['target', None]], 30, 'beam_no_target'),
        (ALWAYS, [['target', 0]], 20, 'beam_target0'),
        (ALWAYS, [['fire', None]], 10, 'beam_off'),
        (ALIVE, [['target', grid(126, 39)], ['fire', W_BEAM]], 20, 'beam_on_again'),
        (lambda r: r.alive() and any(n.d.shields > 40 for n in r.entries(SAM_TO_AIR)),
         [['target_ship', SAM_TO_AIR]], 40, 'beam_ship_target'),
        (ALWAYS, [['target', None]], 10),
        (ALIVE, [['kill']], 1, 'beam_death'),
        (ALIVE, [], 40, 'beam_after_respawn'),
        (ALIVE, [['ammo', W_BEAM, 0]], 15, 'beam_no_ammo'),
        (ALWAYS, [['fire', None], ['ammo', W_BEAM, 3]], 5),
        (ALIVE, [['fire', W_BEAM]], 10, 'beam_last_3'),
    ]
    eng = Steps(steps)
    for f in range(1, frames + 1):
        ops = run.target_ops()
        if run.alive():
            x, y = cellpos(122, 40)
            z = run.ground(x, y) + (5 << 24)
            ops.append(run.pose(x, y, z, xr=((f >> 3) * 8192) & ROT_LIMIT, yr=YR_DOWN))
        ops += eng.ops(run, f)
        run.frame(ops)
        if not eng.q and f > 420:
            break
    run.notes['steps'] = eng.done


RECIPES = rack_sim.AWARDS            # (recipe, name) in crystal_awards order


def scn_pods(run, frames=760):
    """wing pods: 1 + 1 + 2 (+1 refused: no free slot), pods flown into a gun's box and dug into the ground, pod lasers
    by pod_counter, thrust (pod smoke, speed + 16 a pod), refill, the megaship from the rack (D D D R), a death during
    the megaship (the cancel refills the dead player's shields: it stays controlled - and fires - while suspended),
    every crystal award fed through the rack (O O O O flushes it first; fast crystals last), a death with pods
    (they die with their ship)"""
    sim = run.sim
    sched = {}

    def at(f, *ops):
        sched.setdefault(f, []).extend([list(o) for o in ops])
    at(1, ['pods', 1])
    at(10, ['pods', 1])
    at(15, ['pods', 2])
    at(18, ['pods', 1])
    at(30, ['fire', W_LASER])
    at(51, ['thrust', 1024])
    at(81, ['thrust', 0])
    at(112, ['fire', None])
    at(130, ['pods', 4])
    at(150, ['feed', 8], ['feed', 8], ['feed', 8], ['feed', 1])
    at(215, ['fire', W_LASER])
    at(245, ['fire', None])
    tour = [k for k in range(21) if k not in (15, 16, 17)] + [15, 16]
    for n, k in enumerate(tour):
        at(300 + 5 * n + (40 if k == 16 else 0), *[['feed', 7]] * 4, *[['feed', v] for v in RECIPES[k][0] if v])
    at(500, ['thrust', 512], ['fire', W_LASER])
    at(560, ['thrust', 0], ['fire', None])
    at(600, ['pods', 3])
    at(612, ['kill'])
    killed = False
    box = grid(40, 24)
    for f in range(1, frames + 1):
        ops = run.target_ops()
        if run.alive():
            x, y = cellpos(41, 26)
            z = run.ground(x, y) + (3 << 24)
            sp = 2048
            if 20 <= f <= 22 and sim.poly[box] == 3:      # pods into the type 3 gun at 40,24 (inside its box)
                x, y = cellpos(40, 24)
                z = run.obj_pos(box)[2] + (1 << 22)
                sp = 600
            if f in (100, 101):                            # dig the pods into the ground (the player never collides)
                z = run.ground(x, y) - (1 << 23)
            ops.append(run.pose(x, y, z, xr=((f >> 3) * 16384) & ROT_LIMIT, yr=YR_DOWN, speed=sp))
            if f >= 200 and not killed and sim.mega_ship > 0 and run.p.damage == 0:
                ops.append(['kill'])
                killed = True
                run.notes['megaship_kill_frame'] = f
        ops += sched.get(f, [])
        run.frame(ops)


def scn_extralife(run, frames=1500):
    """the hangar block: mega bombs dropped round-robin over intact hangars (4750 points each) until the score passes
    250000 (an extra life: lives < 7), then on for a while"""
    sim = run.sim
    hangars = [grid(ox, oy) for oy in range(84, 109, 3) for ox in range(84, 109, 3)]
    passed = None
    idx = 0
    cur = hangars[0]
    for f in range(1, frames + 1):
        ops = run.target_ops()
        if f == 1:
            ops += [['ammo', W_MEGA, 900], ['fire', W_MEGA]]
        if run.alive():
            if run.p.counter <= 1:                         # fires this frame (counter 1 -> 0): pick the next hangar
                for k in range(len(hangars)):
                    g = hangars[(idx + k) % len(hangars)]
                    if sim.poly[g] == 7:
                        cur, idx = g, (idx + k + 1) % len(hangars)
                        break
            x, y, z = run.obj_pos(cur, 3 << 24)
            ops.insert(0, run.pose(x, y, z, xr=0, yr=YR_DOWN))
        run.frame(ops)
        if passed is None and sim.cov.get('extra_lives'):
            passed = f
        if passed is not None and f >= passed + 60:
            break
    run.notes['extra_life_at'] = passed


def _quiet_spot(sim, r0=24):
    """an object cell whose surroundings (+-r0 cells, wider than the scan window) hold no guns / SAM sites / hangars"""
    best = None
    for yc in range(8, 128, 8):
        for xc in range(8, 128, 8):
            n = 0
            for dy in range(-r0, r0):
                for dx in range(-r0, r0):
                    v = sim.poly[(((yc + dy) & 127) << 7) | ((xc + dx) & 127)]
                    if 1 <= v <= 8:
                        n += 1
            if n == 0:
                return xc, yc
            if best is None or n < best[0]:
                best = (n, xc, yc)
    return best[1], best[2]


def plan_parachute(sim, limit=40000):
    """a parachute is dropped when status_updatestatus' roll (arm_random() & 2047) == 2047. At a quiet spot an idle
    frame draws exactly 2 numbers (the comet roll at the end of update_frame, then the parachute roll), an ECM 256
    (64 x (3 velocities + the smoke's counter)) and a thrust frame with one wing pod 1 (WING_POD_SMOKE), all before the
    rolls of their frame. Find the earliest frame j (1 = the next) whose parachute roll can be made to land on a
    winning draw with E ECMs (fired at frames 1, 10, 19, ...) and T thrust frames (1..T). -> (j, E, T)"""
    r = D.ArmRandom()
    r.s1, r.s2 = sim.rng.s1, sim.rng.s2
    for h in range(limit):
        if (r.next() & 2047) != 2047:
            continue
        for j in range(1, 600):
            X = h - 2 * j + 1
            if X < 0:
                break
            E, T = divmod(X, 256)
            if (E == 0 or 1 + 9 * (E - 1) <= j) and T <= j:
                return j, E, T
    return None


def scn_parachutes(run, frames=1000):
    """parachutes on demand: at a quiet spot (no draws but the comet and parachute rolls) a planned number of ECMs (256
    draws each) and thrust frames with one wing pod (1 draw each) shift the stream so that status_updatestatus drops a
    parachute (1 in 2048, x / y drawn right to left) within a few dozen frames (plan_parachute). The first is shot at
    with an ATA missile from 12 cells (missile_collision ignores parachutes: the missile homes on until its fuel is
    gone); the second is flown into (parachute_collision -> bonus_parachute: an arm_randomvalue(17) award); then the
    first one lands and explodes (bits owned by -1)"""
    sim = run.sim
    home = cellpos(*_quiet_spot(sim))
    sched = {1: [['pods', 1]]}
    first = second = shot = picked = expected = None
    plans = []

    def plan(f0):
        j, E, T = plan_parachute(sim)
        if E:
            sched.setdefault(f0 + 1, []).extend([['ammo', W_ECM, E], ['fire', W_ECM]])
            sched.setdefault(f0 + 2 + 9 * (E - 1), []).append(['fire', None])
        if T:
            sched.setdefault(f0 + 1, []).append(['thrust', 1024])
            sched.setdefault(f0 + 1 + T, []).append(['thrust', 0])
        plans.append([f0, j, E, T])
        return f0 + j
    expected = plan(0)
    for f in range(1, frames + 1):
        ops = run.target_ops() + sched.pop(f, [])
        chutes = run.entries(PARACHUTE << 4)
        if chutes and first is None:
            first = (f - 1, chutes[0], sim.gen[addr(chutes[0])])
            run.notes['first_parachute'] = f - 1

        def is_first(n):
            return first is not None and n is first[1] and sim.gen[addr(n)] == first[2]
        later = [n for n in chutes if first is not None and not is_first(n)]
        if later and second is None:
            second = f - 1
            run.notes['second_parachute'] = f - 1
        if run.alive():
            x, y = home
            z = run.ground(x, y) + (4 << 24)
            xr, yr = 0, YR_DOWN
            if later:
                c = later[0].d
                x, y, z = c.x_pos & M32, c.y_pos & M32, s32(c.z_pos - (1 << 21))
            elif first is not None and is_first(first[1]) and first[1].status == 1 and f < first[0] + 130:
                c = first[1].d
                if shot is None or f < shot + 40:
                    x, y, z = (c.x_pos + (12 << 24)) & M32, c.y_pos & M32, s32(c.z_pos - (1 << 21))
                else:                                       # then lasers from 3 cells east, 1.25 above (nose down)
                    x, y, z = (c.x_pos + (3 << 24)) & M32, c.y_pos & M32, s32(c.z_pos + (5 << 22))
                xr, yr = run.aim((x, y, z), (c.x_pos, c.y_pos, c.z_pos - (1 << 21)))
                if shot is None and run.p.counter == 0:
                    ops += [['target_ship', PARACHUTE << 4], ['fire', W_ATA]]
                    shot = f
                    sched.setdefault(f + 1, []).append(['fire', None])
                    sched.setdefault(f + 40, []).append(['fire', W_LASER])
                    sched.setdefault(f + 100, []).append(['fire', None])
            ops.insert(0, run.pose(x, y, z, xr=xr, yr=yr))
        run.frame(ops)
        quiet = not sim.bits.active() and not sim.expl.active() and not sim.mushrooms() and \
            all(n.d.type in (0, WING_POD) for n in sim.ships.active())
        if first is not None and second is None and len(plans) == 1 and not (is_first(first[1]) and
                                                                             first[1].status == 1) and quiet and \
                not sched and run.alive():
            expected = plan(f)
        if picked is None and sim.cov.get('parachute_pickups'):
            picked = f
        if picked is not None and f > picked + 40:
            break
    run.notes.update(plans=plans, ata_at_parachute=shot, picked_up=picked, expected_second=expected)


def scn_megaship(run, frames=1450):
    """the megaship (D D D R) at a quiet spot: mega performance, 4 pods, lasers + pod lasers for 40 x 32 frames until
    clock2's countdown cancels it; meanwhile crystals are picked up (flown into) and any parachute is shot with an ATA
    missile (the first) or flown into (the next: bonus_parachute's arm_randomvalue award)"""
    sim = run.sim
    xc, yc = _quiet_spot(sim)
    run.notes['spot'] = [xc, yc]
    home = cellpos(xc, yc)
    fire_back = None
    chutes_shot = 0
    cancelled_at = None
    for f in range(1, frames + 1):
        ops = run.target_ops()
        if f == 1:
            ops += [['feed', 8], ['feed', 8], ['feed', 8], ['feed', 1], ['fire', W_LASER]]
        if fire_back == f:
            ops.append(['fire', W_LASER])
            fire_back = None
        if run.alive():
            x, y = home
            z = run.ground(x, y) + (4 << 24)
            xr, yr = ((f >> 4) * 24576) & ROT_LIMIT, YR_DOWN
            chutes = run.entries(PARACHUTE << 4)
            crystals = run.entries_where(lambda s: (s.type >> 4) == BONUS)
            if chutes and chutes_shot == 0 and fire_back is None and run.p.counter == 0:
                ops += [['target_ship', PARACHUTE << 4], ['fire', W_ATA]]
                fire_back = f + 1
                chutes_shot += 1
            elif chutes and chutes_shot >= 1:
                c = chutes[0].d
                x, y, z = c.x_pos & M32, c.y_pos & M32, s32(c.z_pos - (1 << 21))
            elif crystals and f % 40 < 20:
                c = crystals[0].d
                x, y, z = c.x_pos & M32, c.y_pos & M32, s32(c.z_pos + (1 << 18))
            ops.insert(0, run.pose(x, y, z, xr=xr, yr=yr))
        run.frame(ops)
        if cancelled_at is None and sim.cov.get('megaship_cancel_by_timer'):
            cancelled_at = f
        if cancelled_at is not None and f >= cancelled_at + 40:
            break
    run.notes['megaship_cancelled_at'] = cancelled_at


# ---- SYNTH (an invented map stored raw in its fixture; mission of EARTH1_E_11E_11: T/9)

SYNTH_SEED = 0xC0BA7001
SYNTH_MISSION = 'EARTH1_E_11E_11'
SYNTH_DOC = (
    'invented test map (tools/combat_sim.py synth_combat_map, xorshift32 seed 0xC0BA7001), stored raw in the '
    'fixture; it is handed to the JS as a map record named after ' + SYNTH_MISSION + ' (so the demo picks mission T/9: '
    'difficulty 100, defence timer 0, ground laser type 0; graphics EARTH). Gentle hills 26..41. Gun field: a 7 x 7 '
    'block of section towers (12, 13, 14, 16, 18 cycling, step 2) on flat ground (30) round object cell 32,32, ringed '
    'by guns (types 1, 2) and SAM sites (4, 5) on the even cells at Chebyshev distance 9..15 (about 170 guns: fills '
    'the 223-laser list). Hangar block: 9 x 9 hangars (type 7, 4750 points, step 3) on flat ground (30) at object '
    'cells 84..108 (extra lives every 250000 points).')


def synth_combat_map(seed=SYNTH_SEED):
    r = XorShift32(seed)
    H = bytearray(65536)
    G = 17
    coarse = [[26 + r.below(16) for _ in range(G)] for _ in range(G)]
    for y in range(256):
        gy, fy = divmod(y * 16, 256)
        for x in range(256):
            gx, fx = divmod(x * 16, 256)
            a, b = coarse[gy][gx], coarse[gy][(gx + 1) % 16]
            c, d = coarse[(gy + 1) % 16][gx], coarse[(gy + 1) % 16][(gx + 1) % 16]
            top = a * (256 - fx) + b * fx
            bot = c * (256 - fx) + d * fx
            H[(y << 8) | x] = (top * (256 - fy) + bot * fy) >> 16
    P = bytearray(16384)

    def put(ox, oy, t):
        P[((oy & 127) << 7) | (ox & 127)] = t

    def flat(x0, y0, x1, y1, h):           # object cells, inclusive
        for oy in range(y0 * 2, y1 * 2 + 2):
            for ox in range(x0 * 2, x1 * 2 + 2):
                H[((oy & 255) << 8) | (ox & 255)] = h
    cx, cy = 32, 32
    flat(cx - 8, cy - 8, cx + 8, cy + 8, 30)
    k = 0
    for oy in range(cy - 6, cy + 7, 2):
        for ox in range(cx - 6, cx + 7, 2):
            put(ox, oy, D.SECTION_TYPES[k % 5])
            k += 1
    for oy in range(cy - 15, cy + 16):
        for ox in range(cx - 15, cx + 16):
            dd = max(abs(ox - cx), abs(oy - cy))
            if 9 <= dd <= 15 and (ox + oy) % 2 == 0:
                v = r.below(100)
                if v < 52:
                    put(ox, oy, 1 if v < 40 else 2)
                elif v < 60:
                    put(ox, oy, 4 if v < 56 else 5)
    flat(82, 82, 110, 110, 30)
    for oy in range(84, 109, 3):
        for ox in range(84, 109, 3):
            put(ox, oy, 7)
    return bytes(H), bytes(P)


def synth_record():
    H, P = synth_combat_map()
    return {'name': SYNTH_MISSION, 'mission_map': SYNTH_MISSION, 'graphics': 'EARTH', 'H': H, 'P': P}


def scn_field(run, frames=520):
    """the gun field: ~170 guns fill the laser list (223); as a megaship (fed D D D R) the player drops mega bombs tower
    by tower and fills the ships list (63) with static sections, crystals, pods and SAMs; it dies (the megaship is
    cancelled), respawns and starts again"""
    sim = run.sim
    towers = [grid(ox, oy) for oy in range(26, 39, 2) for ox in range(26, 39, 2)]
    for f in range(1, frames + 1):
        ops = run.target_ops()
        if f == 1:      # the megaship (D D D R after frame 1): 224 shields, 4 pods, 1000 mega bombs
            ops += [['fire', W_MEGA], ['feed', 8], ['feed', 8], ['feed', 8], ['feed', 1]]
        if run.alive():
            live = [g for g in towers if 12 <= sim.poly[g] <= 18]
            g = live[(f // 17) % len(live)] if live else grid(32, 32)
            x, y, z = run.obj_pos(g, 7 << 24)
            ops.insert(0, run.pose(x, y, z, xr=((f >> 3) * 32768) & ROT_LIMIT, yr=YR_DOWN))
        run.frame(ops)


SCENARIOS = {
    'ACADEMY1_M_09M_09': (('guns', scn_guns), ('sams', scn_sams), ('weapons', scn_weapons)),
    'EARTH1_E_11E_11': (('beam', scn_beam), ('pods', scn_pods), ('megaship', scn_megaship),
                        ('parachutes', scn_parachutes)),
    'SYNTH': (('field', scn_field), ('extralife', scn_extralife)),
}
MAPS = tuple(SCENARIOS)
# coverage each scenario must reach (make_fixture refuses to write a fixture that lost one)
REQUIRED = {
    'ACADEMY1_M_09M_09:guns': ('gun_lasers', 'gun_digs', 'laser_hits_player', 'laser_survival_rolls', 'laser_survivals',
                               'downgrade_1_32', 'player_deaths', 'dead_player_blasts', 'respawns',
                               'gameovers', 'invented_restarts', 'damage_frames_1', 'damage_frames_3',
                               'damage_frames_4', 'ship_sections', 'shield_regen', 'parachutes_added'),
    'ACADEMY1_M_09M_09:sams': ('sam_launches', 'missile_hits_player', 'missile_near_misses', 'fired_ecm', 'ecm_kills',
                               'fire_refused_no_ammo', 'downgrade_1_16'),
    'ACADEMY1_M_09M_09:weapons': tuple('laser_level_%d' % k for k in range(8)) + (
        'crystals_box', 'player_laser_static_hits', 'player_digs', 'atg_launched', 'ata_launched', 'ata_at_type_101',
        'fire_refused_no_lock', 'fire_refused_no_ammo', 'fire_refused_no_targets', 'fired_mega', 'mega_blasts',
        'fired_ecm', 'missile_static_hits', 'missile_digs'),
    'EARTH1_E_11E_11:beam': ('beam_frames_ground', 'beam_frames_ahead', 'beam_frames_ship', 'beam_starts', 'beam_stops',
                             'beam_stopped_by_death', 'fire_refused_no_ammo', 'kills', 'missile_medium_damage',
                             'damage_frames_2', 'missile_hits_player'),   # damage_frames_4: guns (T-026: sea set here)
    'EARTH1_E_11E_11:pods': tuple('award_%d' % k for k in range(21)) + (
        'pods_added', 'pod_lasers', 'pod_thrust', 'pod_digs', 'pod_static_hits', 'explode_weapon_100', 'megaship_starts',
        'megaship_cancel_by_death', 'shields_refill_quirk', 'fast_crystals_added'),
    'EARTH1_E_11E_11:megaship': ('megaship_starts', 'megaship_cancel_by_timer', 'laser_level_7', 'pod_lasers',
                                 'crystal_pickups'),
    'EARTH1_E_11E_11:parachutes': ('parachutes_added', 'ata_at_type_64', 'missile_vs_bonus_ignored',
                                   'laser_hits_parachute', 'explode_parachute', 'parachute_pickups'),
    'SYNTH:field': ('laser_list_full', 'ships_list_full', 'static_sections', 'explode_static_section',
                    'crystals_section', 'laser_crystal_pairs_ignored', 'laser_hits_weapon_99'),
    'SYNTH:extralife': ('extra_lives', 'mega_static_hits'),
}


def run_scenario(mapname, scn, trace=None, mock=None):
    """a scenario with variants (fn.variants) is run with the first variant whose missiles never read a reused
    ships-list slot"""
    synth = synth_record() if mapname == 'SYNTH' else None
    fn = dict(SCENARIOS[mapname])[scn]
    for v in getattr(fn, 'variants', (None,)):
        run = Runner(mapname, synth, None, mock)
        if v is None:
            fn(run)
        else:
            fn(run, variant=v)
        if not run.stale_frames:
            break
    if trace:
        run = Runner(mapname, synth, trace, mock)
        if v is None:
            fn(run)
        else:
            fn(run, variant=v)
    return run


# ------------------------------------------------------------------------------------------------------------------
# unit cases for the JS pure functions (SF.laserShipCollisions, SF.scanPolyMap, SF.targetFinderFull, SF.aimLaser)

UNIT_SEED = 0xA4C01001
U_SHIP, U_EXT = 0x100000, 0x200000          # invented addresses of the case entities (> 16384)
ARMCOL_DOC = (
    'case = {ships: [[x(u32), y(u32), z(s32), collision_size, owner]], lasers: [[x, y, z, owner]], ext: [[owner]], '
    'pairs: [laser index, ship index, ...] in temp_store order}. ships and lasers are in list order (sorted by signed '
    'x, as after armlink_resortlist). owner: ["self"] (the entity itself), ["s", k] (ships[k]), ["x", j] (ext[j], an '
    'entity that is not in the ships list, e.g. a suspended player), ["n", v] (a number: 0 for crystals, a grid ref). '
    'JS: ships/ext become objects {x, y, z, collisionSize, owner} (owner = the object or the number), lasers {x, y, z, '
    'owner}; own(L) = L.owner.')


def armcol_eval(ships, lasers, ext):
    def addr_s(i):
        return U_SHIP + i * ADDR_STEP

    def addr_x(j):
        return U_EXT + j * ADDR_STEP

    def resolve(spec, me):
        kind = spec[0]
        if kind == 'self':
            return me
        if kind == 's':
            return addr_s(spec[1])
        if kind == 'x':
            return addr_x(spec[1])
        return spec[1]
    S = [(s32(x), s32(y), s32(z), s32(cs), resolve(o, addr_s(i)), addr_s(i)) for i, (x, y, z, cs, o) in
         enumerate(ships)]
    owner_of = {addr_s(i): S[i][4] for i in range(len(S))}
    for j, (o,) in enumerate(ext):
        owner_of[addr_x(j)] = resolve(o, addr_x(j))
    L = [(s32(x), s32(y), s32(z), resolve(o, None)) for (x, y, z, o) in lasers]
    out = []
    for li, si in armcol_lasers(L, S, lambda a: owner_of[a]):
        out += [li, si]
    return out


def armcol_hand_cases():
    P = 1 << 24
    cs = 1 << 22
    cases = []
    # 1 the seam: signed order puts 0x80000008 first; distances wrap through 0x7fffffff / 0x80000000
    ships = [[0x80000008, 5 * P, 3 * P, cs, ['n', 100]], [0x7FFFFFF0, 5 * P, 3 * P, cs, ['n', 101]]]
    lasers = [[0x80000004, 5 * P, 3 * P, ['n', 7]], [0x7FFFFFFC, 5 * P, 3 * P, ['n', 8]]]
    cases.append(('seam', ships, lasers, []))
    # 2 a section (negative collision size) shadows the ship after it: the laser is consumed at the section
    x0 = 10 * P
    ships = [[x0, 4 * P, 2 * P, cs, ['self']], [x0 + 1000, 4 * P, 2 * P, -(1 << 26), ['self']],
             [x0 + 2000, 4 * P, 2 * P, cs, ['self']]]
    lasers = [[x0 + 1500, 4 * P, 2 * P, ['n', 3]], [x0 + 2500, 4 * P, 2 * P, ['n', 4]]]
    cases.append(('section_shadow', ships, lasers, []))
    # 3 a laser exactly at a section's x (|d| = 0 > negative size: neither left nor right -> 'within', consumed)
    ships = [[x0, 4 * P, 2 * P, -(1 << 26), ['self']], [x0 + 10, 4 * P, 2 * P, cs, ['self']]]
    lasers = [[x0, 4 * P, 2 * P, ['n', 5]], [x0 + 20, 4 * P, 2 * P, ['n', 6]]]
    cases.append(('section_equal_x', ships, lasers, []))
    # 4 owner matrix: A (self), pod owned by A, missile owned by A, crystal (0), SAM owned by a grid ref, B (self);
    #   lasers owned by A, by the pod, by a grid ref, by an outside entity owned by A, by B
    ships = [[x0 + k * 100, 4 * P, 2 * P, cs, o] for k, o in enumerate(
        (['self'], ['s', 0], ['s', 0], ['n', 0], ['n', 4321], ['self']))]
    lasers = [[x0 + 250, 4 * P, 2 * P, o] for o in (['s', 0], ['s', 1], ['n', 16384], ['x', 0], ['s', 5])]
    cases.append(('owner_matrix', ships, lasers, [[['s', 0]]]))
    # 5 y / z outside, x inside: the laser stays 'within' for the next ship in x
    ships = [[x0, 4 * P, 2 * P, cs, ['self']], [x0 + 5, 9 * P, 2 * P, cs, ['self']], [x0 + 9, 4 * P, 6 * P, cs,
                                                                                         ['self']],
             [x0 + 12, 4 * P, 2 * P, cs, ['self']]]
    lasers = [[x0 + 8, 4 * P, 2 * P, ['n', 9]]]
    cases.append(('yz_outside', ships, lasers, []))
    # 6 a laser left of every ship is skipped, one right of every ship ends the walk
    ships = [[x0, 4 * P, 2 * P, cs, ['self']], [x0 + 3 * P, 4 * P, 2 * P, cs, ['self']]]
    lasers = [[x0 - 2 * P, 4 * P, 2 * P, ['n', 1]], [x0 + 3 * P + 7, 4 * P, 2 * P, ['n', 2]],
              [x0 + 9 * P, 4 * P, 2 * P, ['n', 3]]]
    cases.append(('left_right', ships, lasers, []))
    return [{'name': n, 'ships': s, 'lasers': l, 'ext': e, 'pairs': armcol_eval(s, l, e)} for n, s, l, e in cases]


def armcol_random_cases(r, n):
    P = 1 << 24
    cases = []
    for t in range(n):
        ns = 1 + r.below(12)
        nl = r.below(14)
        spread = (2 * P, 8 * P, 0x7FFFFFFF)[r.below(3)]
        base = r.next()
        ships = []
        for i in range(ns):
            cs = ((1 << 22), (1 << 23), (1 << 26), -(1 << 26), (1 << 22))[r.below(5)]
            x = (base + r.below(spread) - (spread >> 1)) & M32
            if i and r.below(7) == 0:
                x = ships[r.below(len(ships))][0]
            ships.append([x, r.below(2 * P), s32(r.below(2 * P)), cs, None])
        ships.sort(key=lambda s: s32(s[0]))
        for s in ships:
            k = r.below(4)
            s[4] = ['self'] if k == 0 else ['s', r.below(ns)] if k == 1 else ['n', r.below(16384)] if k == 2 else \
                ['n', 0]
        ext = [[['s', r.below(ns)]], [['self']]]
        lasers = []
        for i in range(nl):
            near = ships[r.below(ns)]
            x = (near[0] + r.below(2 * P) - P) & M32
            y = (near[1] + r.below(P) - (P >> 1)) & M32
            z = s32(near[2] + r.below(P) - (P >> 1))
            k = r.below(4)
            o = ['s', r.below(ns)] if k < 2 else ['n', r.below(16385)] if k == 2 else ['x', r.below(2)]
            lasers.append([x, y, z, o])
        lasers.sort(key=lambda l: s32(l[0]))
        cases.append({'name': 'random%d' % t, 'ships': ships, 'lasers': lasers, 'ext': ext,
                      'pairs': armcol_eval(ships, lasers, ext)})
    return cases


def armcol_geometric(c):
    """pairs a brute force (every laser v every ship, same tests and owner rules) would register"""
    out = 0
    for li, (lx, ly, lz, lo) in enumerate(c['lasers']):
        for si, (x, y, z, cs, so) in enumerate(c['ships']):
            if all(abs(s32(a - b)) <= cs for a, b in ((lx, x), (ly, y), (lz, z))):
                out += 1
    return out


def scan_cases(r):
    poly = bytearray(16384)
    for i in range(16384):
        v = r.below(100)
        poly[i] = (1 + r.below(8)) if v < 9 else (9 + r.below(60)) if v < 13 else (248 + r.below(8)) if v < 15 else 0
    spots = [(0, 0), (127, 127), (125, 3), (3, 125), (64, 64), (1, 126), (126, 1), (97, 30)]
    spots += [(r.below(128), r.below(128)) for _ in range(24)]
    return {'poly_zb64': zb64(poly), 'cases': [[x, y] + scan_poly_map(poly, x, y) for x, y in spots]}


def tf_cases(r):
    P = 1 << 24
    out = []
    pts = [((5 * P, 5 * P, P), (5 * P, 5 * P, P)), ((5 * P, 5 * P, P), (5 * P, 5 * P, 3 * P)),
           ((0x7FFFFFF0, 0, 0), (0x80000010, 0, 0)), ((0, 0, 0), (0x80000000, 0x80000000, 0x7FFFFFFF)),
           ((10 * P, 10 * P, 0), (12 * P, 8 * P, 0)), ((10 * P, 10 * P, 0), (8 * P, 12 * P, -P))]
    for _ in range(150):
        a = (r.next(), r.next(), s32(r.next() >> r.below(8)))
        k = r.below(3)
        span = (64 * P, 4 * P, 0x7FFFFFFF)[k]
        b = ((a[0] + r.below(span) - span // 2) & M32, (a[1] + r.below(span) - span // 2) & M32,
             s32(a[2] + r.below(span >> 2) - span // 8))
        pts.append((a, b))
    for (fx, fy, fz), (ax, ay, az) in pts:
        xr, yr, d = target_finder(fx, fy, fz, ax, ay, az)
        out.append([fx & M32, fy & M32, s32(fz), ax & M32, ay & M32, s32(az), xr, yr, d])
    return out


def aim_cases(r):
    P = 1 << 24
    out = []
    for k in range(60):
        x, y, z = r.next(), r.next(), s32(r.below(60 * P))
        ax, ay, az = (x + r.below(80 * P) - 40 * P) & M32, (y + r.below(80 * P) - 40 * P) & M32, s32(r.below(60 * P))
        yv = [s32(r.below(1 << 23) - (1 << 22)) if k % 3 else 0 for _ in range(3)]
        tv = [s32(r.below(1 << 24) - (1 << 23)) for _ in range(3)]
        t = (0, 1, 2, 3, 5, 7, 8, 12)[r.below(8)]
        ref = r.below(16384)
        sim = _bare_lasers()
        sim.aim_laser(s32(x), s32(y), z, s32(ax), s32(ay), az, yv[0], yv[1], yv[2], tv[0], tv[1], tv[2], t, ref)
        L = sim.lasers.active()[0].d
        out.append([x, y, z, ax, ay, az] + yv + tv + [t, ref] +
                   [L.x_pos & M32, L.y_pos & M32, L.z_pos, L.x_pos2 & M32, L.y_pos2 & M32, L.z_pos2, L.x_vel, L.y_vel,
                    L.z_vel, L.type, L.counter, L.who_owns_me])
    return out


class _BareLasers:
    """just the laser list + aim_laser / add_laser of Combat (no map needed)"""
    aim_laser = Combat.aim_laser
    add_laser = Combat.add_laser

    def __init__(self):
        self.lasers = ArmList(MAX_LASERS, Laser)
        self.cov = {}

    def count(self, k, n=1):
        pass


def _bare_lasers():
    return _BareLasers()


def make_units():
    r = XorShift32(UNIT_SEED)
    arm = armcol_hand_cases() + armcol_random_cases(r, 200)
    geo = sum(armcol_geometric(c) for c in arm)
    reg = sum(len(c['pairs']) // 2 for c in arm)
    fx = {
        'what': 'Unit cases for the JS pure functions, from tools/combat_sim.py (Maths_Stuff.s scan_poly_map, '
                'target_finder, Laser_Control.c aim_laser/add_laser, SF_ARMLink.s armcol_collisioncheck laser half); '
                'checked by tests/combat_test.js.',
        'armcol_doc': ARMCOL_DOC, 'armcol': arm,
        'armcol_stats': {'cases': len(arm), 'registered': reg, 'brute_force_overlaps': geo,
                         'note': 'brute force counts every geometric overlap (owner rules ignored): the literal walk '
                                 'registers fewer (lasers consumed early, sections shadowing)'},
        'scan_doc': 'SF.scanPolyMap(poly, xg, yg) -> grid refs: poly from poly_zb64; cases [xg, yg, refs...]',
        'scan': scan_cases(r),
        'target_finder_doc': 'SF.targetFinderFull(fx, fy, fz, ax, ay, az) -> [x_rot, y_rot, distance]; rows [fx, fy, fz, '
                             'ax, ay, az, x_rot, y_rot, distance] (x, y as uint32, z / results int32)',
        'target_finder': tf_cases(r),
        'aim_doc': 'SF.aimLaser(lasers, x, y, z, xa, ya, za, yvx, yvy, yvz, tvx, tvy, tvz, type, ref) adds one laser; '
                   'rows [x, y, z, xa, ya, za, yvx, yvy, yvz, tvx, tvy, tvz, type, ref, then the laser: x, y, z, x2, y2, '
                   'z2, xv, yv, zv, type, counter, owner] (x, y uint32)',
        'aim': aim_cases(r),
    }
    return fx


# ------------------------------------------------------------------------------------------------------------------
# fixtures

DEMO_DOC = (
    'demo choices mirrored (invented on the JS side): mission = the first T, E, M, H, D / MISS_n ascending whose '
    'location_variation equals the map name (difficulty, ground_lasertype, defence_timer); hangar capacity forced to '
    '0; power-on globals; spawn at 128,128 cells, z = ((top - 17) << 21) + (4 << 24), speed 2048; pre-loop '
    'update_frame(0) without status_updatestatus; turret mode (no flight model, no ramming, no thrust); can_see 0, no '
    'comets (the roll is drawn); game over -> GAMEOVERWAIT 64 -> GAMEOVER, reset performance, 3 lives, the CRASHED '
    'respawn steps; extra life checked once per frame at the end of status_updatestatus; no mission objectives.')


def summarize(run):
    sim = run.sim
    return {'rng_s1': sim.rng.s1, 'rng_s2': sim.rng.s2, 'rng_draws': sim.rng.draws, 'score': sim.score,
            'destroyed': sim.destroyed, 'lives': sim.lives, 'status': sim.status,
            'player': sim.player_words(), 'ships': sim.ship_rows(), 'lasers': len(sim.laser_rows()),
            'bits': len(sim.bit_rows()), 'smokes': len(sim.smoke_rows()), 'bonus': sim.bonus_words()}


def make_fixture(mapname, log=print):
    synth = synth_record() if mapname == 'SYNTH' else None
    probe = Runner(mapname, synth)
    sim0 = probe.sim
    fx = {
        'what': 'Oracle run of the M5 combat port (tools/combat_sim.py --make-fixtures); checked by tests/combat_test.js. '
                'Written from the C/asm and the original data, not from the JS.',
        'map': mapname, 'graphics': synth['graphics'] if synth else D.graphics_for(mapname),
        'mission': sim0.mission, 'demo_choices': DEMO_DOC, 'checksum': CHECKSUM_DOC,
        'frame_fields': list(FRAME_FIELDS), 'compared_fields': list(COMPARED),
        'vec_format': 'zlib+base64 of little-endian int32 rows of len(frame_fields); row 0 = after the boot (power-on, '
                      'setup_tables, spawn, the pre-loop update_frame), row k = after test frame k. draws = arm_random '
                      'draws in the frame (row 0: since power-on); diagnostics only.',
        'deltas_format': 'zlib+base64; per frame k = 1..frames: u16 n + n x (u16 index, u8 value) poly changes vs the '
                         'previous frame end; same for collision; u32 n + n x (u16 index, u8 value) height changes. Base '
                         '= the maps after the boot (boot_*_zb64).',
        'inputs_format': INPUT_DOC,
        'boot': {'poly_zb64': zb64(sim0.poly), 'coll_zb64': zb64(sim0.coll), 'height_zb64': zb64(sim0.h),
                 'rng_draws': sim0.boot_draws, 'pre_loop_draws': sim0.boot_draws - sim0.pre_draws,
                 'spawn_top': sim0.spawn_top, 'player': sim0.player_words(), 'ships': sim0.ship_rows()},
        'scenarios': {},
    }
    if synth:
        fx['synthetic'] = {'doc': SYNTH_DOC, 'name': synth['name'], 'planet': synth['name'].split('_', 1)[0],
                           'variant': synth['name'].split('_', 1)[1], 'graphics': synth['graphics'],
                           'H_MAP_zb64': zb64(synth['H']), 'P_MAP_zb64': zb64(synth['P'])}
    for scn, fn in SCENARIOS[mapname]:
        run = run_scenario(mapname, scn)
        missing = [k for k in REQUIRED.get('%s:%s' % (mapname, scn), ()) if not run.sim.cov.get(k)]
        if missing or (scn == 'field' and (run.sim.cov.get('max_lasers') != 223 or run.sim.cov.get('max_ships') != 63)):
            raise RuntimeError('%s %s: coverage lost: %s (max_lasers %s, max_ships %s)' % (
                mapname, scn, missing, run.sim.cov.get('max_lasers'), run.sim.cov.get('max_ships')))
        if run.stale_frames:
            raise RuntimeError('%s %s: a missile read a reused ships-list slot at frames %s (accepted JS deviation): '
                               'change the scenario' % (mapname, scn, run.stale_frames[:10]))
        vb = b''.join(struct.pack('<%di' % len(v), *[s32(x) for x in v]) for v in run.vecs)
        cov = {k: v for k, v in sorted(run.sim.cov.items())}
        fx['scenarios'][scn] = {
            'doc': ' '.join((fn.__doc__ or '').split()), 'frames': len(run.vecs) - 1, 'inputs': run.inputs,
            'vec_zb64': base64.b64encode(zlib.compress(vb, 9)).decode('ascii'),
            'deltas_zb64': base64.b64encode(zlib.compress(bytes(run.deltas), 9)).decode('ascii'),
            'coverage': cov, 'notes': run.notes, 'final': summarize(run)}
        log('  %-10s frames=%4d inputs=%4d draws=%7d score=%7d lives=%d  %s' % (
            scn, len(run.vecs) - 1, len(run.inputs), run.sim.rng.draws, run.sim.score, run.sim.lives,
            ' '.join('%s=%s' % kv for kv in sorted(cov.items()) if not kv[0].startswith(('crystals_', 'damage_')))[:600]))
    os.makedirs(FIXDIR, exist_ok=True)
    path = os.path.join(FIXDIR, 'combat_%s.json' % mapname)
    with open(path, 'w', newline='\n') as f:
        json.dump(fx, f, separators=(',', ':'))
        f.write('\n')
    return path, fx


def make_fixtures(only=None):
    for name in MAPS:
        if only and name not in only:
            continue
        print(name)
        path, fx = make_fixture(name)
        print('  -> %s  %d bytes' % (os.path.relpath(path, ROOT), os.path.getsize(path)))
    if not only or 'units' in only:
        u = make_units()
        path = os.path.join(FIXDIR, 'combat_units.json')
        with open(path, 'w', newline='\n') as f:
            json.dump(u, f, separators=(',', ':'))
            f.write('\n')
        print('units: armcol %d cases (%d pairs, %d brute-force overlaps), scan %d, target_finder %d, aim %d -> %s  %d '
              'bytes' % (len(u['armcol']), u['armcol_stats']['registered'], u['armcol_stats']['brute_force_overlaps'],
                         len(u['scan']['cases']), len(u['target_finder']), len(u['aim']), os.path.relpath(path, ROOT),
                         os.path.getsize(path)))


# ------------------------------------------------------------------------------------------------------------------
# self-tests


def _parse_perf(name):
    import re
    src = open(os.path.join(FINAL, 'Star3000.c'), encoding='latin1').read()
    a = src.index('performance_data\t' + name) if ('performance_data\t' + name) in src else src.index(name + ' =')
    body = src[a:src.index('};', a)]
    body = re.sub(r'//[^\n]*', '', body)
    nums = [int(v) for v in re.findall(r'-?\d+', body.split('=', 1)[1])]
    return nums[0], nums[1], nums[2], tuple(nums[3:16])


def _parse_awards():
    import re
    src = open(os.path.join(FINAL, 'SF_Bonus.c'), encoding='latin1').read()
    a = src.index('crystal_awards [MAX_AWARDS] =')
    body = src[a:src.index('};', a)]
    rows = re.findall(r'\{([^{}]*?bonus_\w+[^{}]*?)\}', body)
    out = []
    for row in rows:
        parts = [p.strip() for p in row.split(',')]
        out.append((parts[4], parts[5], parts[7]))
    return out


def _flat_combat(level=40, objects=(), mission_map='EARTH1_E_11E_11'):
    H = bytearray([level]) * 65536
    P = bytearray(16384)
    for (x, y, t) in objects:
        P[(y << 7) | x] = t
    c = Combat(mission_map, bytes(H), bytes(P), 'EARTH')
    c.boot()
    return c


def _selftest():
    n_ok = [0]

    def check(cond, what):
        if not cond:
            raise AssertionError(what)
        n_ok[0] += 1

    # --- tables parsed back from the C
    check(_parse_perf('player_resetperformance') == RESET_PERF, 'player_resetperformance == Star3000.c %s' %
          (_parse_perf('player_resetperformance'),))
    check(_parse_perf('player_megaperformance') == MEGA_PERF, 'player_megaperformance == Star3000.c')
    aw = _parse_awards()
    check(len(aw) == 21, '21 crystal awards')
    want = {2: ('bonus_weapon', 'WEAPON_LASER', '1'), 3: ('bonus_weapon', 'WEAPON_ATG', '10'),
            4: ('bonus_weapon', 'WEAPON_ATA', '10'), 5: ('bonus_weapon', 'WEAPON_MEGA_BOMB', '15'),
            6: ('bonus_weapon', 'WEAPON_BEAM_LASER', '250'), 7: ('bonus_weapon', 'WEAPON_MULTI_MISSILE', '10'),
            8: ('bonus_weapon', 'WEAPON_MINE', '10'), 9: ('bonus_weapon', 'WEAPON_ECM', '5'),
            10: ('bonus_weapon', 'WEAPON_MULTI_MISSILE', '3'), 11: ('bonus_weapon', 'WEAPON_ECM', '50'),
            17: ('bonus_megasetup_start', '40', '0')}
    check(all(aw[k] == v for k, v in want.items()), 'award functions / parameters == SF_Bonus.c crystal_awards')
    check([a[0] for a in aw[12:15]] == ['bonus_performance'] * 3 and [a[1] for a in aw[18:21]] == ['-1'] * 3,
          'performance upgrades / traps')

    # --- Maths_Stuff.s
    check(divide(1000, 7) == 142 and divide(-1000, 7) == -142 and divide(1000, -7) == -142 and divide(5, 0) == 0x7FFFFFFF,
          'divide: truncation, signs, /0 -> &7fffffff')
    check(find_rotation(0, 0) == 0 and find_rotation(0, 5) == 0 and find_rotation(0, -5) == 512 * 1024 and
          find_rotation(-5, 0) == 256 * 1024 and find_rotation(5, 0) == 768 * 1024, 'find_rotation quadrants')
    q = find_rotation(3, 3)
    check(q == 1024 * 1024 - tan_table()[1024] and find_rotation(-3, 3) == tan_table()[1024],
          'find_rotation diagonals use tangent_table[1024] (%d)' % q)
    xr, yr, d = target_finder(0, 0, 0, 0, -(10 << 24), 0)          # straight 'north' (y decreasing), level
    check(xr == 0 and yr == 0 and abs(d - (10 << 24)) < (10 << 24) // 50, 'target_finder north, distance ~10 cells '
                                                                           '(%d)' % d)
    xr, yr, d = target_finder(0, 0, 10 << 24, 0, -(10 << 24), 0)    # 45 degrees down
    check(yr > 768 * 1024 and xr == 0, 'target_finder: target below -> y_rot in the 4th quadrant (%d)' % yr)
    poly = bytearray(16384)
    for (x, y, t) in ((5, 10, 1), (6, 10, 9), (7, 10, 8), (35, 10, 3), (36, 10, 2), (3, 11, 2), (127, 40, 4),
                      (0, 41, 5)):
        poly[(y << 7) | x] = t
    refs = scan_poly_map(poly, 6, 10)
    check(refs == [(10 << 7) | 5, (10 << 7) | 7, (10 << 7) | 35], 'scan_poly_map: x & ~3 -> columns 4..35, types '
                                                                   '1..8 (%s)' % refs)
    refs = scan_poly_map(poly, 125, 20)
    check(refs == [(40 << 7) | 127, (41 << 7) | 0], 'scan_poly_map wraps x and y (%s)' % refs)
    rr = XorShift32(77)
    for _ in range(200):
        n = rr.below(300)
        a = D.ArmRandom()
        a.s1, a.s2 = rr.next(), rr.next() | 1
        b = D.ArmRandom()
        b.s1, b.s2 = a.s1, a.s2
        v = arm_randomvalue(a, n)
        raw = b.next() & 0xFFFF
        acc = 0
        for bit in range(15, -1, -1):
            if raw & (1 << bit) and acc + (1 << bit) <= n:
                acc += 1 << bit
        check(v == acc and 0 <= v <= max(n, 0), 'arm_randomvalue(%d) = %d (greedy over the low 16 bits)' % (n, v))

    # --- armcol: hand cases (expected pairs written out) + the literal two-half walk == the laser-half function
    hc = {c['name']: c['pairs'] for c in armcol_hand_cases()}
    check(hc['seam'] == [0, 0, 0, 1, 1, 0, 1, 1], 'armcol seam %s' % hc['seam'])
    check(hc['section_shadow'] == [0, 0, 1, 0], 'armcol: the section shadows the ship after it %s' % hc['section_shadow'])
    check(hc['section_equal_x'] == [1, 1], 'armcol: a laser at a section x is consumed there %s' % hc['section_equal_x'])
    check(hc['owner_matrix'] == [0, 3, 0, 4, 0, 5, 1, 2, 1, 3, 1, 4, 1, 5, 2, 0, 2, 1, 2, 2, 2, 3, 2, 4, 2, 5, 3, 1,
                                 3, 2, 3, 3, 3, 4, 3, 5, 4, 0, 4, 1, 4, 2, 4, 3, 4, 4],
          'armcol owner matrix %s' % hc['owner_matrix'])
    check(hc['yz_outside'] == [0, 0, 0, 3], 'armcol y/z outside keeps walking %s' % hc['yz_outside'])
    check(hc['left_right'] == [1, 1], 'armcol left laser skipped, right laser ends %s' % hc['left_right'])
    rr = XorShift32(99)
    for c in armcol_random_cases(rr, 150):
        sim = Combat.__new__(Combat)
        sim.ships = ArmList(len(c['ships']) + 2 + len(c['ext']), CShip)
        sim.lasers = ArmList(len(c['lasers']) + 1, Laser)
        sim.by_addr = {}
        sim.cov = {}
        nodes = []
        for k, (x, y, z, cs, o) in enumerate(c['ships']):
            n = sim.ships.addtolist()
            n.d.x_pos, n.d.y_pos, n.d.z_pos, n.d.collision_size = s32(x), s32(y), s32(z), s32(cs)
            nodes.append(n)
        ext = []
        for j in range(len(c['ext'])):
            n = sim.ships.addtolist()
            ext.append(n)
        for n in ext:
            suspenditem(sim.ships, n)
        addr_of = {}
        for k, n in enumerate(nodes):
            addr_of[('s', k)] = addr(n)
        for j, n in enumerate(ext):
            addr_of[('x', j)] = addr(n)
        for n in nodes + ext:
            sim.by_addr[addr(n)] = n

        def res(spec, me):
            return me if spec[0] == 'self' else addr_of[(spec[0], spec[1])] if spec[0] in 'sx' else spec[1]
        for k, n in enumerate(nodes):
            n.d.who_owns_me = res(c['ships'][k][4], addr(n))
        for j, n in enumerate(ext):
            n.d.who_owns_me = res(c['ext'][j][0], addr(n))
        lnodes = []
        for (x, y, z, o) in c['lasers']:
            n = sim.lasers.addtolist()
            n.d.x_pos, n.d.y_pos, n.d.z_pos, n.d.who_owns_me = s32(x), s32(y), s32(z), res(o, None)
            lnodes.append(n)
        got = []
        for ln, sn in Combat.armcol(sim):
            got += [lnodes.index(ln), nodes.index(sn)]
        check(got == c['pairs'], 'armcol literal walk == laser half (%s)' % c['name'])

    # --- boot: the player first (type 0), 32 beam lasers suspended, the list then takes 223 lasers; adder crystal
    c = _flat_combat(40)
    act = c.ships.active()
    check(act[0] is c.pnode and c.player.type == 0 and c.player.collision_size == 1 << 22 and
          c.player.shields == 64 and c.player.who_owns_me == PLAYER_ADDR, 'player entry')
    check(len(act) == 2 and 48 <= act[1].d.type <= 55 and act[1].d.x_pos == 0 and act[1].d.y_pos == 0 and
          act[1].d.z_pos == c.find_height(0, 0), 'the pre-loop frame drops the adder crystal at 0,0 (on the ground)')
    check(not c.lasers.active() and all(b.status == 1 for b in c.beam_nodes), 'beam lasers suspended (status 1)')
    k = 0
    while c.lasers.sorttolist(0, node_x) is not None:
        k += 1
    check(k == 223, 'laser list holds 223 next to the 32 beam lasers (%d)' % k)
    c = _flat_combat(40)
    check(c.boot_draws - c.pre_draws > 0 and c.rng.draws == c.boot_draws, 'boot draws counted')
    check(c.player.z_pos == ((40 - 17) << 21) + (4 << 24) and c.player.x_pos == s32(128 << 24), 'spawn')

    # --- death, the 64-frame respawn, game over, the invented restart
    c = _flat_combat(40)
    c.tick([('kill',)])
    check(c.suspended() and c.status == STATUS_CRASHED and c.lives == 2 and c.status_count == 63,
          'kill: suspended, crashed 64 (counted once), 2 lives')
    crash = list(c.crashed)
    n = 0
    while c.status == STATUS_CRASHED:
        c.tick()
        n += 1
    check(n == 64 and not c.suspended() and c.player.shields == 64 and c.player.z_pos == crash[2] + (2 << 24) and
          c.status == STATUS_CONTINUE and c.status_count == 32, 'respawn after 64 more frames at the crash + 2 cells '
                                                                  '(%d)' % n)
    check(c.dead_player_counter == 65 and c.cov.get('dead_player_blasts') == 24,
          'dead player: 16 + 8 blasts in 65 dead frames (%s)' % c.cov.get('dead_player_blasts'))
    for _ in range(2):
        c.tick([('kill',)])
        while c.status == STATUS_CRASHED:
            c.tick()
    check(c.status == STATUS_GAMEOVERWAIT and c.lives == 0, 'third death: game over wait')
    n = 0
    while c.status == STATUS_GAMEOVERWAIT:
        c.tick()
        n += 1
    check(n == 64 and c.status == STATUS_CONTINUE and c.lives == 3 and not c.suspended() and
          c.player_perf.words() == Perf(RESET_PERF, 'x').words(), 'invented restart after 64 frames (%d)' % n)

    # --- megaship from the rack, death during the megaship: the cancel refills the dead player's shields
    c = _flat_combat(40)
    for t in (8, 8, 8, 1):
        c.tick([('feed', t)])
    check(c.mega_ship == 40 and c.player.performance is c.mega_perf and c.player.shields == 7 << 5 and
          c.player.ref == 15 and len([n for n in c.ships.active() if n.d.type == WING_POD]) == 4, 'megaship: 4 pods')
    c.tick([('kill',)])
    check(c.suspended() and c.player.shields == 64 and c.mega_ship == 0 and c.player.performance is c.player_perf and
          c.status == STATUS_CRASHED, 'death during the megaship: cancel refills the shields of the suspended player')
    c.tick()
    check(c.dead_player_counter == 0 and c.cov.get('dead_player_blasts', 0) == 1, 'the refilled player is controlled, '
                                                                                  'not blown up (one blast: the kill frame)')

    # --- ECM: kills weapons except mega bombs / pods, 64 x (3 + 1) draws
    c = _flat_combat(40)
    c.tick([('pods', 1)])
    c.add_sam(c.player.x_pos, c.player.y_pos, 0, PLAYER_ADDR, 5)
    d0 = c.rng.draws
    c.player.counter = 0
    c.player.fire_request = W_ECM
    c.player_ship_control()
    check(c.rng.draws - d0 == 256 and c.player.performance.weapons[W_ECM] == 2 and
          [n.d.shields for n in c.ships.active() if n.d.type == SAM_TO_AIR] == [0] and
          [n.d.shields for n in c.ships.active() if n.d.type == WING_POD] == [120], 'ECM')

    # --- beam: start releases the 32 segments at the list front, update draws 2, stop suspends
    c = _flat_combat(40)
    c.start_beam_lasers()
    check([n for n in c.lasers.active()] == c.beam_nodes[::-1], 'beam segments released at the front (31..0)')
    d0 = c.rng.draws
    c.update_beam_lasers()
    check(c.rng.draws - d0 == 2, 'update_beam_lasers draws the two benders')
    c.stop_beam_lasers()
    check(not c.lasers.active() and c.beam_on == 0, 'beam stopped')

    # --- determinism of a whole scenario
    a = run_scenario('EARTH1_E_11E_11', 'pods')
    b = run_scenario('EARTH1_E_11E_11', 'pods')
    check(a.vecs == b.vecs and a.inputs == b.inputs and not a.stale_frames, 'deterministic scenario run')

    print('combat_sim self-tests passed (%d checks)' % n_ok[0])


# ------------------------------------------------------------------------------------------------------------------
# CLI


def _parse_scn(arg):
    if ':' in arg:
        m, scn = arg.split(':', 1)
    else:
        m, scn = MAPS[0], arg
    if m not in SCENARIOS or scn not in dict(SCENARIOS[m]):
        sys.exit('unknown scenario %s:%s (have %s)' % (m, scn, ', '.join('%s:%s' % (k, s) for k, v in SCENARIOS.items()
                                                                          for s, _ in v)))
    return m, scn


def _cli_trace(argv):
    try:
        sys.stdout.reconfigure(newline='\n')
    except (AttributeError, ValueError):
        pass
    m, scn = _parse_scn(argv[0])
    run_scenario(m, scn, trace=(int(argv[1]), int(argv[2])))


def _cli_list(argv):
    for m in MAPS:
        for scn, fn in SCENARIOS[m]:
            if argv and ('%s:%s' % (m, scn)) not in argv and m not in argv:
                continue
            run = run_scenario(m, scn)
            print('== %s:%s frames=%d inputs=%d stale=%s notes=%s' % (m, scn, len(run.vecs) - 1, len(run.inputs),
                                                                     run.stale_frames[:5], json.dumps(run.notes)))
            print('   ' + ' '.join('%s=%s' % kv for kv in sorted(run.sim.cov.items())))


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    D.dent_sim.need_original()
    a = sys.argv[1:]
    if not a:
        _selftest()
    elif a[0] == '--make-fixtures':
        make_fixtures(a[1:] or None)
    elif a[0] == '--trace' and len(a) >= 4:
        _cli_trace(a[1:])
    elif a[0] == '--list':
        _cli_list(a[1:])

    else:
        print(__doc__.encode('ascii', 'replace').decode('ascii'))
        sys.exit(2)

# made with ❤ by idlebg.com
