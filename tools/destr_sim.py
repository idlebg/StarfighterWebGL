"""Reference port of Star Fighter (3DO, 1995) static-object destruction (M3) - the oracle for demo/js M3.

Written straight from the C / ARM sources in source/final_code/, without looking at the JS port:

  Setup_Tables.c   setup_tables            score fix (statics 0..63 then ships 0..127; only when the graphics file was
                                           just loaded - SF_Access.c reloads it only when the planet changes), hit counters +
                                           pointers 248..255 (x outer, y inner, LIVE poly_map), hangar capacity,
                                           clouds (id 60), EL big tree -> tall tree, star field + planets draws
  Collision.s      check_collision, check_collision_boxes, find_height (find_ground_height)
  Explosion.c      static_explode, explode_next_frame, explosion_update, explode_static_graphic (16 styles),
                   explode_static_from_collision_box, add_explosion_section, explosion_section_control,
                   find_group_centre_point, add_section_smoke, explode_ship + explode_ship_from_collision_box
                   (static SECTION case only), dent_ground (tools/dent_sim.py, with the live poly map)
  Graphics_Set.c   explosion_check_earth_land_graphics, explosion_next_frame_earth_land_graphics,
                   check_bonus_earth_land_graphics (state only), STATIC_REPLACE_WITH (collision 50)
  Bit_Control.c    add_bit (reuse of the weakest bit when the list is full), bit_update
  Smoke_Control.c  add_smoke (draws, counter, 127-slot list), smoke_update -> update_mushroom
  SF_ARMLink.s     armlink_initialise / addtolist / sorttolist / deleteitem / resortlist - ported literally as a
                   doubly linked list (status 0 free, 1 active, 2 end marker: a list of N items holds N-1)
  Maths_Stuff.s    rotate_node_from_c + SF_Resources/Data/Cosine (2048 BE longs, sine = cos[i + 768])
  SF_Control.c     control_registerdeath (= armlink_deleteitem for a section)

The smoke list is modelled by counter only (Smoke_Control.c add_smoke / smoke_update / update_mushroom, 127 usable
slots, lowest-counter reuse when full, which can cut a mushroom cloud short); MEDIUM_MUSHROOM_CLOUD's counter is
never assigned in the C (invented 8). Not modelled (the test contract): add_bonus is a no-op, but the colour draw
arm_random()&7 in its argument list is kept, and so is explode_ship_from_collision_box's (arm_random()&15)==0 roll for
sections; status_groundhit (no mission ground list: tools/space_sim.py), sounds, burn marks, smoke positions, the player's ship (it only
takes one of the 63 ship slots: 62 usable), lasers, comets, war_updatemissionships.

THE TEST FRAME (both sides): inputs static_explode(grid, damage) -> (1) smoke_update's mushroom draws ->
(2) bit_update -> (3) explosion_update -> (4) ships list update (sections: explosion_section_control) ->
(5) collision_update's first pass (shields <= 0 -> explode_ship) -> (6) armlink_resortlist(ships).

    python tools/destr_sim.py                          # self-tests
    python tools/destr_sim.py --make-fixtures          # writes tests/fixtures/destr_<MAP>.json
    python tools/destr_sim.py --trace SCENARIO FROM TO # per-frame dump of frames FROM..TO (1-based, inclusive)
        SCENARIO = [MAP:]name (MAP defaults to ACADEMY1_M_09M_09); ACADEMY1_M_09M_09 / EARTH1_E_11E_11: setup chain
        towers strike rubble; SYNTH (an invented map, see synth_map): setup sections flood seam zoo strike
        same format as: DESTR_TRACE=MAP:name:FROM:TO node tests/destr_test.js
    python tools/destr_sim.py --list MAP               # scenario inputs + per-frame summary

made with ❤ by idlebg.com
"""
import base64, json, os, struct, sys, zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dent_sim  # noqa: E402  (our lane: ArmRandom, dent_ground, load_map, fnv1a, XorShift32)
from dent_sim import ArmRandom, XorShift32, fnv1a, load_map  # noqa: E402

sys.setrecursionlimit(50000)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, 'source', '3do-star-fighter', 'SF_Resources')
FINAL = os.path.join(ROOT, 'source', 'final_code')
FIXDIR = os.path.join(ROOT, 'tests', 'fixtures')

M32 = 0xFFFFFFFF
MIN32 = -0x80000000
ROT_LIMIT = (1024 * 1024) - 1


def s32(v):
    v &= M32
    return v - 0x100000000 if v & 0x80000000 else v


def asr(v, n):
    """ARM 'asr #n' / C >> on a signed long."""
    return s32(v) >> n


def cdiv(a, b):
    """C (ARM C library) signed division: truncates towards zero."""
    a, b = s32(a), s32(b)
    q = abs(a) // abs(b)
    return s32(q if (a < 0) == (b < 0) else -q)


def u32le(v):
    return struct.pack('<I', v & M32)


# ------------------------------------------------------------------------------------------------------------------
# constants (headers)

# Graphics_Set.h
EARTH_LAND, EARTH_SEA, CHEMICAL, THORG, SPACE_GFX, DEATH_STAR = range(6)
OBJECT_NOTHING, OBJECT_CLOUD, OBJECT_BONUS_CRYSTAL_ADDER = 0, 60, 61
EL_GUN1, EL_SAM_BASE3, EL_HANGER, EL_TALL_HANG = 1, 6, 7, 8
EL_B_OFFICE, EL_T_OFFICE, EL_BIG_TREE, EL_TALL_TREE = 10, 13, 25, 34
SP_AST_2_H0, SP_AST_1_H0, SP_MAX = 9, 17, 24            # the simple rocks 9..16, the complex ones 17..24, height 0..7 cells each
SPACE_GUN_HEIGHT = {1: 17, 2: 17 + 32, 3: 17 + 64, 4: 17, 5: 17 + 32, 6: 17 + 64}       # SP_SPACE_GUNL .. SP_SPACE_SAMH
# Setup_Tables.h collision pointers
COLL_UP_RIGHT, COLL_UP, COLL_UP_LEFT, COLL_LEFT, COLL_DOWN_LEFT, COLL_DOWN, COLL_DOWN_RIGHT, COLL_RIGHT = range(248, 256)
POINTER_STEP = {COLL_UP_RIGHT: (1, 1), COLL_UP: (0, 1), COLL_UP_LEFT: (-1, 1), COLL_LEFT: (-1, 0),
                COLL_DOWN_LEFT: (-1, -1), COLL_DOWN: (0, -1), COLL_DOWN_RIGHT: (1, -1), COLL_RIGHT: (1, 0)}
# Ship_Struct.h
PLAYERS_SHIP, SMALL_SHIP, BIG_SHIP, BONUS, PARACHUTE, SATELLITE, WEAPON, CAR = range(8)
SECTION, SHIP_SECTION = 256, 512
MAX_SHIPS = 64
# Explosion.h
PARACHUTE_NO_EXPLODE = -32768
STYLE_NORMAL, STYLE_MEGA_BOMB, STYLE_COMET, STYLE_LOADS_OF_BITS = 0, 1, 2, 3
GROUP_0, GROUP_1, GROUP_2, GROUP_3, GROUP_4, GROUP_5 = 1, 2, 4, 8, 16, 32
MAX_EXPLOSIONS = 32
MAX_BITS = 64            # Bit_Struct.h
# Smoke_Control.h smoke types and add_smoke's own arm_random draws per type (switch in add_smoke, before allocation)
(SMALL_THRUSTER_SMOKE, EXPLOSION_SMOKE, MUSHROOM_SMOKE, BIG_MUSHROOM_CLOUD, SMALL_MUSHROOM_CLOUD, MISSILE_SMOKE,
 BIG_THRUSTER_SMOKE, BIG_DAMAGE_SMOKE, WING_POD_SMOKE, LASER_HIT_SMOKE, MEDIUM_MUSHROOM_CLOUD, BLACK_EXPLOSION_SMOKE,
 SMALL_EXPLOSION_SMOKE, BIG_EXPLOSION_SMOKE, SMALL_DAMAGE_SMOKE, SECTION_SMOKE, SECTION_SMOKE2, SECTION_SMOKE3,
 SECTION_SMOKE4) = range(19)
SMOKE_DRAWS = {0: 1, 1: 2, 2: 1, 3: 0, 4: 0, 5: 1, 6: 2, 7: 1, 8: 1, 9: 0, 10: 0, 11: 1, 12: 2, 13: 2, 14: 1,
               15: 2, 16: 1, 17: 2, 18: 1}   # 10 MEDIUM_MUSHROOM_CLOUD has no case at all (counter uninitialised)
# add_smoke's counter per type: (base, mask) of 'counter = base + (arm_random() & mask)' - always the first draw -
# or a fixed int. MEDIUM_MUSHROOM_CLOUD: no case, 'long counter' is never assigned (whatever the register/stack held):
# invented 8, the same as the other clouds (only matters for which smoke a full list evicts).
MEDIUM_MUSHROOM_COUNTER = 8
SMOKE_COUNTER = {0: (8, 3), 1: (8, 7), 2: (16, 7), 3: 8, 4: 8, 5: (4, 3), 6: (8, 3), 7: (8, 3), 8: (4, 3), 9: 7,
                 10: MEDIUM_MUSHROOM_COUNTER, 11: (8, 7), 12: (8, 7), 13: (8, 7), 14: (8, 3), 15: (4, 3), 16: (4, 3),
                 17: (6, 3), 18: (6, 3)}
MAX_SMOKES = 128          # Smoke_Struct.h: 127 usable

# Graphics_Set.c explosion_check_earth_land_graphics: type -> (EARTH_LAND_HIDDEN_BONUS?, style, STATIC_REPLACE_WITH)
# styles = REF_STATIC_EXPLODE_* (Graphics_Set.h): 0 SMALL 1 SMALL_MUSHROOM 2 SMALL_FAST 3 SMALL_FAST_MUSHROOM
# 4 MEDIUM 5 MEDIUM_MUSHROOM 6 MEDIUM_FAST 7 MEDIUM_FAST_MUSHROOM 8 BIG 9 BIG_MUSHROOM 10 BIG_FAST
# 11 BIG_FAST_MUSHROOM 12 MEGATOWER_2_GROUPS 13 TOWER_1_GROUP 14 STAR_TOWER_4_GROUPS 15 PALACE_REL_3_GROUPS
EL_RECIPES = {
    1: (True, 0, 38), 2: (False, 1, 38), 3: (False, 3, None), 4: (False, 2, 38), 5: (False, 3, 38),
    6: (False, 7, 38), 7: (False, 11, 36), 8: (False, 11, 35), 9: (True, 8, None), 10: (False, 8, 36),
    11: (False, 10, 35), 12: (False, 12, 38), 13: (False, 13, 35), 14: (False, 12, 38), 15: (False, 8, 35),
    16: (False, 13, 35), 17: (False, 8, 35), 18: (False, 13, 38), 19: (False, 8, 38), 20: (False, 6, None),
    21: (False, 6, None), 22: (False, 10, 37), 23: (True, 0, None), 24: (False, 4, 38), 25: (True, 4, None),
    26: (False, 6, 38), 27: (False, 0, None), 28: (False, 0, None), 29: (False, 0, None), 30: (False, 0, None),
    31: (False, 0, None), 32: (False, 0, None), 33: (False, 0, None), 34: (True, 4, None), 35: (False, 4, 38),
    36: (False, 4, 35), 37: (False, 4, 35), 38: (False, 0, None),
}
# explosion_next_frame_earth_land_graphics: these die 2..9 frames after a 4-neighbour explodes
EL_CHAIN = (20, 21, 27, 28, 29, 30, 31, 32, 33)
# explode_static_graphic: explosion_velocity base per style (+ (arm_random()&3)), mushroom cloud per style
STYLE_EV = (9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 29, 21, 21, 21, 21)
STYLE_CLOUD = {1: SMALL_MUSHROOM_CLOUD, 3: SMALL_MUSHROOM_CLOUD, 5: MEDIUM_MUSHROOM_CLOUD, 7: MEDIUM_MUSHROOM_CLOUD,
               9: BIG_MUSHROOM_CLOUD, 11: BIG_MUSHROOM_CLOUD}
SECTION_TYPES = (12, 13, 14, 16, 18)   # EL types whose recipe adds explosion sections

# Graphics_Set.c explosion_check_earth_sea_graphics (ES_*: the set of every EARTH1, EARTH2, EARTH3 and SEA mission).
# No case calls a hidden-bonus macro (check_bonus_earth_sea_graphics is never reached in the shipped code).
ES_RECIPES = {
    1: (False, 3, 29), 2: (False, 0, 29), 3: (False, 3, None), 4: (False, 0, 29), 5: (False, 0, 29),
    6: (False, 3, None), 7: (False, 11, 26), 8: (False, 11, None), 9: (False, 13, 29), 10: (False, 0, 27),
    11: (False, 0, 26), 12: (False, 13, 29), 13: (False, 0, 26), 14: (False, 0, None), 15: (False, 13, 26),
    16: (False, 0, 29), 17: (False, 0, None), 18: (False, 0, 26), 19: (False, 0, 29), 20: (False, 0, 29),
    21: (False, 0, 29), 22: (False, 0, None), 23: (False, 0, None), 24: (False, 0, None), 25: (False, 0, None),
    26: (False, 4, 29), 27: (False, 4, 26), 28: (False, 4, 26), 29: (False, 0, None),
}
# explosion_next_frame_earth_sea_graphics: space walls and links
ES_CHAIN = (20, 21, 22, 23)


def _by_type(d):
    """{(style, STATIC_REPLACE_WITH): types} -> {type: (hidden bonus, style, replace)}; style None = STATIC_EXPLODE_NOT"""
    return {t: (False,) + k for k, types in d.items() for t in types}


# the sets of the later planets (no case of them has the hidden bonus)
CM_RECIPES = _by_type({   # explosion_check_chemical_graphics
    (0, 39): (1, 3, 4, 6, 10, 12, 16, 18, 21, 27, 28), (3, 39): (2, 5, 9, 11), (11, 36): (7, 8),
    (11, None): (13,), (0, 37): (14, 17), (13, 39): (15, 20), (0, 36): (19, 23), (13, 36): (22,),
    (0, None): (24, 25, 26, 29, 30, 31, 32, 33, 34, 35, 39), (4, 39): (36,), (4, 36): (37, 38)})
CM_CHAIN = (25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35)
TH_RECIPES = _by_type({   # explosion_check_thorg_graphics
    (0, 32): (1, 3, 4, 5, 10, 12, 14, 17, 18, 21, 22, 25, 27, 28), (3, 32): (2, 6), (11, 30): (7,),
    (11, 29): (8,), (0, 29): (9, 11, 15), (15, 31): (13,), (13, 29): (16, 26), (0, None): (19, 20, 23, 24, 32),
    (4, 32): (29,), (4, 29): (30, 31)})
TH_CHAIN = (21, 22, 23, 24, 27, 28)
DS_RECIPES = _by_type({   # explosion_check_death_star_graphics
    (3, 35): (1, 5, 20), (0, 35): (2, 3, 4, 6, 22, 25, 26), (11, 32): (7,), (0, None): (8, 21, 24, 35),
    (None, None): (9, 10, 11, 12, 13, 14, 15, 16, 27, 28, 29, 30), (11, 34): (17,), (14, 35): (18,),
    (13, 32): (19,), (12, 35): (23,), (0, 32): (31,), (4, 35): (32,), (4, 32): (33, 34)})
DS_CHAIN = (25, 26)

SP_RECIPES = _by_type({(0, None): range(1, SP_MAX + 1)})    # explosion_check_space_graphics: every type the same, no neighbour looked at

# per graphics set (which_graphics_set): the explosion_check case table and the chain types
RECIPES = {EARTH_LAND: EL_RECIPES, EARTH_SEA: ES_RECIPES, CHEMICAL: CM_RECIPES, THORG: TH_RECIPES, SPACE_GFX: SP_RECIPES, DEATH_STAR: DS_RECIPES}
CHAINS = {EARTH_LAND: EL_CHAIN, EARTH_SEA: ES_CHAIN, CHEMICAL: CM_CHAIN, THORG: TH_CHAIN, SPACE_GFX: (), DEATH_STAR: DS_CHAIN}
# the scenario 'rubble' destroys the first building of these types found (each leaves rubble)
RUBBLE_TYPES = {EARTH_LAND: (10, 7, 22, 13, 15, 17), EARTH_SEA: (10, 7, 11, 13, 18, 15)}


def section_types(which_set):
    """types of the set whose explosion style adds sections (MEGATOWER_2_GROUPS 12, TOWER_1_GROUP 13,
    STAR_TOWER_4_GROUPS 14, PALACE_REL_3_GROUPS 15)"""
    return tuple(t for t, r in sorted(RECIPES[which_set].items()) if r[1] in (12, 13, 14, 15))


# map folder -> SF_Resources/Graphics file, only for maps without a mission (the invented SYNTH map). A real map
# loads the file its mission names: mission_data.planettype (SF_Access.c:63-76, T-026), see graphics_for.
MAP_GRAPHICS = {'SYNTH': 'EARTH'}

PTR_BASE = 0x00400000   # invented: a section's (long) ship pointer, used as bit owner; >= 0 and never a grid ref

# ------------------------------------------------------------------------------------------------------------------
# data files

_COS = None


def cos_table():
    global _COS
    if _COS is None:
        raw = open(os.path.join(RES, 'Data', 'Cosine'), 'rb').read()
        assert len(raw) == 8192
        _COS = struct.unpack('>2048i', raw)
    return _COS


def COS(i):
    if not 0 <= i < 2048:
        raise IndexError('cosine_table[%d] out of the table' % i)
    return cos_table()[i]


def SIN(i):           # sine_table = &cosine_table[768]
    return COS(i + 768)


class Box:
    __slots__ = ('type', 'colour', 'group', 'x', 'y', 'z', 'x2', 'y2', 'z2')


class Static:
    """graphics_details record (Graphic_Struct.h) + its lists, decoded from the big-endian file."""
    __slots__ = ('idx', 'raw', 'score', 'hits', 'x_size', 'y_size', 'z_size', 'boxes', 'box_counter', 'nodes',
                 'node_counter', 'sections')


class Gfx:
    def __init__(self, name):
        d = open(os.path.join(RES, 'Graphics', name), 'rb').read()
        L = lambda o: struct.unpack_from('>i', d, o)[0]   # noqa: E731
        self.name = name
        self.header = [L(0), L(4), L(8), L(12)]
        self.which_set = self.header[3]                    # Setup_Tables.c: which_graphics_set = graphics_data[3]
        self.statics = []
        self.ship_scores = []
        base = self.header[0] >> 2 << 2                     # static_graphics_adr = graphics_data + (word0 >> 2)
        for i in range(64):
            off = base + i * 64
            raw = [L(off + 4 * k) for k in range(16)]
            st = Static()
            st.idx, st.raw = i, raw
            st.score, st.hits = raw[1], raw[5]
            st.x_size, st.y_size, st.z_size = raw[6], raw[7], raw[8]
            st.boxes, st.box_counter, st.nodes, st.node_counter, st.sections = None, None, None, None, None
            if raw[4]:
                a = base + raw[4]
                st.box_counter = L(a)
                st.boxes = []
                for k in range(max(st.box_counter, 0) + 1):
                    b = a + 12 + 28 * k
                    bx = Box()
                    bx.type, bx.colour, bx.group = d[b], d[b + 1], d[b + 2]
                    bx.x, bx.y, bx.z, bx.x2, bx.y2, bx.z2 = (L(b + 4 + 4 * j) for j in range(6))
                    st.boxes.append(bx)
            if raw[3]:
                a = base + raw[3]
                st.node_counter = L(a)
                st.nodes = [tuple(L(a + 12 + 36 * k + 4 * j) for j in range(9)) for k in range(st.node_counter + 1)]
            if raw[15]:
                g = base + raw[15]
                st.sections = []
                for gi in range(7):
                    go = L(g + 4 * gi)
                    if not go:
                        st.sections.append(None)
                        continue
                    s = base + go
                    c = L(s)
                    st.sections.append([tuple(L(s + 4 + 40 * k + 4 * j) for j in range(10)) for k in range(c + 1)])
            self.statics.append(st)
        sb = self.header[1]
        for i in range(128):
            self.ship_scores.append(L(sb + i * 64 + 4))


_GFX = {}


def gfx(name):
    if name not in _GFX:
        _GFX[name] = Gfx(name)
    return _GFX[name]


MISSION_SETS = 'TEMHD'
_PLANETTYPE = {}


def mission_planettype(mapname):
    """planettype (@808, 16 chars) of the first mission (sets T, E, M, H, D, file order) whose location_variation
    folder is the map; None when no mission flies it"""
    key = mapname.upper()
    if key not in _PLANETTYPE:
        _PLANETTYPE[key] = None
        root = os.path.join(RES, 'Missions')
        for s_ in MISSION_SETS:
            d = os.path.join(root, s_)
            if not os.path.isdir(d) or _PLANETTYPE[key]:
                continue
            for f in sorted((f for f in os.listdir(d) if f.startswith('MISS_')), key=lambda f: int(f[5:])):
                b = open(os.path.join(d, f), 'rb').read()
                t = b[-72:]
                loc = t[32:52].split(b'\0')[0].decode('latin1')
                var = t[52:72].split(b'\0')[0].decode('latin1')
                if (loc + '_' + var).upper() == key:
                    _PLANETTYPE[key] = b[808:824].split(b'\0')[0].decode('latin1')
                    break
    return _PLANETTYPE[key]


def graphics_for(mapname):
    """the Graphics file a map is flown with: its mission's planettype (SF_Access.c load_missionfiles loads
    Graphics/<planettype>), e.g. every EARTH1 map -> EARTH2 (the sea set); invented maps: MAP_GRAPHICS"""
    pt = mission_planettype(mapname)
    if pt:
        return pt.upper()
    return MAP_GRAPHICS[mapname.split('_', 1)[0]]


# ------------------------------------------------------------------------------------------------------------------
# Maths_Stuff.s rotate_node_from_c


def _rot_pair(a, b, r):
    """rotate_coords_x/y/z core: (a*cos - b*sin, a*sin + b*cos), each product 32-bit then asr #12."""
    c, s = COS(r), SIN(r)
    na = s32(asr(a * c, 12) - asr(b * s, 12))
    nb = s32(asr(a * s, 12) + asr(b * c, 12))
    return na, nb


def rotate_node_from_c(x, y, z, x_rot, y_rot, z_rot):
    x, y, z = asr(x, 12), asr(y, 12), asr(z, 12)
    r = s32(1024 - asr(z_rot, 10))              # flip the z rot
    x, z = _rot_pair(x, z, r)                   # rotate_coords_z
    r = asr(y_rot, 10)
    y, z = _rot_pair(y, z, r)                   # rotate_coords_y
    r = asr(x_rot, 10)
    x, y = _rot_pair(x, y, r)                   # rotate_coords_x
    x, y, z = s32(x << 12), s32(y << 12), s32(z << 12)
    return x, s32(-y), z                        # flip the y


# ------------------------------------------------------------------------------------------------------------------
# SF_ARMLink.s, literally


class Node:
    __slots__ = ('id', 'prev', 'next', 'status', 'd')

    def __init__(self, i):
        self.id, self.prev, self.next, self.status, self.d = i, None, None, 0, None


class ArmList:
    """armlink_initialise(n): n items chained in memory order, the last one is the end marker (status 2)."""

    def __init__(self, n, factory):
        self.nodes = [Node(i) for i in range(n)]
        for i, nd in enumerate(self.nodes):
            nd.prev = self.nodes[i - 1] if i else None
            nd.next = self.nodes[i + 1] if i + 1 < n else None
            nd.d = factory()
        self.nodes[-1].status = 2
        self.start = self.nodes[0]
        self.next_free = self.nodes[0]

    def active(self):
        out, n = [], self.start
        while n.status == 1:
            out.append(n)
            n = n.next
        return out

    def addtolist(self):
        r1 = self.next_free
        if r1.status == 2:
            return None
        r1.status = 1
        self.next_free = r1.next
        return r1

    def sorttolist(self, key, val):
        r3 = self.next_free
        if r3.status == 2:
            return None
        r3.status = 1
        r5, r6 = r3.prev, r3.next
        self.next_free = r6
        r0 = r5
        r4 = val(r0) if r0 is not None else MIN32
        if r4 <= key:                       # cmp r4,r1 ; movle
            return r3
        while True:                         # armlink_findnextlowest
            r0 = r0.prev
            r4 = val(r0) if r0 is not None else MIN32
            if not r4 > key:
                break
        if r0 is not None:
            r3.prev = r0
            r1 = r0.next
            r0.next = r3
            r3.next = r1
            r1.prev = r3
            r5.next = r6
            r6.prev = r5
            return r3
        # armlink_sortitemprelist
        r2, r4n = r3.prev, r3.next
        r4n.prev = r2
        r2.next = r4n
        r3.prev = None
        r1 = self.start
        self.start = r3
        r1.prev = r3
        r3.next = r1
        return r3

    def deleteitem(self, r0):
        r3 = self.start
        r2, r4 = r0.prev, r0.next
        if r0 is not r3:
            r2.next = r4
            r4.prev = r2
        else:
            r0.prev = r2
            if r4.status == 1:
                r4.prev = r2
                self.start = r4
        r3 = self.next_free
        self.next_free = r0
        r2 = r3.prev
        r2.next = r0
        r0.prev, r0.next = r2, r3
        r3.prev = r0
        r0.status = 0
        self.start.prev = None

    def resortlist(self, val):
        r0 = self.start
        r3 = MIN32
        while True:
            if r0.status != 1:
                return
            r2 = val(r0)
            ge = r2 >= r3
            if r2 > r3:
                r3 = r2
            if ge:
                r0 = r0.next
                continue
            r5 = r0.prev
            r4 = r5.prev
            r8 = val(r4) if r4 is not None else MIN32
            if not r2 < r8:
                r8n = r0.next                  # swap with the direct previous
                r0.prev, r0.next = r4, r5
                r5.prev, r5.next = r0, r8n
                if r4 is not None:
                    r4.next = r0
                else:
                    self.start = r0
                r8n.prev = r5
                r3 = r2
                continue
            while True:                        # armlink_searchback
                r5 = r4
                r4 = r5.prev
                r8 = val(r4) if r4 is not None else MIN32
                if not r2 < r8:
                    break
            r6, r8n = r0.prev, r0.next
            r0.prev, r0.next = r4, r5
            r5.prev = r0
            r6.next = r8n
            if r4 is not None:
                r4.next = r0
            else:
                self.start = r0
            r8n.prev = r6
            r3 = r2


class Bit:
    __slots__ = ('x_pos', 'y_pos', 'z_pos', 'x_rot', 'y_rot', 'z_rot', 'type', 'colour1', 'who_owns_me',
                 'x_vel', 'y_vel', 'z_vel', 'x_r_vel', 'y_r_vel', 'z_r_vel', 'style', 'counter')

    def __init__(self):
        for k in self.__slots__:
            setattr(self, k, 0)


class Smoke:
    __slots__ = ('type', 'counter')       # positions / velocities / colour are cosmetic here

    def __init__(self):
        self.type, self.counter = 0, 0


class Expl:
    __slots__ = ('grid_ref', 'counter')

    def __init__(self):
        self.grid_ref, self.counter = 0, 0


class Ship:
    """the ship_stack fields a static explosion section uses (memset to 0 by add_explosion_section)"""
    __slots__ = ('x_pos', 'y_pos', 'z_pos', 'x_rot', 'y_rot', 'z_rot', 'type', 'collision_size', 'who_owns_me',
                 'group_mask', 'x_control', 'y_control', 'x_vel', 'y_vel', 'z_vel', 'can_see', 'shields',
                 'goto_x', 'goto_y', 'goto_z', 'misc_counter', 'aim_goto_x', 'aim_goto_y', 'aim_goto_z')

    def __init__(self):
        self.clear()

    def clear(self):
        for k in self.__slots__:
            setattr(self, k, 0)


def ship_x(node):            # sort word of the ships list = x_pos (offset 0, signed compares)
    return node.d.x_pos


def owner_key(o):
    """bit owner as compared across implementations: a grid ref (0..16383) or 'a ship pointer' (-1 -> 0xffffffff)"""
    return o if 0 <= o < 16384 else M32


# ------------------------------------------------------------------------------------------------------------------
# the simulation


class DentTerrain(dent_sim.Terrain):
    """dent_sim.Terrain on the simulation's live maps; its static_explode is the real one."""

    def __init__(self, sim):
        super().__init__(bytes(65536), bytes(16384), sim.rng)
        self.sim = sim
        self.h = sim.h
        self.p = sim.poly

    def static_explode(self, index, damage):
        self.objects.append(index)
        self.sim.static_explode(index, damage)

    def armburn_addexplosion(self, x, y, size):
        pass


SYNTH_SEED = 0x5717E001
SYNTH_DOC = (
    'invented test map (tools/destr_sim.py synth_map, xorshift32 seed 0x5717E001), stored raw in the fixture: '
    'smooth hills 20..75 with a lake (< 17) at height cells x 176..239, y 16..79; a block of 75 section towers '
    '(12,13,14,16,18 cycling) on object cells x 20..48 step 2 / y 20..48 step 2 sitting on flat ground (h 30); a pipe/link '
    'network: LINK1 rows across the x seam (y 100, x 118..127 and 0..9), LINK2/PIPE2 columns, PIPE1 rows, end pieces; '
    'touching big objects (dome, pyramid, hangars, offices, factory) at y 70 so collision pointers overwrite neighbours; '
    'the zoo: every EL type 1..38 on object cells x = 14 + 3 * type, y 112 (flat 24, the sub at 12 = sea); a tall '
    'TOWER1 at object cell 0,0 (grid ref 0) between links; subs and guns in/around the lake; random small objects.')


def synth_map(seed=SYNTH_SEED):
    r = XorShift32(seed)
    H = bytearray(65536)
    G = 17
    coarse = [[20 + r.below(56) for _ in range(G)] for _ in range(G)]
    for y in range(256):
        gy, fy = divmod(y * 16, 256)
        for x in range(256):
            gx, fx = divmod(x * 16, 256)
            a, b = coarse[gy][gx], coarse[gy][(gx + 1) % 16]
            c, d = coarse[(gy + 1) % 16][gx], coarse[(gy + 1) % 16][(gx + 1) % 16]
            top = a * (256 - fx) + b * fx
            bot = c * (256 - fx) + d * fx
            H[(y << 8) | x] = (top * (256 - fy) + bot * fy) >> 16
    for y in range(16, 80):
        for x in range(176, 240):
            H[(y << 8) | x] = 9 + r.below(8)
    P = bytearray(16384)

    def put(ox, oy, t, flat=None):
        ox &= 127
        oy &= 127
        P[(oy << 7) | ox] = t
        if flat is not None:
            for dy in (0, 1):
                for dx in (0, 1):
                    H[(((oy << 1) + dy) & 255) << 8 | (((ox << 1) + dx) & 255)] = flat
    for y in range(36, 102):                      # flat ground under the tower block
        for x in range(36, 102):
            H[(y << 8) | x] = 30
    k = 0
    for oy in range(20, 50, 2):
        for ox in range(20, 50, 2):
            if k < 75:
                put(ox, oy, SECTION_TYPES[k % 5])
                k += 1
    for x in list(range(118, 128)) + list(range(0, 10)):      # LINK1 row across the x seam
        put(x, 100, 20, 40)
    put(117, 100, 28, 40)
    put(10, 100, 29, 40)
    for y in range(80, 100):                                  # LINK2 / PIPE2 columns joining the row
        put(122, y, 21 if y % 3 else 33, 40)
        put(4, y, 33, 40)
    put(4, 79, 31, 40)
    for x in range(60, 90):                                   # PIPE1 rows with X pipes
        put(x, 90, 27 if x % 7 == 0 else 30)
        put(x, 92, 30)
    for x in range(60, 90, 6):
        put(x, 91, 33)
    row = (22, 11, 10, 8, 7, 15, 9, 24, 26, 6, 5, 4, 17, 19)  # touching big objects, pointers overwrite neighbours
    x = 30
    for t in row:
        put(x, 70, t)
        put(x, 72, (1, 2, 23, 25)[x % 4])
        x += 2
    for t in range(1, 39):                                    # the zoo: every EL type, 3 object cells apart
        put(14 + 3 * t, 112, t, 24 if t != 3 else 12)
    put(0, 0, 18)                                             # a tall tower at grid ref 0
    put(1, 0, 20)
    put(127, 0, 20)
    put(0, 1, 21)
    put(0, 127, 25)
    for oy in range(10, 38, 5):                               # the lake (height cells 176..239 x 16..79)
        for ox in range(90, 118, 6):
            put(ox, oy, 3 if (ox + oy) % 2 else 1)
    for _ in range(260):                                      # scattered small objects
        ox, oy = r.below(128), r.below(128)
        if P[(oy << 7) | ox] == 0 and not (15 <= ox <= 52 and 15 <= oy <= 52):
            P[(oy << 7) | ox] = (23, 25, 1, 2, 4, 5, 24, 38)[r.below(8)]
    return bytes(H), bytes(P)


def map_data(name):
    if name == 'SYNTH':
        return synth_map()
    return load_map(name)


class Sim:
    def __init__(self, mapname, H=None, P=None, gfx_name=None):
        if H is None:
            H, P = map_data(mapname)
        self.name = mapname
        self.h = bytearray(H)
        self.poly = bytearray(P)
        self.coll = bytearray(16384)
        self.rng = ArmRandom()
        self.g = gfx(gfx_name or graphics_for(mapname))
        self.which_set = self.g.which_set
        self.space_mission = 1 if self.which_set == SPACE_GFX else 0       # planet_info.space_mission: the planet Space
        self.hangar_capacity = 4        # mission.hangar_capacity (file default)
        self.terrain = DentTerrain(self)
        self.bits = ArmList(MAX_BITS, Bit)
        self.expl = ArmList(MAX_EXPLOSIONS, Expl)
        self.ships = ArmList(MAX_SHIPS - 1, Ship)   # one of the 64 is the player's ship (not simulated here)
        self.smokes = ArmList(MAX_SMOKES, Smoke)
        self.scores = [st.score for st in self.g.statics]
        self.ship_scores = list(self.g.ship_scores)
        self.score = 0                  # message_addscore of exploded statics
        self.destroyed = 0              # explode_static_graphic calls
        self.bonus_calls = 0            # add_bonus calls (no-op here)
        self.bonus_object = [0, 0, 0, 0]   # bonus_crystal_object.object_1..4
        self.log = None                 # optional list for --trace: (kind, ...) events
        self.setup_stats = {}

    def rand(self):
        return self.rng.next()

    # -------------------------------------------------------------------- Setup_Tables.c setup_tables
    def setup(self, relocate=True):
        """relocate=False: a later mission on the same planet (SF_Access.c keeps graphics_data loaded while
        mission.planettype is unchanged, so graphics_data[3] == 193543 and the relocation + score fix are skipped)"""
        d0 = self.rng.draws
        # Fix score (relocation loops, first load of the graphics file): statics 0..63 then ships 0..127
        for i in range(64 if relocate else 0):
            if self.scores[i] <= 0:
                self.scores[i] = s32(25 * (self.rand() & 255))
        for i in range(128 if relocate else 0):
            if self.ship_scores[i] <= 0:
                self.ship_scores[i] = s32(25 * (self.rand() & 255))
        d_scores = self.rng.draws - d0
        poly, coll, H = self.poly, self.coll, self.h
        for i in range(16384):
            coll[i] = 0
        # Setup map collision data pointers: loop = x (outer), loop2 = y (inner), live poly_map
        for x in range(128):
            for y in range(128):
                t = poly[(y << 7) | x]
                if t != 0 and t < 64:
                    st = self.g.statics[t]
                    coll[(y << 7) | x] = st.hits & 255
                    xs = asr(st.x_size + (1 << 23), 25)
                    ys = asr(st.y_size + (1 << 23), 25)
                    if xs > 0:
                        for c in range(1, xs + 1):
                            poly[(y << 7) | ((x - c) & 127)] = COLL_RIGHT
                            poly[(y << 7) | ((x + c) & 127)] = COLL_LEFT
                    if ys > 0:
                        for c in range(1, ys + 1):
                            yd, yu = (y + c) & 127, (y - c) & 127
                            poly[(yd << 7) | x] = COLL_DOWN
                            poly[(yu << 7) | x] = COLL_UP
                            for k in range(1, 5):
                                if xs > k - 1:
                                    poly[(yd << 7) | ((x - k) & 127)] = COLL_DOWN_RIGHT
                                    poly[(yu << 7) | ((x - k) & 127)] = COLL_UP_RIGHT
                                    poly[(yd << 7) | ((x + k) & 127)] = COLL_DOWN_LEFT
                                    poly[(yu << 7) | ((x + k) & 127)] = COLL_UP_LEFT
        # clouds, hangars, tall trees (x outer, y inner); C short-circuit: a draw only when the first test passes
        clouds = trees = rocks = 0
        d1 = self.rng.draws
        for x in range(128):
            for y in range(128):
                i = (y << 7) | x
                if poly[i] == 7 or poly[i] == 8:
                    coll[(y << 7) | ((x + 1) & 127)] = self.hangar_capacity & 255
                if self.which_set != DEATH_STAR and self.which_set != SPACE_GFX:
                    if poly[i] == 0 and (self.rand() & 2047) == 0:
                        poly[i] = OBJECT_CLOUD
                        clouds += 1
                    if H[((y << 1) << 8) | (x << 1)] < 17 and (self.rand() & 127) == 0:
                        poly[i] = OBJECT_CLOUD
                        clouds += 1
                if self.which_set == EARTH_LAND and poly[i] == EL_BIG_TREE and (self.rand() & 1) == 0:
                    poly[i] = EL_TALL_TREE
                    trees += 1
                if self.space_mission == 1:             # after the hit counters: a rock's own stays 0, whatever its record says
                    if poly[i] == 0:
                        if (self.rand() & 7) == 1:
                            height = self.rand() & 7
                            poly[i] = (SP_AST_1_H0 if (self.rand() & 3) == 1 else SP_AST_2_H0) + height
                            H[((y << 1) << 8) | (x << 1)] = 17 + (height << 3)
                            rocks += 1
                    elif poly[i] in SPACE_GUN_HEIGHT:
                        H[((y << 1) << 8) | (x << 1)] = SPACE_GUN_HEIGHT[poly[i]]
        d_map = self.rng.draws - d1
        # star_coords: 128 x (2 + 2) draws on planets, 128 x (2 + 3 + 2) in space; planets: 4 draws
        d2 = self.rng.draws
        for loop in range(128):
            self.rand()
            self.rand()
            if self.space_mission == 1:
                self.rand(); self.rand(); self.rand()
            self.rand()
            self.rand()
        for _ in range(4):
            self.rand()
        self.setup_stats = {'score_draws': d_scores, 'map_draws': d_map, 'star_draws': self.rng.draws - d2,
                            'clouds': clouds, 'tall_trees': trees, 'rocks': rocks, 'draws': self.rng.draws - d0}

    # -------------------------------------------------------------------- Collision.s
    def find_height(self, x, y):
        x &= M32
        y &= M32
        H = self.h
        cx, cy = x >> 24, y >> 24
        a = H[(cy << 8) | cx] - 17
        a = 0 if a < 0 else a
        cx1 = (cx + 1) & 255
        b = H[(cy << 8) | cx1] - 17
        b = 0 if b < 0 else b
        cy1 = (cy + 1) & 255
        c = H[(cy1 << 8) | cx1] - 17
        c = 0 if c < 0 else c
        d = H[(cy1 << 8) | cx] - 17
        d = 0 if d < 0 else d
        u = ((x << 8) & M32) >> 22
        v = ((y << 8) & M32) >> 22
        r0 = (d - a) * v
        r1 = (c - b) * v
        r14 = r0 * (1024 - u) + r1 * u
        r0 = (b - a) * u
        r1 = (c - d) * u
        r14 = r14 + r0 * (1024 - v) + r1 * v
        r14 = (r14 << 1) & M32
        r7 = (r14 + (a << 21)) & M32
        return 0 if r7 & 0x80000000 else r7

    find_ground_height = find_height

    def check_collision_boxes(self, t, rx, ry, rz):
        st = self.g.statics[t]
        if st.boxes is None or st.box_counter < 0:
            # a crystal fountain (61): its record's collision_adr is 0, so the boxes are read at the start of memory, the exception
            # vectors. Those are instructions (0xE.......), read as int32 at least 16 cells below 0: nothing is within such a box
            self.no_boxes = getattr(self, 'no_boxes', 0) + 1
            return 0
        for bx in st.boxes:
            # cmp r0,r6 ; cmpgt r1,r7 ; cmpgt r2,r8 ; blt failed   (an equal coordinate skips the later tests)
            if rx > bx.x:
                fail = (rz < bx.z) if ry > bx.y else (ry < bx.y)
            else:
                fail = rx < bx.x
            if fail:
                continue
            # cmp r0,r9 ; cmplt r1,r10 ; cmplt r2,r11 ; blt hit
            if rx < bx.x2 and ry < bx.y2 and rz < bx.z2:
                return bx.type + 1
        return 0

    def check_collision(self, x, y, z):
        zs = s32(z)
        if zs > (1 << 29):
            return 0
        x &= M32
        y &= M32
        r3 = ((x + (1 << 24)) & M32) >> 25
        r4 = ((y + (1 << 24)) & M32) >> 25
        r5 = r3 + (r4 << 7)
        r7 = self.poly[r5]
        if r7 != 0:
            steps = 0
            while r7 >= 248:
                dx, dy = POINTER_STEP[r7]
                r3 = (r3 + dx) & 127
                r4 = (r4 + dy) & 127
                r5 = r3 + (r4 << 7)
                r7 = self.poly[r5]
                steps += 1
                if steps > 16384:
                    raise RuntimeError('collision pointer loop at %d,%d (the 3DO would hang)' % (r3, r4))
            if r7 < 64 and r7 != 0:
                hz = self.h[(r4 << 9) + (r3 << 1)] - 17
                oz = 0 if hz < 0 else (hz << 21)
                rx = s32(x - ((r3 << 25) & M32))
                ry = s32(y - ((r4 << 25) & M32))
                rz = s32(zs - oz)
                if self.check_collision_boxes(r7, rx, ry, rz) != 0:
                    return r5            # poly_map grid ref (0 for the object at 0,0: reads as "no collision")
        h = self.find_height(x, y)
        r0 = s32(~h) if s32(h) > zs else 0
        if self.space_mission == 1:
            r0 = 0
        return r0

    # -------------------------------------------------------------------- Smoke_Control.c
    def add_smoke(self, t):
        """add_smoke: the type's draws (counter first, then colour) BEFORE a slot is taken; a full list (127)
        reuses the first live smoke with the lowest counter (strictly smaller than the running minimum)."""
        cd = SMOKE_COUNTER[t]
        n = SMOKE_DRAWS[t]
        if isinstance(cd, tuple):
            counter = cd[0] + (self.rand() & cd[1])
            n -= 1
        else:
            counter = cd
        for _ in range(n):
            self.rand()
        node = self.smokes.addtolist()
        if node is None:
            best = 1 << 20
            m = self.smokes.start
            while m.status == 1:
                if m.d.counter < best:
                    best = m.d.counter
                    node = m
                m = m.next
        if node is not None:
            node.d.type = t
            node.d.counter = counter
            # find_ground_height lift: no draw

    def update_mushroom(self, sm):
        # the for-loop bounds and the type test re-read the cloud's slot every time round: if a full list hands
        # the cloud's own slot to one of these MUSHROOM_SMOKEs, the rest of the cloud is cut short
        loop2 = (7 - sm.counter) << 1
        while loop2 <= ((7 - sm.counter) << 1) + 1:
            counter = 2 if loop2 < 8 else 8
            if sm.type == SMALL_MUSHROOM_CLOUD:
                counter >>= 1
            for _ in range(counter + 1):
                self.add_smoke(MUSHROOM_SMOKE)
            loop2 += 1

    def smoke_update(self):
        n = self.smokes.start
        while n.status == 1:
            sm = n.d
            sm.counter = s32(sm.counter - 1)            # mc_smoke_mover
            if sm.type == BIG_MUSHROOM_CLOUD or sm.type == SMALL_MUSHROOM_CLOUD:
                self.update_mushroom(sm)
            tmp = n.next
            if sm.counter <= 0:
                self.smokes.deleteitem(n)
            n = tmp

    def mushrooms(self):
        return [[n.d.type, n.d.counter] for n in self.smokes.active()
                if n.d.type in (BIG_MUSHROOM_CLOUD, SMALL_MUSHROOM_CLOUD)]

    # -------------------------------------------------------------------- Bit_Control.c
    def add_bit(self, x_pos, y_pos, z_pos, x_vel, y_vel, z_vel, colour1, colour2, type_, ev, owner, style):
        node = self.bits.addtolist()
        if node is None:
            new_val = 1 << 20
            n = self.bits.start
            while n.status == 1:
                v = s32(n.d.counter + (n.d.type << 1))
                if v < new_val:
                    new_val = v
                    node = n
                n = n.next
            if node is None:
                raise RuntimeError('add_bit: no bit to reuse (NULL pointer write on the 3DO)')
        b = node.d
        velocity = s32((ev >> 1) + ((ev * (self.rand() & 15)) >> 4))
        x_rot = self.rand() & 1023
        y_rot = self.rand() & 1023
        x_dir = asr(s32(COS(x_rot) * COS(y_rot)) * velocity, 5)
        y_dir = asr(s32(SIN(x_rot) * COS(y_rot)) * velocity, 5)
        z_dir = s32((SIN(y_rot) * velocity) << 7)
        self.rand()                                     # pointer = arm_random()&(MAX_BITS-1), unused
        b.x_pos = s32(x_pos + asr(x_dir, 1))
        b.y_pos = s32(y_pos + asr(y_dir, 1))
        b.z_pos = s32(z_pos + asr(z_dir, 1))
        cc = self.check_collision(b.x_pos, b.y_pos, b.z_pos)
        if cc < 0:
            b.z_pos = s32(-cc)
            if z_dir < 0:
                z_dir = -z_dir
        b.x_vel = s32(x_vel + x_dir)
        b.y_vel = s32(y_vel + y_dir)
        b.z_vel = s32(z_vel + z_dir)
        b.x_rot = self.rand() & ROT_LIMIT
        b.y_rot = self.rand() & ROT_LIMIT
        b.z_rot = self.rand() & ROT_LIMIT
        b.x_r_vel = (self.rand() & 131071) - 65536
        b.y_r_vel = (self.rand() & 131071) - 65536
        b.z_r_vel = (self.rand() & 131071) - 65536
        b.type = type_
        b.colour1 = colour1
        b.who_owns_me = owner
        if style == STYLE_NORMAL:
            b.counter = 31 + (self.rand() & 31)
        elif style == STYLE_MEGA_BOMB:
            b.counter = 64 + (self.rand() & 63)
        elif style == STYLE_COMET:
            b.counter = 128 + (self.rand() & 63)
        elif style == STYLE_LOADS_OF_BITS:
            b.counter = 40 + (self.rand() & 31)

    def bit_update(self):
        n = self.bits.start
        while n.status == 1:
            b = n.d
            b.x_pos = s32(b.x_pos + b.x_vel)
            b.y_pos = s32(b.y_pos + b.y_vel)
            b.z_pos = s32(b.z_pos + b.z_vel)
            b.x_rot = (b.x_rot + b.x_r_vel) & ROT_LIMIT
            b.y_rot = (b.y_rot + b.y_r_vel) & ROT_LIMIT
            b.z_rot = (b.z_rot + b.z_r_vel) & ROT_LIMIT
            b.x_vel = s32(b.x_vel - asr(b.x_vel, 6))
            b.y_vel = s32(b.y_vel - asr(b.y_vel, 6))
            b.z_vel = s32(b.z_vel - asr(b.z_vel, 6))
            b.x_r_vel = s32(b.x_r_vel - asr(b.x_r_vel, 6))
            b.y_r_vel = s32(b.y_r_vel - asr(b.y_r_vel, 6))
            b.z_r_vel = s32(b.z_r_vel - asr(b.z_r_vel, 6))
            if self.which_set != SPACE_GFX:
                b.z_vel = s32(b.z_vel - ((1 << 19) + (asr(b.type, 2) << 18)))
            if (b.type & 3) == 1:
                self.add_smoke(EXPLOSION_SMOKE)
            cc = self.check_collision(b.x_pos, b.y_pos, b.z_pos)
            if cc != 0:
                if cc > 0:
                    if b.who_owns_me >= 0:
                        if b.who_owns_me != cc:
                            if self.log is not None:
                                self.log.append(('knock', cc, 32 + (b.type << 2)))
                            self.static_explode(cc, s32(32 + (b.type << 2)))
                    b.counter = 0
                else:
                    # armburn_addexplosion(...) - cosmetic, no draw
                    if self.log is not None:
                        self.log.append(('dig', b.x_pos & M32, b.y_pos & M32, 1 + asr(b.type, 1)))
                    self.terrain.dent_ground(b.x_pos & M32, b.y_pos & M32, s32(1 + asr(b.type, 1)))
                    self.add_smoke(EXPLOSION_SMOKE)
                    b.z_vel = s32(-b.z_vel)
                    b.counter = s32(b.counter - 16)
                    b.x_r_vel = (self.rand() & 131071) - 65536
                    b.y_r_vel = (self.rand() & 131071) - 65536
                    b.z_r_vel = (self.rand() & 131071) - 65536
                    cc = s32(-cc)
                    cc2 = self.find_ground_height(s32(b.x_pos + (1 << 24)), b.y_pos)
                    b.x_vel = s32(b.x_vel + s32(asr(cc - cc2, 14) * asr(b.z_vel, 14)))
                    cc2 = self.find_ground_height(b.x_pos, s32(b.y_pos + (1 << 24)))
                    b.y_vel = s32(b.y_vel + s32(asr(cc - cc2, 14) * asr(b.z_vel, 14)))
            b.counter = s32(b.counter - 3)
            tmp = n.next
            if b.counter < 0:
                self.bits.deleteitem(n)
            n = tmp

    # -------------------------------------------------------------------- Explosion.c
    def static_explode(self, grid_pos, damage):
        x_grid = grid_pos & 127
        y_grid = grid_pos >> 7
        i = (y_grid << 7) | x_grid
        hits = self.coll[i] - damage
        t = self.poly[i]
        if 1 <= t <= 63:
            if hits <= 0:
                self.explosion_check_this_graphic(x_grid, y_grid)
            else:
                self.coll[i] = hits & 255

    def explode_next_frame(self, grid_ref):
        p = self.poly[((grid_ref >> 7) << 7) | (grid_ref & 127)]
        if p == 0 or p >= 64:
            return
        n = self.expl.addtolist()
        if n is not None:
            n.d.grid_ref = grid_ref
            n.d.counter = 2 + (self.rand() & 7)

    def explosion_update(self):
        n = self.expl.start
        while n.status == 1:
            tmp = n.next
            n.d.counter -= 1
            if n.d.counter < 0:
                self.static_explode(n.d.grid_ref, 256)
                self.expl.deleteitem(n)
            n = tmp

    # Graphics_Set.c
    def explosion_check_this_graphic(self, x_grid, y_grid):
        if self.which_set not in RECIPES:
            raise NotImplementedError('graphics set %d' % self.which_set)
        self.explosion_check_set_graphics(x_grid, y_grid)

    def explosion_next_frame_set_graphics(self, x_grid, y_grid):
        """explosion_next_frame_earth_land_graphics / _earth_sea_graphics: the set's chain types"""
        if self.poly[(y_grid << 7) | x_grid] in CHAINS[self.which_set]:
            self.explode_next_frame(x_grid + (y_grid << 7))

    def explosion_check_set_graphics(self, x_grid, y_grid):
        """explosion_check_earth_land_graphics / _earth_sea_graphics: the four neighbours first, then the case"""
        self.explosion_next_frame_set_graphics(x_grid, (y_grid - 1) & 127)
        self.explosion_next_frame_set_graphics(x_grid, (y_grid + 1) & 127)
        self.explosion_next_frame_set_graphics((x_grid - 1) & 127, y_grid)
        self.explosion_next_frame_set_graphics((x_grid + 1) & 127, y_grid)
        i = (y_grid << 7) | x_grid
        r = RECIPES[self.which_set].get(self.poly[i])
        if r is None:
            return
        hidden, style, repl = r
        if hidden:
            self.check_bonus_earth_land_graphics(x_grid, y_grid)
        if style is None:                          # STATIC_EXPLODE_NOT: as good as new
            self.coll[i] = 255
            return
        self.explode_static_graphic(x_grid, y_grid, style)
        if repl is not None:                       # STATIC_REPLACE_WITH
            self.coll[i] = 50
            self.poly[i] = repl

    def check_bonus_earth_land_graphics(self, x_grid, y_grid):
        t = self.poly[(y_grid << 7) | x_grid]
        o = self.bonus_object
        if t == EL_GUN1 and o[0] == 0:
            o[0] = t
            return
        if t == EL_SAM_BASE3 and o[1] == 0 and o[0] == EL_GUN1:
            o[1] = t
            return
        if t == EL_B_OFFICE and o[2] == 0 and o[0] == EL_GUN1 and o[1] == EL_SAM_BASE3:
            o[2] = t
            return
        if t == EL_T_OFFICE and o[3] == 0 and o[0] == EL_GUN1 and o[1] == EL_SAM_BASE3 and o[2] == EL_B_OFFICE:
            raise NotImplementedError('hidden destroy-order jackpot (bonus_parachute x4 + crystal adder)')
        o[0] = o[1] = o[2] = o[3] = 0

    def explode_static_graphic(self, x_grid, y_grid, style):
        i = (y_grid << 7) | x_grid
        t = self.poly[i]
        x_pos = s32(x_grid << 25)
        y_pos = s32(y_grid << 25)
        z_pos = (self.h[((y_grid << 1) << 8) | (x_grid << 1)] - 17) << 21
        if z_pos < 0:
            z_pos = 0
        bit_mask = 255
        ev = STYLE_EV[style] + (self.rand() & 3)
        if style in STYLE_CLOUD:
            self.add_smoke(STYLE_CLOUD[style])
        if style == 12 or style == 14:          # MEGATOWER_2_GROUPS, STAR_TOWER_4_GROUPS
            bit_mask = GROUP_1
            self.add_explosion_section(x_pos, y_pos, z_pos, 0, 0, 1 << 22, t, bit_mask, 0)
        elif style == 13:                       # TOWER_1_GROUP
            bit_mask = GROUP_0
            self.add_explosion_section(x_pos, y_pos, z_pos, 0, 0, 1 << 22, t, bit_mask, 1)
        elif style == 15:                       # PALACE_REL_3_GROUPS
            self.add_explosion_section(x_pos, y_pos, z_pos, 0, 0, 1 << 22, t, GROUP_0 + GROUP_2 + GROUP_3, 1)
            self.add_explosion_section(x_pos, y_pos, z_pos, 0, 0, 1 << 22, t, GROUP_0 + GROUP_1 + GROUP_3, 2)
            self.add_explosion_section(x_pos, y_pos, z_pos, 0, 0, 1 << 22, t, GROUP_0 + GROUP_1 + GROUP_2, 0)
            bit_mask = GROUP_0
        if self.log is not None:
            self.log.append(('boom', i, t, style, ev))
        self.explode_static_from_collision_box(x_grid + (y_grid << 7), ev, x_grid + (y_grid << 7), STYLE_NORMAL,
                                               bit_mask)
        if self.poly[i] != OBJECT_BONUS_CRYSTAL_ADDER:
            self.poly[i] = OBJECT_NOTHING
            self.coll[i] = 0
        self.status_groundhit(x_grid << 1, y_grid << 1)
        self.add_score(self.scores[t])
        self.destroyed += 1

    def status_groundhit(self, x, y):
        """SF_Status.c: no mission ground list here (tools/space_sim.py has it)"""

    def add_score(self, n):
        """message_addscore (SF_Message.c): the score total (the combat oracle adds the extra-life check here)"""
        self.score = s32(self.score + n)

    @staticmethod
    def _box_steps(bx, small_line):
        x_size = s32(bx.x2 - bx.x)
        y_size = s32(bx.y2 - bx.y)
        z_size = s32(bx.z2 - bx.z)
        size = x_size if x_size > 0 else -x_size
        size = size + y_size if y_size > 0 else size - y_size
        size = size + z_size if z_size > 0 else size - z_size
        size = s32(size)
        bit_size, line_size = 12, (8 << 24) // 9
        if size < (8 << 24):
            bit_size, line_size = 8, (6 << 24) // 9
        if size < (4 << 24):
            bit_size, line_size = 4, (4 << 24) // 9
        if size < (2 << 24):
            bit_size, line_size = 0, small_line
        out = []
        for sz, lo in ((x_size, bx.x), (y_size, bx.y), (z_size, bx.z)):
            cnt = cdiv(sz, line_size)
            if cnt < 0:
                cnt = -cnt
            if cnt == 0:
                cnt = 1
            q = cdiv(sz, cnt)
            out.append((cnt, s32(lo + asr(q, 1)), q))
        return size, bit_size, out

    def explode_static_from_collision_box(self, grid_ref, ev, owner, style, bit_mask):
        x_rot = self.rand() & 1023
        y_rot = self.rand() & 1023
        xg, yg = grid_ref & 127, grid_ref >> 7
        z_pos = (self.h[((yg << 1) << 8) | (xg << 1)] - 17) << 21
        if z_pos < 0:
            z_pos = 0
        t = self.poly[(yg << 7) | xg]
        x_pos = s32(xg << 25)
        y_pos = s32(yg << 25)
        st = self.g.statics[t]
        if st.boxes is None:
            raise RuntimeError('explode_static_from_collision_box: type %d has no collision data' % t)
        for bx in st.boxes:
            if (bit_mask & ((1 << bx.group) if bx.group < 32 else 0)) == 0:
                continue
            size, bit_size, ((xc, xs, xv), (yc, ys, yv), (zc, zs, zv)) = self._box_steps(bx, (3 << 24) // 9)
            too_many = s32(zc * xc * yc + (st.box_counter << 2))
            if too_many > 48:
                too_many = 48
            if size == 0:
                smoke = SMALL_EXPLOSION_SMOKE
            elif bit_size >= 6:
                smoke = BIG_EXPLOSION_SMOKE
            else:
                smoke = EXPLOSION_SMOKE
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
        # Add bonus crystals: explosion nodes (colour2 == 8: 1/8 chance + a random colour, else always colour2&7)
        for nd in (st.nodes or ()):
            if nd[7] == 8:
                if (self.rand() & 7) == 0:
                    self.rand()                         # add_bonus(..., arm_random()&7) - add_bonus is a no-op
                    self.bonus_calls += 1
            else:
                self.bonus_calls += 1                   # add_bonus(..., colour2&7) - no-op

    def find_group_centre_point(self, st, section, which_group):
        counter = 0
        x = y = z = 0
        for bx in st.boxes:
            if bx.group == which_group:
                counter += 2
                x = s32(x + s32(bx.x + bx.x2))
                y = s32(y + s32(bx.y + bx.y2))
                z = s32(z + s32(bx.z + bx.z2))
        if counter == 0:
            section.aim_goto_x = section.aim_goto_y = section.aim_goto_z = 0
        else:
            section.aim_goto_x = s32(-cdiv(x, counter))
            section.aim_goto_y = s32(-cdiv(y, counter))
            section.aim_goto_z = s32(-cdiv(z, counter))

    def add_explosion_section(self, x_pos, y_pos, z_pos, x_vel, y_vel, z_vel, t, group_mask, centre_group):
        st = self.g.statics[t]
        node = self.ships.sorttolist(s32(x_pos), ship_x)
        if node is None:
            return None
        s = node.d
        s.clear()                                                   # memset
        self.find_group_centre_point(st, s, centre_group)
        s.x_rot = s.y_rot = s.z_rot = 0
        nx, ny, nz = rotate_node_from_c(-s.aim_goto_x, -s.aim_goto_y, -s.aim_goto_z, s.x_rot, s.y_rot, s.z_rot)
        s.goto_x, s.goto_y, s.goto_z = s32(x_pos + nx), s32(y_pos + ny), s32(z_pos + nz)
        nx, ny, nz = rotate_node_from_c(s.aim_goto_x, s.aim_goto_y, s.aim_goto_z, s.x_rot, s.y_rot, s.z_rot)
        s.x_pos, s.y_pos, s.z_pos = s32(s.goto_x + nx), s32(s.goto_y + ny), s32(s.goto_z + nz)
        s.type = SECTION + t
        s.x_vel = s32(x_vel + (((self.rand() & 255) * (1 << 14)) - (1 << 21)))
        s.y_vel = s32(y_vel + (((self.rand() & 255) * (1 << 14)) - (1 << 21)))
        s.z_vel = s32(z_vel + ((self.rand() & 255) * (1 << 13)))
        s.can_see = 0
        s.who_owns_me = PTR_BASE + node.id
        s.group_mask = group_mask
        s.misc_counter = centre_group
        s.collision_size = -(1 << 26)
        s.x_control = 32 * ((self.rand() & 1023) - 512)
        s.y_control = 32 * ((self.rand() & 1023) - 512)
        s.shields = 40
        if self.log is not None:
            self.log.append(('section', t, centre_group))
        return node

    def explosion_section_control(self, node):
        s = node.d
        if s.type >= SHIP_SECTION:
            raise NotImplementedError('ship_explosion_section_control')
        st = self.g.statics[s.type - SECTION]
        s.goto_x = s32(s.goto_x + s.x_vel)
        s.goto_y = s32(s.goto_y + s.y_vel)
        s.goto_z = s32(s.goto_z + s.z_vel)
        nx, ny, nz = rotate_node_from_c(s.aim_goto_x, s.aim_goto_y, s.aim_goto_z, s.x_rot, s.y_rot, s.z_rot)
        s.x_pos, s.y_pos, s.z_pos = s32(s.goto_x + nx), s32(s.goto_y + ny), s32(s.goto_z + nz)
        if self.which_set != SPACE_GFX:
            s.z_vel = s32(s.z_vel - (1 << 19))
        s.x_vel = s32(s.x_vel - asr(s.x_vel, 6))
        s.y_vel = s32(s.y_vel - asr(s.y_vel, 6))
        s.z_vel = s32(s.z_vel - asr(s.z_vel, 6))
        s.y_rot = (s.y_rot + s.x_control) & ROT_LIMIT
        s.z_rot = (s.z_rot + s.y_control) & ROT_LIMIT
        s.shields = s32(s.shields - 1)
        rots = (s.x_rot, s.y_rot, s.z_rot)
        if st.sections is not None:
            if not 0 <= s.misc_counter <= 6:
                raise RuntimeError('section_data_header uninitialised (misc_counter %d)' % s.misc_counter)
            hdr = st.sections[s.misc_counter]
            if hdr is not None:
                for ent in hdr:
                    p1 = rotate_node_from_c(ent[1], ent[2], ent[3], *rots)
                    p2 = rotate_node_from_c(ent[4], ent[5], ent[6], *rots)
                    vv = rotate_node_from_c(asr(ent[7], 2), asr(ent[8], 2), asr(ent[9], 2), *rots)
                    # add_section_smoke: r = arm_random()&31 then add_smoke(SECTION_SMOKE + type)
                    self.rand()
                    self.add_smoke(SECTION_SMOKE + ent[0])
                    del p1, p2, vv
        for bx in st.boxes:
            if (s.group_mask & ((1 << bx.group) if bx.group < 32 else 0)) != 0:
                continue
            corners = ((bx.x, bx.y, bx.z), (bx.x2, bx.y, bx.z), (bx.x2, bx.y2, bx.z), (bx.x, bx.y2, bx.z),
                       (bx.x, bx.y, bx.z2), (bx.x2, bx.y, bx.z2), (bx.x2, bx.y2, bx.z2), (bx.x, bx.y2, bx.z2))
            for k, (cx, cy, cz) in enumerate(corners):
                nx, ny, nz = rotate_node_from_c(cx, cy, cz, *rots)
                cc = self.check_collision(s32(s.x_pos + nx), s32(s.y_pos + ny), s32(s.z_pos + nz))
                if cc != 0:
                    s.shields = 0
                if cc > 0:
                    if self.log is not None:
                        self.log.append(('sect-hit', cc))
                    self.static_explode(cc, 256)
                    if k == 4:                       # the repeated 'if (coll_check > 0) static_explode' line
                        self.static_explode(cc, 256)

    def explode_ship(self, node):
        s = node.d
        if (s.type >> 4) != BONUS and s.shields != PARACHUTE_NO_EXPLODE:
            if s.type < SECTION or s.type >= SHIP_SECTION:
                raise NotImplementedError('explode_ship for ship type %d' % s.type)
            group_mask = s32(~s.group_mask)
            ev, style = 22, STYLE_NORMAL                  # SECTION: size 8, explosion_velocity 22
            explosion_counter = 0
            for loop in range(explosion_counter + 1):
                self.explode_ship_from_collision_box(node, ev, PTR_BASE + node.id, style, group_mask, loop)
        self.ships.deleteitem(node)                       # control_registerdeath

    def explode_ship_from_collision_box(self, node, ev, owner, style, bit_mask, bonus_counter):
        s = node.d
        x_rot = self.rand() & 1023
        y_rot = self.rand() & 1023
        t = s.type
        if t >= SHIP_SECTION:
            raise NotImplementedError('SHIP_SECTION')
        randy = 0
        if t >= SECTION:
            t -= SECTION
            randy = 1
        else:
            raise NotImplementedError('ship explosion')
        x_pos, y_pos, z_pos = s.x_pos, s.y_pos, s.z_pos
        st = self.g.statics[t]
        nd = (0, 0, 0)
        for bx in st.boxes:
            if (bit_mask & ((1 << bx.group) if bx.group < 32 else 0)) == 0:
                continue
            size, bit_size, ((xc, xs, xv), (yc, ys, yv), (zc, zs, zv)) = self._box_steps(bx, (2 << 24) // 9)
            too_many = s32(zc * xc * yc)
            if too_many > 48:
                too_many = 48
            smoke = SMALL_EXPLOSION_SMOKE if size == 0 else BIG_EXPLOSION_SMOKE
            xpe = xs
            for _xl in range(xc):
                ype = ys
                for _yl in range(yc):
                    zpe = zs
                    for _zl in range(zc):
                        if (self.rand() & 63) > too_many:
                            nd = rotate_node_from_c(xpe, ype, zpe, s.x_rot, s.y_rot, s.z_rot)
                            bs = bit_size + (self.rand() & 3)
                            self.add_bit(s32(x_pos + nd[0]), s32(y_pos + nd[1]), s32(z_pos + nd[2]),
                                         s32(s.x_vel + asr(nd[0], 4)), s32(s.y_vel + asr(nd[1], 4)),
                                         s32(s.z_vel + asr(nd[2], 4)), bx.colour, 0, bs, ev >> 1, owner, style)
                        if randy == 1 and (self.rand() & 15) == 0:
                            self.rand()                     # add_bonus(..., arm_random()&7) - no-op
                            self.bonus_calls += 1
                        if (self.rand() & 63) > too_many:
                            for _ in range(2):
                                self.add_smoke(smoke)
                                x_rot = (x_rot + 64 + (self.rand() & 63)) & 1023
                                y_rot = (y_rot + 128 + (self.rand() & 127)) & 1023
                        zpe = s32(zpe + zv)
                    ype = s32(ype + yv)
                xpe = s32(xpe + zv)                         # sic
        # section_randy_crystals == 1: no explosion-node crystals

    # -------------------------------------------------------------------- the test frame
    def ships_update(self):
        n = self.ships.start
        while n.status == 1:
            t = n.d.type >> 4
            if t <= CAR:
                raise NotImplementedError('ship class %d' % t)
            self.explosion_section_control(n)
            n = n.next

    def collision_pass(self):
        n = self.ships.start
        while n.status == 1:
            tmp = n.next
            if n.d.shields <= 0:
                self.explode_ship(n)
            n = tmp

    def frame(self, inputs=()):
        """inputs: [(grid, damage)] applied before (1). Returns the draws per phase."""
        d = [self.rng.draws]
        for grid, dmg in inputs:
            self.static_explode(grid, dmg)
        d.append(self.rng.draws)
        self.smoke_update()
        d.append(self.rng.draws)
        self.bit_update()
        d.append(self.rng.draws)
        self.explosion_update()
        d.append(self.rng.draws)
        self.ships_update()
        d.append(self.rng.draws)
        self.collision_pass()
        d.append(self.rng.draws)
        self.ships.resortlist(ship_x)
        return [d[k + 1] - d[k] for k in range(6)]

    # -------------------------------------------------------------------- observables
    def bit_rows(self):
        return [(n.d.x_pos & M32, n.d.y_pos & M32, s32(n.d.z_pos), s32(n.d.x_vel), s32(n.d.y_vel), s32(n.d.z_vel),
                 n.d.type, s32(n.d.counter), owner_key(n.d.who_owns_me)) for n in self.bits.active()]

    def ship_rows(self):
        return [(n.d.x_pos & M32, n.d.y_pos & M32, s32(n.d.z_pos), s32(n.d.shields), n.d.type)
                for n in self.ships.active()]

    def expl_rows(self):
        return [(n.d.grid_ref, n.d.counter) for n in self.expl.active()]


# ------------------------------------------------------------------------------------------------------------------
# checksums (reproduced in tests/destr_test.js)

CHECKSUM_DOC = (
    'FNV-1a 32 (h=0x811c9dc5; per byte h ^= b; h = h * 0x01000193 mod 2^32). poly_fnv / coll_fnv / height_fnv = over '
    'the 16384 / 16384 / 65536 map bytes (index (y<<7)|x, (y<<8)|x). expl_fnv = over each live explosion in list order '
    '(u32le grid, u32le counter). bits_fnv = over each bit in list order (u32le each: x, y, z, x_vel, y_vel, z_vel, type, '
    'counter, owner_key) with owner_key = owner if 0 <= owner < 16384 else 0xffffffff. ships_fnv = over each ships-list '
    'item in list order (u32le x, y, z, shields). fnv = FNV-1a over u32le of [poly_fnv, coll_fnv, height_fnv, s1, s2, '
    'nbits, nships, nexpl, expl_fnv]. smokes_fnv = over the live smokes in list order (u32le counter); nsmokes / '
    'smokes_fnv are compared only when the JS exposes SF.smokeList ([{type, counter, dead}]).')
FRAME_FIELDS = ('frame', 'fnv', 'poly_fnv', 'coll_fnv', 'height_fnv', 's1', 's2', 'nbits', 'nships', 'nexpl',
                'expl_fnv', 'bits_fnv', 'ships_fnv', 'score', 'destroyed', 'd_in', 'd_smoke', 'd_bits', 'd_expl',
                'd_ships', 'd_coll', 'nsmokes', 'smokes_fnv')
COMPARED = ('fnv', 'poly_fnv', 'coll_fnv', 'height_fnv', 's1', 's2', 'nbits', 'nships', 'nexpl', 'expl_fnv',
            'bits_fnv', 'ships_fnv', 'score', 'destroyed')


def _rows_fnv(rows):
    h = 0x811C9DC5
    for r in rows:
        h = fnv1a(b''.join(u32le(v) for v in r), h)
    return h


def frame_vector(sim, frame, draws):
    pf, cf, hf = fnv1a(sim.poly), fnv1a(sim.coll), fnv1a(sim.h)
    ex = sim.expl_rows()
    ef = _rows_fnv(ex)
    br = sim.bit_rows()
    sr = [r[:4] for r in sim.ship_rows()]
    allf = fnv1a(b''.join(u32le(v) for v in (pf, cf, hf, sim.rng.s1, sim.rng.s2, len(br), len(sr), len(ex), ef)))
    sm = [(n.d.counter,) for n in sim.smokes.active()]
    return [frame, allf, pf, cf, hf, sim.rng.s1, sim.rng.s2, len(br), len(sr), len(ex), ef, _rows_fnv(br),
            _rows_fnv(sr), sim.score, sim.destroyed] + list(draws) + [len(sm), _rows_fnv(sm)]


def _diff(a, b, row):
    """cells where a != b, comparing row by row (fast)"""
    out = []
    n = len(a)
    for r0 in range(0, n, row):
        if a[r0:r0 + row] != b[r0:r0 + row]:
            for i in range(r0, r0 + row):
                if a[i] != b[i]:
                    out.append(i)
    return out


def zb64(b):
    return base64.b64encode(zlib.compress(bytes(b), 9)).decode('ascii')


# ------------------------------------------------------------------------------------------------------------------
# scenarios

SCENARIOS = ('setup', 'chain', 'towers', 'strike', 'rubble', 'sections', 'flood', 'seam')
MAPS = ('ACADEMY1_M_09M_09', 'EARTH1_E_11E_11', 'SYNTH')
MAP_SCENARIOS = {'ACADEMY1_M_09M_09': ('setup', 'chain', 'towers', 'strike', 'rubble'),
                 'EARTH1_E_11E_11': ('setup', 'chain', 'towers', 'strike', 'rubble'),
                 'SYNTH': ('setup', 'sections', 'flood', 'seam', 'zoo', 'strike')}
FRAMES = {'setup': 0, 'chain': 120, 'towers': 200, 'strike': 400, 'sections': 160, 'flood': 160, 'seam': 160,
          'zoo': 220}
STRIKE_SEED = {'ACADEMY1_M_09M_09': 0xDE57A001, 'EARTH1_E_11E_11': 0xDE57A002, 'SYNTH': 0xDE57A003}


def _setup_sim(name):
    sim = Sim(name)
    sim.setup()
    return sim


def chain_start(poly, chain=EL_CHAIN):
    """largest 4-connected component of chain types (the set's CHAINS) on the post-setup poly map; returns
    (start grid = the member with the fewest member neighbours, lowest index on ties, component size)."""
    seen = bytearray(16384)
    best = None
    for i in range(16384):
        if seen[i] or poly[i] not in chain:
            continue
        comp, stack = [], [i]
        seen[i] = 1
        while stack:
            c = stack.pop()
            comp.append(c)
            x, y = c & 127, c >> 7
            for nx, ny in ((x, (y - 1) & 127), (x, (y + 1) & 127), ((x - 1) & 127, y), ((x + 1) & 127, y)):
                j = (ny << 7) | nx
                if not seen[j] and poly[j] in chain:
                    seen[j] = 1
                    stack.append(j)
        if best is None or len(comp) > len(best):
            best = comp
    members = set(best)

    def deg(c):
        x, y = c & 127, c >> 7
        return sum(1 for nx, ny in ((x, (y - 1) & 127), (x, (y + 1) & 127), ((x - 1) & 127, y), ((x + 1) & 127, y))
                   if ((ny << 7) | nx) in members)
    start = min(best, key=lambda c: (deg(c), c))
    return start, len(best)


def base_window(poly, w=24):
    """w x w object-cell window (wrapping) holding the most objects (ids 1..59); returns candidate cells"""
    obj = [1 if 1 <= poly[i] <= 59 else 0 for i in range(16384)]
    best, bx, by = -1, 0, 0
    for y0 in range(0, 128, 4):
        for x0 in range(0, 128, 4):
            n = 0
            for y in range(y0, y0 + w):
                row = (y & 127) << 7
                for x in range(x0, x0 + w):
                    n += obj[row | (x & 127)]
            if n > best:
                best, bx, by = n, x0, y0
    cells = sorted(((y & 127) << 7) | (x & 127) for y in range(by, by + w) for x in range(bx, bx + w)
                   if obj[((y & 127) << 7) | (x & 127)])
    return cells, (bx, by, w)


def scenario_inputs(name, scn, sim0):
    """static inputs {frame: [(grid, damage)]} and frame count; 'rubble' is generated while running (see run)."""
    poly = sim0.poly
    info = {}
    chain, sections = CHAINS[sim0.which_set], section_types(sim0.which_set)
    if scn == 'setup':
        return {}, 0, info
    if scn == 'chain':
        g, size = chain_start(poly, chain)
        info.update(start=g, start_xy=[g & 127, g >> 7], start_type=poly[g], component=size)
        return {1: [(g, 255)]}, FRAMES['chain'], info
    if scn == 'towers':
        ins, k = {}, 0
        picked = []
        for t in sections:
            cells = [i for i in range(16384) if poly[i] == t]
            if cells:
                f = 1 + 8 * k
                ins.setdefault(f, []).append((cells[0], 255))
                picked.append([f, cells[0], t])
                k += 1
        info.update(towers=picked)
        return ins, FRAMES['towers'], info
    if scn == 'strike':
        cells, win = base_window(poly)
        r = XorShift32(STRIKE_SEED[name])
        ev = []
        for k in range(40):
            f = 1 + r.below(100)
            c = cells[r.below(len(cells))]
            dmg = 1 + r.below(60)
            ev.append((f, k, c, dmg))
        ev.sort()
        ins = {}
        for f, _k, c, dmg in ev:
            ins.setdefault(f, []).append((c, dmg))
        info.update(window=list(win), candidates=len(cells), seed=STRIKE_SEED[name],
                    generator='xorshift32 (dent_sim.XorShift32): 40 x (frame = 1 + below(100), cell = '
                              'candidates[below(n)], damage = 1 + below(60)); stable-sorted by frame')
        return ins, FRAMES['strike'], info
    if scn == 'sections':                     # every section tower at once: > 62 sections asked for
        cells = [i for i in range(16384) if poly[i] in sections]
        info.update(towers=len(cells))
        return {1: [(c, 255) for c in cells]}, FRAMES['sections'], info
    if scn == 'flood':                        # every other chain cell at once: > 31 explosions asked for
        cells = [i for i in range(16384) if poly[i] in chain and ((i & 127) + (i >> 7)) % 2 == 0]
        info.update(cells=len(cells))
        return {1: [(c, 255) for c in cells[0::2]], 3: [(c, 255) for c in cells[1::2]]}, FRAMES['flood'], info
    if scn == 'seam':      # the x seam link row, links around the grid-ref-0 tower (bits fly into it), big objects
        ins = {1: [(127 + (100 << 7), 255)], 2: [(1, 255), (127, 255), (1 << 7, 255)], 4: [(0 + (100 << 7), 255)],
               50: [(0, 255)]}
        f = 6
        for i in range(16384):
            if (i >> 7) == 70 and poly[i] and poly[i] < 64:
                ins.setdefault(f, []).append((i, 255))
                f += 3
        info.update(inputs=sum(len(v) for v in ins.values()))
        return ins, FRAMES['seam'], info
    if scn == 'zoo':       # every EL recipe once (one object every 4 frames), then every cloud cell (type 60)
        ins = {}
        for t in range(1, 39):
            i = (112 << 7) | (14 + 3 * t)
            if poly[i] == t:
                ins.setdefault(1 + 4 * (t - 1), []).append((i, 255))
        clouds = [i for i in range(16384) if poly[i] == OBJECT_CLOUD]
        ins.setdefault(160, []).extend((i, 255) for i in clouds)
        info.update(objects=sum(len(v) for k, v in ins.items() if k < 160), clouds=len(clouds))
        return ins, FRAMES['zoo'], info
    if scn == 'rubble':
        for t in RUBBLE_TYPES[sim0.which_set]:
            cells = [i for i in range(16384) if poly[i] == t]
            if cells:
                info.update(cell=cells[0], cell_xy=[cells[0] & 127, cells[0] >> 7], type=t)
                return {1: [(cells[0], 255)]}, None, info
        raise RuntimeError('no building for the rubble scenario')
    raise KeyError(scn)


def run_scenario(name, scn, trace=None, mock=None):
    """Returns a dict with inputs, per-frame vectors, deltas stream, final state. trace = (from, to) prints."""
    sim = _setup_sim(name)
    if mock:
        mock(sim)
    setup_poly, setup_coll, setup_h = bytes(sim.poly), bytes(sim.coll), bytes(sim.h)
    ins, nframes, info = scenario_inputs(name, scn, sim)
    vecs = [frame_vector(sim, 0, [0] * 6)]
    deltas = bytearray()
    events = []
    applied = []
    prev_p, prev_c, prev_h = setup_poly, setup_coll, setup_h
    lo, hi = trace if trace else (1, 0)
    rubble = scn == 'rubble'
    hits_done, cleared_at = 0, None
    f = 0
    while True:
        f += 1
        if rubble:
            if f > 400:
                raise RuntimeError('rubble scenario did not converge')
            cell = info['cell']
            frame_in = list(ins.get(f, []))
            if f >= 12 and (f - 12) % 8 == 0 and cleared_at is None and hits_done < 40:
                if sim.poly[cell] != 0:
                    frame_in.append((cell, 30))
                    hits_done += 1
            if cleared_at is None and f > 1 and sim.poly[cell] == 0:
                cleared_at = f
            if cleared_at is not None and f > cleared_at + 60:
                break
        else:
            if f > nframes:
                break
            frame_in = ins.get(f, [])
        if frame_in:
            applied.append([f] + [v for gd in frame_in for v in gd])
        if trace and lo <= f <= hi:
            sim.log = []
        draws = sim.frame(frame_in)
        vec = frame_vector(sim, f, draws)
        vecs.append(vec)
        p, c, h = bytes(sim.poly), bytes(sim.coll), bytes(sim.h)
        dp, dc, dh = _diff(prev_p, p, 128), _diff(prev_c, c, 128), _diff(prev_h, h, 256)
        ex = sim.expl_rows()
        deltas += struct.pack('<H', len(dp)) + b''.join(struct.pack('<HB', i, p[i]) for i in dp)
        deltas += struct.pack('<H', len(dc)) + b''.join(struct.pack('<HB', i, c[i]) for i in dc)
        deltas += struct.pack('<I', len(dh)) + b''.join(struct.pack('<HB', i, h[i]) for i in dh)
        deltas += struct.pack('<B', len(ex)) + b''.join(struct.pack('<Hb', g, k) for g, k in ex)
        for i in dp:
            events.append([f, i & 127, i >> 7, prev_p[i], p[i]])
        if trace and lo <= f <= hi:
            print(trace_text(f, frame_in, vec, sim, prev_p, prev_c, prev_h, dp, dc, dh))
            sim.log = None
        prev_p, prev_c, prev_h = p, c, h
    if rubble:
        info.update(hits=hits_done, cleared_at=cleared_at)
    nf = len(vecs) - 1
    return {'sim': sim, 'inputs': applied, 'frames': nf, 'vecs': vecs, 'deltas': bytes(deltas), 'events': events,
            'info': info, 'setup': (setup_poly, setup_coll, setup_h)}


def trace_text(f, frame_in, vec, sim, pp, pc, ph, dp, dc, dh):
    V = dict(zip(FRAME_FIELDS, vec))
    out = ['F%d in=%s draws=%d,%d,%d,%d,%d,%d rng=%d,%d nb=%d ns=%d ne=%d score=%d destroyed=%d fnv=%08x' % (
        f, ';'.join('%d:%d' % gd for gd in frame_in) or '-', V['d_in'], V['d_smoke'], V['d_bits'], V['d_expl'],
        V['d_ships'], V['d_coll'], V['s1'], V['s2'], V['nbits'], V['nships'], V['nexpl'], V['score'],
        V['destroyed'], V['fnv'])]
    out.append('  E ' + (' '.join('%d,%d:%d' % (g & 127, g >> 7, k) for g, k in sim.expl_rows()) or '-'))
    out.append('  P ' + (' '.join('%d,%d:%d>%d' % (i & 127, i >> 7, pp[i], sim.poly[i]) for i in dp) or '-'))
    out.append('  C ' + (' '.join('%d,%d:%d>%d' % (i & 127, i >> 7, pc[i], sim.coll[i]) for i in dc) or '-'))
    out.append('  H n=%d ' % len(dh) + ' '.join('%d,%d:%d>%d' % (i & 255, i >> 8, ph[i], sim.h[i]) for i in dh[:40]))
    for k, r in enumerate(sim.bit_rows()):
        out.append('  B%d x=%d y=%d z=%d v=%d,%d,%d t=%d c=%d o=%s' % ((k,) + r[:8] + (
            'S' if r[8] == M32 else str(r[8]),)))
    for k, r in enumerate(sim.ship_rows()):
        out.append('  S%d x=%d y=%d z=%d sh=%d' % ((k,) + r[:4]))
    return '\n'.join(out)


def summarize(res):
    sim = res['sim']
    return {
        'score': sim.score, 'destroyed': sim.destroyed, 'bonus_calls': sim.bonus_calls,
        'rng_s1': sim.rng.s1, 'rng_s2': sim.rng.s2, 'rng_draws': sim.rng.draws,
        'poly_zb64': zb64(sim.poly), 'coll_zb64': zb64(sim.coll), 'height_zb64': zb64(sim.h),
        'bits': [list(r) for r in sim.bit_rows()],
        'ships': [list(r[:4]) for r in sim.ship_rows()],
        'explosions': [list(r) for r in sim.expl_rows()],
        'mushrooms': sim.mushrooms(), 'smokes': len(sim.smokes.active()),
    }


def make_fixture(name):
    t0 = Sim(name)
    t0.setup()
    fx = {
        'what': 'Oracle run of the M3 destruction port (tools/destr_sim.py --make-fixtures); checked by '
                'tests/destr_test.js. Written from the C/asm, not from the JS.',
        'map': name, 'graphics': graphics_for(name), 'which_graphics_set': t0.which_set,
        'frame_order': 'inputs static_explode(grid, damage) -> SF.smokeTick() -> d.bitUpdate() -> d.explosionUpdate() '
                       '-> ships.each(d.shipControl) -> d.collisionPass() -> ships.resort()',
        'checksum': CHECKSUM_DOC,
        'frame_fields': list(FRAME_FIELDS), 'compared_fields': list(COMPARED),
        'vec_format': 'zlib+base64 of little-endian int32 rows of len(frame_fields); row 0 = after setup, row k = '
                      'after frame k. d_* = arm_random draws per phase (in, smoke, bits, explosions, ships, collision).',
        'deltas_format': 'zlib+base64; per frame k = 1..frames: u16 n + n x (u16 index, u8 value) poly changes vs the '
                         'previous frame end; same for collision; u32 n + n x (u16 index, u8 value) height changes; '
                         'u8 n + n x (u16 grid, i8 counter) live explosions in list order. Base = the post-setup maps.',
        'setup': {
            'poly_zb64': zb64(t0.poly), 'coll_zb64': zb64(t0.coll),
            'poly_fnv': fnv1a(t0.poly), 'coll_fnv': fnv1a(t0.coll),
            'rng_s1': t0.rng.s1, 'rng_s2': t0.rng.s2, 'rng_draws': t0.rng.draws,
            'scores': t0.scores, 'ship_scores': t0.ship_scores, 'stats': t0.setup_stats,
        },
        'scenarios': {},
    }
    t1 = Sim(name)
    t1.setup(relocate=False)
    fx['setup_cached'] = {
        'what': 'a second mission on the same planet in the same process: no reload of graphics_data '
                '(SF_Access.c cache_planet), no relocation, no score fix; scores keep the first values',
        'poly_fnv': fnv1a(t1.poly), 'coll_fnv': fnv1a(t1.coll), 'rng_s1': t1.rng.s1, 'rng_s2': t1.rng.s2,
        'rng_draws': t1.rng.draws, 'stats': t1.setup_stats,
    }
    if name == 'SYNTH':
        H, P = synth_map()
        fx['synthetic'] = {'doc': SYNTH_DOC, 'H_MAP_zb64': zb64(H), 'P_MAP_zb64': zb64(P)}
    for scn in MAP_SCENARIOS[name]:
        res = run_scenario(name, scn)
        vb = b''.join(struct.pack('<%di' % len(v), *[s32(x) for x in v]) for v in res['vecs'])
        fx['scenarios'][scn] = {
            'info': res['info'], 'frames': res['frames'],
            'inputs': res['inputs'], 'inputs_format': '[frame, grid, damage, grid, damage, ...] (applied in order)',
            'vec_zb64': base64.b64encode(zlib.compress(vb, 9)).decode('ascii'),
            'deltas_zb64': base64.b64encode(zlib.compress(res['deltas'], 9)).decode('ascii'),
            'events': res['events'][:400], 'events_total': len(res['events']),
            'events_format': '[frame, x, y, old id, new id] for every poly_map change',
            'final': summarize(res),
        }
    os.makedirs(FIXDIR, exist_ok=True)
    path = os.path.join(FIXDIR, 'destr_%s.json' % name)
    with open(path, 'w', newline='\n') as f:
        json.dump(fx, f, separators=(',', ':'))
        f.write('\n')
    return path, fx


def make_fixtures():
    for name in MAPS:
        path, fx = make_fixture(name)
        print('%s  %d bytes' % (os.path.relpath(path, ROOT), os.path.getsize(path)))
        st = fx['setup']['stats']
        print('  setup: draws=%(draws)d (scores %(score_draws)d, map %(map_draws)d, stars %(star_draws)d) '
              'clouds=%(clouds)d tall_trees=%(tall_trees)d' % st)
        for scn, s in fx['scenarios'].items():
            fi = s['final']
            print('  %-7s frames=%3d inputs=%2d destroyed=%3d score=%6d draws=%6d bits=%2d sections=%d expl=%d '
                  'poly events=%d  %s' % (scn, s['frames'], len(s['inputs']), fi['destroyed'], fi['score'],
                                          fi['rng_draws'], len(fi['bits']), len(fi['ships']), len(fi['explosions']),
                                          s['events_total'], json.dumps(s['info'])[:110]))


# ------------------------------------------------------------------------------------------------------------------
# self-tests


def _flat_sim(level=40, objects=(), gfx_name='EARTH'):
    H = bytearray([level]) * 65536
    P = bytearray(16384)
    for (x, y, t) in objects:
        P[(y << 7) | x] = t
    return Sim('TEST', H, P, gfx_name)


def _parse_el_recipes(fn='earth_land', pre='EL'):
    """Graphics_Set.c explosion_check_<fn>_graphics -> {type: (hidden, style, replace)}, chain types"""
    import re
    src = open(os.path.join(FINAL, 'Graphics_Set.c'), encoding='latin1').read()
    hdr = open(os.path.join(FINAL, 'Graphics_Set.h'), encoding='latin1').read()
    defs = {m.group(1): int(m.group(2)) for m in re.finditer(r'#define\s+(\w+)\s+(\d+)\s*$', hdr, re.M)}
    styles = {m.group(1): int(m.group(2)) for m in re.finditer(
        r'#define\s+(STATIC_EXPLODE_\w+)\s+explode_static_graphic\s*\(\s*x_grid\s*,\s*y_grid\s*,\s*(\d+)\s*\)', hdr)}
    styles['STATIC_EXPLODE_NOT'] = None                                 # (its macro has the case's break)
    a = src.index('void explosion_check_%s_graphics' % fn)
    c = src.index('void check_bonus_%s_graphics' % fn)
    b = src.find('void explosion_next_frame_%s_graphics' % fn)          # there is none for space
    b = b if b > 0 else c
    body = src[a:b].replace('STATIC_EXPLODE_NOT', 'STATIC_EXPLODE_NOT break ;')
    out = {}
    for m in re.finditer(r'case\s+(' + pre + r'_\w+)\s*:(.*?)break\s*;', body, re.S):
        blk = re.sub(r'//[^\n]*', '', m.group(2))
        st = [styles[w] for w in re.findall(r'\b(STATIC_EXPLODE_\w+)\b', blk)]
        rp = re.findall(r'STATIC_REPLACE_WITH\s+(' + pre + r'_\w+)', blk)
        out[defs[m.group(1)]] = ('_HIDDEN_BONUS' in blk, st[0] if len(st) == 1 else st,
                                 defs[rp[0]] if rp else None)
    chain = sorted(defs[w] for w in re.findall(r'case\s+(' + pre + r'_\w+)\s*:\s*DELAY_EXPLODE_THIS_GRAPHIC', src[b:c]))
    return out, chain


def _parse_smoke_draws():
    import re
    src = open(os.path.join(FINAL, 'Smoke_Control.c'), encoding='latin1').read()
    hdr = open(os.path.join(FINAL, 'Smoke_Control.h'), encoding='latin1').read()
    defs = {m.group(1): int(m.group(2)) for m in re.finditer(r'#define\s+(\w+)\s+(\d+)', hdr)}
    a = src.index('void add_smoke(')
    b = src.index('smoke = armlink_addtolist', a)
    out = {}
    for m in re.finditer(r'case\s+(\w+)\s*:(.*?)break\s*;', src[a:b], re.S):
        out[defs[m.group(1)]] = m.group(2).count('arm_random')
    return out


def _selftest():
    n_ok = 0

    def check(cond, what):
        nonlocal n_ok
        if not cond:
            raise AssertionError(what)
        n_ok += 1

    g = gfx('EARTH')
    check(g.which_set == EARTH_LAND and gfx('ICE').which_set == EARTH_LAND, 'graphics set word 3: EARTH/ICE = 0')
    check(COS(0) == 4095 and COS(1024) == 4096 and SIN(0) == COS(768) == 0 and SIN(256) == 4096,
          'cosine table edges (cos[0] = 4095, cos[1024] = 4096)')

    # --- recipes / chain types / smoke draws parsed back from the C
    rec, chain = _parse_el_recipes()
    check(rec == EL_RECIPES, 'EL recipe table == Graphics_Set.c (diff %s)' % {
        k: (rec.get(k), EL_RECIPES.get(k)) for k in set(rec) | set(EL_RECIPES) if rec.get(k) != EL_RECIPES.get(k)})
    check(tuple(chain) == EL_CHAIN, 'chain types == explosion_next_frame_earth_land_graphics %s' % chain)
    rec, chain = _parse_el_recipes('earth_sea', 'ES')
    check(rec == ES_RECIPES, 'ES recipe table == Graphics_Set.c (diff %s)' % {
        k: (rec.get(k), ES_RECIPES.get(k)) for k in set(rec) | set(ES_RECIPES) if rec.get(k) != ES_RECIPES.get(k)})
    check(tuple(chain) == ES_CHAIN, 'chain types == explosion_next_frame_earth_sea_graphics %s' % chain)
    for which, fn, pre in ((CHEMICAL, 'chemical', 'CM'), (THORG, 'thorg', 'TH'), (SPACE_GFX, 'space', 'SP'), (DEATH_STAR, 'death_star', 'DS')):
        rec, chain = _parse_el_recipes(fn, pre)
        check(rec == RECIPES[which] and tuple(chain) == CHAINS[which], 'the recipes and chain types of explosion_check_%s_graphics' % fn)
    check(section_types(EARTH_LAND) == SECTION_TYPES, 'EL section types follow from the recipe styles')
    check(gfx('EARTH2').which_set == EARTH_SEA, 'graphics set word 3: EARTH2 = 1')
    # T-026: the set comes from the mission file (planettype), not the map folder
    check(graphics_for('EARTH1_E_11E_11') == 'EARTH2' and graphics_for('ACADEMY1_M_09M_09') == 'EARTH'
          and graphics_for('BASIC_E_17E_17') == 'WARRIOR' and graphics_for('BASIC_E_18E_18') == 'ICE'
          and graphics_for('BASIC_E_26E_26') == 'CHEMICAL' and graphics_for('EARTH3_BLNKBLNK') == 'EARTH2'
          and graphics_for('SYNTH') == 'EARTH', 'graphics set per mission planettype (T-026)')
    sd = _parse_smoke_draws()
    check(all(sd.get(k, 0) == v for k, v in SMOKE_DRAWS.items()) and MEDIUM_MUSHROOM_CLOUD not in sd,
          'add_smoke draws per type == Smoke_Control.c %s' % sd)

    # --- rotate_node_from_c: zero rotation is not the identity (cos[0] = 4095): x once, y twice, z once
    x, y, z = rotate_node_from_c(1 << 24, 1 << 24, 1 << 24, 0, 0, 0)
    # z rot index 1024: cos 4096, sin = cos[1792] = 0 -> x, z exact; y rot 0: y' = y*4095>>12, z' = z*4095>>12
    # x rot 0: x' = x*4095>>12, y'' = y'*4095>>12; y flipped
    e = 4096
    ex = (e * 4095) >> 12
    ey = (((e * 4095) >> 12) * 4095) >> 12
    check((x, y, z) == (ex << 12, -(ey << 12), ex << 12), 'rotate_node_from_c(0 rot) = %s' % ((x, y, z),))
    # quarter turn on y_rot (index 256: cos 0, sin 4096): y' = -z, z' = y; then x_rot 0 truncates x and y; y flipped
    check(rotate_node_from_c(-(1 << 20), 3 << 20, 5 << 20, 0, 256 << 10, 0) == (-(1 << 20), 5 << 20, 3 << 20),
          'rotate_node_from_c quarter turn on y_rot')

    # --- ArmList: capacity, sorttolist placement, deleteitem, stable resort
    L = ArmList(5, Ship)
    got = [L.addtolist() for _ in range(5)]
    check(got[4] is None and all(got[:4]), 'armlink: a list of 5 holds 4')
    for k, nd in enumerate(got[:4]):
        nd.d.x_pos = (5, 1, 9, 1)[k]
    L.resortlist(ship_x)
    check([n.d.x_pos for n in L.active()] == [1, 1, 5, 9] and [n.id for n in L.active()] == [1, 3, 0, 2],
          'resortlist: stable ascending (signed)')
    L.deleteitem(got[0])
    nd = L.sorttolist(4, ship_x)
    nd.d.x_pos = 4
    check([n.d.x_pos for n in L.active()] == [1, 1, 4, 9] and nd is got[0], 'deleted slot reused, sorted in after 1,1')
    L2 = ArmList(6, Ship)
    a = [L2.addtolist() for _ in range(3)]
    for k, v in enumerate((9, 2, 7)):              # unsorted list (positions moved this frame)
        a[k].d.x_pos = v
    nd = L2.sorttolist(6, ship_x)
    nd.d.x_pos = 6
    check([n.d.x_pos for n in L2.active()] == [9, 2, 6, 7], 'sorttolist: after the last item <= key from the tail')
    nd = L2.sorttolist(-5, ship_x)
    nd.d.x_pos = -5
    check([n.d.x_pos for n in L2.active()] == [-5, 9, 2, 6, 7], 'sorttolist: before everything (prelist)')
    nd = L2.sorttolist(0, ship_x)
    check(nd is None, 'sorttolist: full list returns NULL')
    L2.deleteitem(L2.start)
    L2.deleteitem(L2.active()[-1])
    check([n.d.x_pos for n in L2.active()] == [9, 2, 6] and L2.next_free.status == 0, 'deleteitem head and tail')
    L2.resortlist(ship_x)
    check([n.d.x_pos for n in L2.active()] == [2, 6, 9], 'resort after deletes')
    nd = L2.sorttolist(-(1 << 31), ship_x)
    nd.d.x_pos = MIN32
    check(L2.start is nd, 'sorttolist: key 0x80000000 goes first')
    L2.resortlist(ship_x)
    check([n.d.x_pos for n in L2.active()] == [MIN32, 2, 6, 9], 'signed compares')

    # --- setup: hit counters, pointer layout around a hangar (7: 1 x 1 object cells of pointers) + capacity
    s = _flat_sim(40, [(50, 60, EL_HANGER), (20, 20, 20), (90, 90, 13), (10, 100, 14)])
    s.setup()
    p = lambda x, y: s.poly[((y & 127) << 7) | (x & 127)]      # noqa: E731
    c = lambda x, y: s.coll[((y & 127) << 7) | (x & 127)]      # noqa: E731
    check((asr(g.statics[7].x_size + (1 << 23), 25), asr(g.statics[7].y_size + (1 << 23), 25)) == (1, 1),
          'hangar is 1 x 1 object cells of pointers')
    want = {(49, 60): COLL_RIGHT, (51, 60): COLL_LEFT, (50, 61): COLL_DOWN, (50, 59): COLL_UP,
            (49, 61): COLL_DOWN_RIGHT, (49, 59): COLL_UP_RIGHT, (51, 61): COLL_DOWN_LEFT, (51, 59): COLL_UP_LEFT,
            (50, 60): EL_HANGER}
    check(all(p(x, y) == v for (x, y), v in want.items()), 'collision pointer layout around a hangar')
    check(c(50, 60) == g.statics[7].hits & 255 and c(51, 60) == 4, 'hangar hits %d, capacity 4 in the cell to its '
                                                                    'right' % c(50, 60))
    check(c(20, 20) == 15 and c(90, 90) == g.statics[13].hits and c(10, 100) == g.statics[14].hits,
          'hit counters = graphics file hits_counter')
    check(p(9, 100) == COLL_RIGHT and p(11, 100) == COLL_LEFT and p(10, 99) == COLL_UP and p(9, 101) == COLL_DOWN_RIGHT,
          'megatower (14) is 1 x 1 too')
    # pointer chasing: a point inside the hangar's box but in the neighbouring object cell
    st7 = g.statics[7]
    hit_x = ((50 << 25) + st7.boxes[0].x + (1 << 20)) & M32      # near the box's -x face, rounds to cell 49
    zbase = (40 - 17) << 21
    cell = (((hit_x + (1 << 24)) & M32) >> 25)
    check(cell == 49 and s.check_collision(hit_x, (60 << 25) - (1 << 20), zbase + (1 << 20)) == 50 + (60 << 7),
          'check_collision follows COLL_RIGHT back to the hangar')
    check(s.check_collision(hit_x, 60 << 25, zbase + (1 << 29)) == 0, 'z > 1 << 29: no collision at all')
    # setup draw count: 24 static + 111 ship score fixes, clouds/trees per cell, 512 + 4 stars/planets
    check(s.setup_stats['score_draws'] == 135 and s.setup_stats['star_draws'] == 516,
          'setup draws %s' % s.setup_stats)
    zeros = sum(1 for v in s.poly if v == 0)   # land only: one draw per cell still empty when the cloud test reads it
    check(s.setup_stats['map_draws'] == zeros + s.setup_stats['clouds'], 'one cloud draw per empty cell (%d vs %d)'
          % (s.setup_stats['map_draws'], zeros + s.setup_stats['clouds']))

    # --- space (the planet Space, Setup_Tables.c:590-656): the map file brings guns or nothing; about every eighth empty cell becomes a
    #     rock, after the hit counters, whose own stays 0; a gun's height goes by its kind; 7 draws a star
    for name, guns in (('BLANK_BLNKBLNK', {}), ('BLANK_M_04BLNK', {1: 7, 2: 6, 3: 9, 6: 9}), ('BLANK_H_09BLNK', {3: 256}), ('SPACE_BLANK', {})):
        s = Sim(name)
        before = bytes(s.poly)
        check(s.which_set == SPACE_GFX and s.space_mission == 1 and set(s.h) == {17}, name + ': a map in space has no height map')
        s.setup()
        st, rock = s.setup_stats, [i for i in range(16384) if s.poly[i] >= SP_AST_2_H0]
        check({t: s.poly.count(t) for t in range(1, 9) if t in s.poly} == guns and all(b == s.poly[i] for i, b in enumerate(before) if b), name + ': the guns of the file')
        check((st['score_draws'], st['star_draws']) == (150, 900) and st['map_draws'] == before.count(0) + 2 * len(rock) and
              st['clouds'] == st['tall_trees'] == 0, name + ': the draws of the setup %s' % st)
        check(len(rock) == st['rocks'] and abs(len(rock) * 8 / before.count(0) - 1) < 0.1 and {s.poly[i] for i in rock} == set(range(9, 25)) and
              all(before[i] == 0 and s.coll[i] == 0 for i in rock), name + ': %d rocks with no hits left' % len(rock))
        hgt = lambda i: s.h[((i >> 7) << 9) | ((i & 127) << 1)]      # noqa: E731
        check(all(hgt(i) == 17 + 8 * ((s.poly[i] - 1) & 7) for i in rock), name + ': a rock stands at a height of 0 to 7 cells')
        check(all(s.coll[i] == 75 and hgt(i) == SPACE_GUN_HEIGHT[b] for i, b in enumerate(before) if b), name + ': 75 hits and the height of a gun')
        check(sum(1 for v in s.h if v != 17) == sum(1 for i in rock if (s.poly[i] - 1) & 7) + sum(1 for b in before if b and SPACE_GUN_HEIGHT[b] != 17),
              name + ': nothing else has a height')
        # nothing to land on, nothing under the zero height, and any hit is a rock's last
        free = next(i for i in range(16384) if s.poly[i] == 0 and i)
        check(all(s.check_collision((free & 127) << 25, (free >> 7) << 25, z << 24) == 0 for z in (-100, -1, 0, 1, 40)), name + ': no ground')
        r = next(i for i in rock if s.poly[i] == 14 and i)            # a simple rock, 5 cells up
        at = ((r & 127) << 25, (r >> 7) << 25)
        check(s.check_collision(*at, 5 << 24) == r and s.check_collision(*at, 3 << 24) == 0 and s.check_collision(*at, 7 << 24) == 0,
              name + ': a rock is hit at its height, with nothing under it')
        s.static_explode(r, 1)
        check(s.poly[r] == 0 and s.destroyed == 1 and s.score == 75, name + ': the first hit destroys a rock, for 75 points')

    # --- check_collision_boxes flag semantics: equal coordinates in the lower test skip the later tests
    s = _flat_sim(17, [(30, 30, 38)])      # DESTROYED_SMALL, one box, origin at the cell centre
    bx = g.statics[38].boxes[0]
    check(s.check_collision_boxes(38, bx.x, bx.y - 100, bx.z - 100) != 0, 'x == x1 skips the y/z lower tests')
    check(s.check_collision_boxes(38, bx.x + 1, bx.y, bx.z - 100) != 0, 'y == y1 skips the z lower test')
    check(s.check_collision_boxes(38, bx.x + 1, bx.y + 1, bx.z - 1) == 0, 'z < z1 misses')
    check(s.check_collision_boxes(38, bx.x - 1, bx.y + 1, bx.z + 1) == 0, 'x < x1 misses')
    check(s.check_collision_boxes(38, bx.x2, bx.y + 1, bx.z + 1) == 0, 'x == x2 misses (strict upper)')
    check(s.check_collision(30 << 25, 30 << 25, 1 << 20) == 30 + (30 << 7), 'hit returns the grid ref')
    # grid ref 0 quirk: an object at (0,0) reads as "no collision" and skips the hill test
    s = _flat_sim(17, [(0, 0, 38)])
    s.h[0] = s.h[256] = s.h[257] = 60
    s.h[1] = 200                               # the hill rises towards +x: (1 << 22, 0) is under ground
    zb = 43 << 21
    check(s.find_height(1 << 22, 0) > zb + (1 << 20) and s.check_collision(1 << 22, 0, zb + (1 << 20)) == 0,
          'grid ref 0: a hit on the object at 0,0 returns 0 and skips the hill test')
    check(s.check_collision(1 << 22, 0, zb + g.statics[38].boxes[0].z2 + 1) == ~s.find_height(1 << 22, 0),
          'above its box: hill test, ~height')
    # hills: ~find_height
    s = _flat_sim(50)
    h = s.find_height(5 << 24, 5 << 24)
    check(h == 33 << 21 and s.check_collision(5 << 24, 5 << 24, 0) == ~h and s.check_collision(5 << 24, 5 << 24, h) == 0,
          'hill test returns NOT find_height when below ground')
    # find_height cross term counted twice (docs/07 quirk 6): a=b=d=0, c=8 -> 4 steps at the centre
    s = _flat_sim(17)
    s.h[(11 << 8) | 11] = 25
    check(s.find_height((10 << 24) + (1 << 23), (10 << 24) + (1 << 23)) == 4 << 21, 'find_height cross term x2')

    # --- chain timing: a LINK1 run explodes cell by cell, each one 'counter' = 2 + (r & 7) frames after it was
    #     queued by its exploding neighbour (debris switched off here so only the chain can kill the links)
    row = [(40 + k, 70, 20) for k in range(12)]
    s = _flat_sim(40, row)
    s.setup()
    s.add_bit = lambda *a: None
    queued = {}
    fr = [0]
    real_enf = s.explode_next_frame

    def enf(grid_ref):
        before = len(s.expl.active())
        real_enf(grid_ref)
        act = s.expl.active()
        if len(act) > before:
            queued[grid_ref] = (fr[0], act[-1].d.counter)
    s.explode_next_frame = enf
    died = {}
    for f in range(1, 140):
        fr[0] = f
        s.frame([(40 + (70 << 7), 255)] if f == 1 else [])
        for k in range(12):
            if (40 + k) not in died and s.poly[(70 << 7) | (40 + k)] == 0:
                died[40 + k] = f
    check(len(died) == 12 and len(queued) == 11, 'the whole run went (%d, %d queued)' % (len(died), len(queued)))
    gaps = [died[40 + k + 1] - died[40 + k] for k in range(11)]
    check(all(2 <= gp <= 9 for gp in gaps) and len(set(gaps)) > 2, 'chain gaps 2..9 frames: %s' % gaps)
    for k in range(1, 12):
        qf, ctr = queued[(70 << 7) | (40 + k)]
        check(qf == died[40 + k - 1] and died[40 + k] - qf == ctr, 'cell %d: queued at %d with counter %d, '
              'exploded at %d' % (40 + k, qf, ctr, died[40 + k]))

    # --- knock damage 32 + 4 * type: a bit owned by another cell lands in an object box
    for bt in (0, 5, 13):
        s = _flat_sim(17, [(20, 20, 13)])
        s.setup()
        hits0 = s.coll[(20 << 7) | 20]
        nd = s.bits.addtolist()
        b = nd.d
        b.x_pos, b.y_pos, b.z_pos = 20 << 25, 20 << 25, 30 << 21
        b.type, b.counter, b.who_owns_me = bt, 40, 5
        s.bit_update()
        check(s.coll[(20 << 7) | 20] == hits0 - (32 + 4 * bt) and not s.bits.active(),
              'knock damage 32 + 4*%d (hits %d -> %d), bit deleted' % (bt, hits0, s.coll[(20 << 7) | 20]))
        s = _flat_sim(17, [(20, 20, 13)])
        s.setup()
        nd = s.bits.addtolist()
        b = nd.d
        b.x_pos, b.y_pos, b.z_pos = 20 << 25, 20 << 25, 30 << 21
        b.type, b.counter, b.who_owns_me = bt, 40, 20 + (20 << 7)
        s.bit_update()
        check(s.coll[(20 << 7) | 20] == hits0, 'no knock from its own object')
    # --- dig 1 + type/2: a bit hitting the ground
    for bt in (0, 3, 14):
        s = _flat_sim(80)
        s.setup()
        nd = s.bits.addtolist()
        b = nd.d
        b.x_pos, b.y_pos, b.z_pos = 77 << 24, 99 << 24, 10 << 21
        b.type, b.counter, b.who_owns_me = bt, 40, 5
        d0 = s.rng.draws
        s.bit_update()
        check(s.h[(99 << 8) | 77] == 80 - (1 + (bt >> 1)), 'dig 1 + %d/2 -> %d' % (bt, s.h[(99 << 8) | 77]))
        check(s.rng.draws - d0 == 1 + 2 + 3 + (2 if (bt & 3) == 1 else 0), 'ground hit draws: dent 1, smoke 2, '
                                                                            'r_vel 3 (+2 trail smoke)')
        check(b.counter == 40 - 16 - 3 and b.z_vel > 0, 'bounce: counter -16 -3, z velocity up')

    # --- add_bit: 11 draws; full list reuses the weakest (counter + 2*type, first strictly smaller), keeps its place
    s = _flat_sim(17)
    s.setup()
    d0 = s.rng.draws
    s.add_bit(10 << 25, 10 << 25, 5 << 24, 0, 0, 0, 1, 0, 4, 10, 5, STYLE_NORMAL)
    check(s.rng.draws - d0 == 11, 'add_bit draws 11')
    for k in range(62):
        s.add_bit(10 << 25, 10 << 25, 5 << 24, 0, 0, 0, 1, 0, 4, 10, 5, STYLE_NORMAL)
    act = s.bits.active()
    check(len(act) == 63, 'bits list holds 63')
    for k, nd in enumerate(act):
        nd.d.counter, nd.d.type = 100, 0
    act[17].d.counter, act[17].d.type = 10, 3        # 16
    act[30].d.counter, act[30].d.type = 12, 2        # 16 too (not strictly smaller)
    act[40].d.counter, act[40].d.type = 20, 0        # 20
    s.add_bit(1, 2, 3 << 24, 0, 0, 0, 1, 0, 7, 10, 99, STYLE_NORMAL)
    act2 = s.bits.active()
    check([n.id for n in act2] == [n.id for n in act] and act2[17].d.who_owns_me == 99 and act2[17].d.type == 7,
          'reuse: first weakest, same list position')

    # --- mushroom draws: BIG 96 over 8 frames, SMALL 56 (one cloud at a time: two would overflow the 127 slots)
    for cloud, want in ((BIG_MUSHROOM_CLOUD, [6, 6, 6, 6, 18, 18, 18, 18, 0]),
                        (SMALL_MUSHROOM_CLOUD, [4, 4, 4, 4, 10, 10, 10, 10, 0])):
        s = _flat_sim(17)
        s.add_smoke(cloud)
        per = []
        for _ in range(9):
            d0 = s.rng.draws
            s.smoke_update()
            per.append(s.rng.draws - d0)
        check(per == want and not s.mushrooms(), 'mushroom draws per frame %s' % per)
    # smoke list: 127 slots; full -> the first live smoke with the lowest counter is reused (here: the cloud, 8)
    s = _flat_sim(17)
    s.add_smoke(BIG_MUSHROOM_CLOUD)
    while len(s.smokes.active()) < 127:
        s.add_smoke(MUSHROOM_SMOKE)                # counters 16..23
    check(len(s.smokes.active()) == 127, 'smoke list holds 127')
    d0 = s.rng.draws
    s.add_smoke(EXPLOSION_SMOKE)
    check(s.rng.draws - d0 == 2 and not s.mushrooms() and s.smokes.start.d.type == EXPLOSION_SMOKE,
          'full smoke list: the cloud (lowest counter) is evicted, in place')
    s = _flat_sim(17)
    s.add_smoke(BIG_MUSHROOM_CLOUD)
    while len(s.smokes.active()) < 126:
        s.add_smoke(MUSHROOM_SMOKE)
    d0 = s.rng.draws
    s.smoke_update()                               # 1 free slot: the cloud's 2nd smoke takes its own slot
    check(s.rng.draws - d0 == 3 and not s.mushrooms(), 'a cloud evicted by its own smoke stops at once (%d draws)'
          % (s.rng.draws - d0))

    # --- a tower with sections: T_OFFICE (13) -> section centred on group 1, 40 frames of life, then explode_ship
    s = _flat_sim(17, [(64, 64, 13)])
    s.setup()
    s.static_explode(64 + (64 << 7), 255)
    check(s.poly[(64 << 7) | 64] == 35 and s.coll[(64 << 7) | 64] == 50, 'T_OFFICE -> DESTROYED_MEDIUM, hits 50')
    secs = s.ships.active()
    check(len(secs) == 1 and secs[0].d.type == SECTION + 13 and secs[0].d.group_mask == GROUP_0 and
          secs[0].d.misc_counter == 1 and secs[0].d.shields == 40, 'one section, mask GROUP_0, centre group 1')
    life = 0
    while s.ships.active() and life < 100:
        s.frame()
        life += 1
    check(1 <= life <= 40, 'section dies within 40 frames (%d)' % life)
    s = _flat_sim(17, [(64, 64, 13)])
    s.setup()
    s.static_explode(64 + (64 << 7), 255)
    s.poly[(64 << 7) | 64] = 0                       # nothing to land on: it falls to the floor or times out
    n = 0
    while s.ships.active():
        s.frame()
        n += 1
    check(n <= 40, 'section life <= 40 frames (%d)' % n)

    # --- determinism of a whole scenario
    r1 = run_scenario('EARTH1_E_11E_11', 'chain')
    r2 = run_scenario('EARTH1_E_11E_11', 'chain')
    check(r1['vecs'] == r2['vecs'] and r1['deltas'] == r2['deltas'], 'deterministic')
    check(r1['sim'].destroyed >= 5, 'chain destroyed %d objects' % r1['sim'].destroyed)

    print('destr_sim self-tests passed (%d checks)' % n_ok)


# ------------------------------------------------------------------------------------------------------------------
# CLI


def _parse_scn(arg):
    if ':' in arg:
        m, scn = arg.split(':', 1)
    else:
        m, scn = MAPS[0], arg
    if scn not in SCENARIOS:
        sys.exit('unknown scenario %s (have %s)' % (scn, ', '.join(MAP_SCENARIOS.get(m, SCENARIOS))))
    return m, scn


def _cli_trace(argv):
    try:
        sys.stdout.reconfigure(newline='\n')
    except (AttributeError, ValueError):
        pass
    m, scn = _parse_scn(argv[0])
    lo, hi = int(argv[1]), int(argv[2])
    run_scenario(m, scn, trace=(lo, hi))


def _cli_list(argv):
    m = argv[0] if argv else MAPS[0]
    for scn in MAP_SCENARIOS[m]:
        res = run_scenario(m, scn)
        print('== %s %s frames=%d info=%s' % (m, scn, res['frames'], json.dumps(res['info'])))
        print('   inputs:', res['inputs'][:20], '...' if len(res['inputs']) > 20 else '')
        for v in res['vecs'][::max(1, len(res['vecs']) // 12)]:
            V = dict(zip(FRAME_FIELDS, v))
            print('   f%(frame)4d nb=%(nbits)2d ns=%(nships)d ne=%(nexpl)2d destroyed=%(destroyed)3d score=%(score)6d '
                  'fnv=%(fnv)08x' % V)


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    dent_sim.need_original()
    a = sys.argv[1:]
    if not a:
        _selftest()
    elif a[0] == '--make-fixtures':
        make_fixtures()
    elif a[0] == '--trace' and len(a) >= 4:
        _cli_trace(a[1:])
    elif a[0] == '--list':
        _cli_list(a[1:])
    else:
        print(__doc__.encode('ascii', 'replace').decode('ascii'))
        sys.exit(2)

# made with ❤ by idlebg.com
