"""Reference port of Star Fighter's (3DO, 1995) enemy fighters - the oracle for the ships that ground hangars launch
and for those that a mission file places (MissionFighters, phase 3a).

Written straight from the C / ARM sources in source/final_code/ (and the original data files), without looking at the JS
port. It opens the gate that tools/combat_sim.py keeps shut (hangar capacity 0 there) and flies the player with
tools/flight_sim.py; both keep their own scenarios and fixtures unchanged.

Ported here (file:line = source/final_code/):
  Ground_Control.c 121-184 the hangar branch of ground_update: launch from a runway or a south launch hangar
  Ship_Control.c   1606-1773 add_ship's type rule for enemy fighters; ship_control itself is flight_sim's
  Ship_Command.c   32-128  small_ship_command_update: taxi turn, taxi, take-off climb, then the attack AI for good
  test_prog.c      34-580  new_fighter_control, attack mode against a small ship: the attack AI
  Maths_Stuff.s    381-413 oppo_rotate_node_from_c
  SF_War.c         38-68 pleb_special_data, 274-497 war_updatemissionships .. war_updateship_attack (the fire rolls),
                   863-891 war_settoattack, 973-1081 ship_setmultipletargets
  Collision_Update.c 345-439 small_ship_collision, ship against ship
  Weapons.c        428-540 mine_control, add_mine
  Explosion.c      322-326 the score of a fighter;  SF_Control.c 253-256 status.enemy_aircount
  Draw_Frame.c     29-391  the camera (chase, cockpit, the tracking camera after a crash);  Draw_Land.c 144-290 can_see
and for the ships of a mission file:
  SF_War.c         104-270 war_addmissionships, 355-390 war_updatemissionship, 504-859 formation, flight path, ships that were
                   shot at, 895-969 ship_settoflightpoint, war_update_multipleattackrequests, 1166-1212 the distance check
  test_prog.c      584-789 new_flight_path_control, 793-1053 new_formation_control, 437-452 the attack on a big ship
  Ship_Control.c   1132-1594 big_ship_control, its launches included, 800-848 satellite_control, 895-1122 car_control;  Collision.s 569-606
                   big_ship_collision_check
  Collision_Update.c 108-111, 273-281, 381-445 lasers, missiles and ships against a big ship;  SF_Control.c 165-345 the kill flags
and for the battle that the game plays by itself (DemoBattle, mission D/2 as a whole):
  Star3000.c       1222-1340 game_demo: which ship the camera watches, how, for how long;  SF_War.c 129-190 the friend's fighters
  SF_War.c         395-497 the friend's half of war_updateship_attack;  SF_Control.c 199-221 mission 16: a lost fighter comes back
  Draw_Frame.c     29-391  tracking and fly-by camera for every ship, the shake, and can_see from there

CHECKED AGAINST THE ORIGINAL'S MACHINE CODE. tools/arm_referee.py runs the compiled object files that came with the
sources: every scenario below gives the same ships (all fields), random numbers, maps, lasers, score and lives in every
frame, and the same camera and can_see from draw_frame.

SIMPLIFICATIONS. A free flight ('EARTH2_M_21M_21') has none of the mission's ships: the only ship on the other side is the
player. A mission ('T/10') has its fighters, its satellites and vehicles, its big ships that attack or keep to a path; big ships
in formation are left out (as in the demo), and so are the ground targets, the end of the mission and, but for START_DOCKED, the start in
the mothership. The oracle raises NotImplementedError if a scenario needs one of these. The battle leaves nothing out.

SLOT REUSE (the guard). The C keeps raw pointers. A missile whose target died goes on reading that list slot; when a new
ship, crystal or missile takes the slot, the missile chases that instead. A laser or missile whose owner's slot was
taken over cannot hit the newcomer, and who is hit by it takes the newcomer for the one that shot. Code that holds object
references does not do this. The oracle follows the C and
notes every frame in which it matters (Runner.stale_frames); --make-fixtures refuses such a scenario.

FIXTURES tests/fixtures/fighters_<MAP>.json and fighters_<level><number>.json (missions: T3, E10 ..), format in FORMAT and
MISSION_FORMAT below (it is stored in each file).

    python tools/fighter_sim.py                             # self-tests
    python tools/fighter_sim.py --make-fixtures [MAP ...]   # writes tests/fixtures/fighters_*.json (parallel)
    python tools/fighter_sim.py --make-fixtures battles     # writes tests/fixtures/battle_D2.json only
    python tools/fighter_sim.py --trace MAP:SCENARIO FROM TO   # full state per frame, fighters and camera included
    python tools/fighter_sim.py --list                      # scenarios, coverage, what happened when

made with ❤ by idlebg.com
"""
import json, os, struct, sys, zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import combat_sim as C  # noqa: E402
import destr_sim as D  # noqa: E402
import flight_sim as F  # noqa: E402
from combat_sim import (Perf, addr, target_finder, find_rotation, node_x, PLAYER_ADDR, WEAPON_NOTHING, W_LASER, W_ATG, W_ATA,  # noqa: E402
                        W_MEGA, W_BEAM, W_MULTI, W_MINE, W_ECM, SDB_SIDE_ENEMY, SDB_SIDE_FRIEND, MINE, AIR_TO_AIR,
                        STATUS_CRASHED, STATUS_GAMEOVERWAIT)
from dent_sim import XorShift32, fnv1a  # noqa: E402
from destr_sim import (s32, asr, cdiv, M32, ROT_LIMIT, COS, SIN, PLAYERS_SHIP, SMALL_SHIP, BIG_SHIP, BONUS,  # noqa: E402
                       CAR, SATELLITE, WEAPON, PARACHUTE_NO_EXPLODE, SPACE_GFX)
from flight_sim import HALF, FULL, wrap_delta  # noqa: E402

ROOT, FIXDIR, FINAL = D.ROOT, D.FIXDIR, D.FINAL

# Ship_Struct.h:45-70
COMMAND_TAXI_TURN, COMMAND_TAXI_TAKEOFF, COMMAND_TAKEOFF_CLIMB, COMMAND_BIGSHIP_LAUNCH = 1, 2, 3, 4
COMMAND_FLIGHT_PATH, COMMAND_FIXED_FORMATION, COMMAND_ENTER_FORMATION = 12, 13, 15
COMMAND_ATTACK_FAR, COMMAND_ATTACK, COMMAND_ATTACK_RUN_AWAY = 17, 19, 20
MODE_ATTACK, MODE_FLIGHTPATH, MODE_FORMATION = 0, 1, 2                          # SF_War.h: control_mode
COUNTER_TAXI_TURN = COUNTER_TAXI_TAKEOFF = COUNTER_TAKEOFF_CLIMB = 32
AI_RATING = 197                                     # Ship_Command.c:44, 108, 123: attacker_rating = the attack AI flies
SHIP_SOUTH_LAUNCH, SHIP_RUNWAY_TAKEOFF = 0, 1       # Graphic_Struct.h:149-150
WAR_SR_AREA = 127 << 24                             # SF_War.h:24
PLEB = 'pleb'                                       # &pleb_special_data (SF_War.c:38-68): one block for all of them
SIDE = {'player': SDB_SIDE_FRIEND, PLEB: SDB_SIDE_ENEMY}


def side_of(sdb):
    return SIDE[sdb] if isinstance(sdb, str) else sdb.side


CELL = 1 << 24


def absd(d):
    """if (d < 0) d = -d: exactly 128 cells stay -2147483648, which is "nearer" than any limit (docs/07 quirk 63)"""
    return s32(abs(d))


class FighterPerf(Perf):
    """mission.performances[i] (SF_Mission.h:110-137): 19 longs"""
    __slots__ = ('laser_rate', 'missile_rate', 'launch_rate')

    def __init__(self, w, name):
        super().__init__((w[0], w[1], w[2], w[3:16]), name)
        self.laser_rate, self.missile_rate, self.launch_rate = w[16:19]

    def words(self):
        return super().words() + [self.laser_rate, self.missile_rate, self.launch_rate]


def mission_bytes(mid):
    with open(os.path.join(C.RES, 'Missions', mid.split('/')[0], 'MISS_' + mid.split('/')[1]), 'rb') as fh:
        return fh.read()


def oppo_rotate(x, y, z, x_rot, y_rot, z_rot):
    """Maths_Stuff.s:381-413 oppo_rotate_node_from_c: rotate_node_from_c's three turns in the opposite order"""
    x, y, z = asr(x, 12), asr(y, 12), asr(z, 12)
    x, y = D._rot_pair(x, y, asr(x_rot, 10))
    y, z = D._rot_pair(y, z, asr(y_rot, 10))
    x, z = D._rot_pair(x, z, s32(1024 - asr(z_rot, 10)))
    return s32(x << 12), s32(-s32(y << 12)), s32(z << 12)


def clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


# ------------------------------------------------------------------------------------------------------------------
# the camera (Draw_Frame.c) and can_see (Draw_Land.c)

CHASE, COCKPIT = 'chase', 'cockpit'                 # CAMERA_NORMAL, CAMERA_INTERNAL


class Camera:
    """draw_frame's camera position. Star3000.c:655-665 picks camera 1 (the player's view, zoom 1100: SF_Control.c:50-55),
    or camera 0 while the player is dead: CAMERA_TRACKING since the death (SF_Control.c:320)."""

    def __init__(self, sim):
        self.sim = sim
        self.x = self.y = self.z = 0
        self.view = CHASE
        self.lost, self.lost_rot = None, 0          # camera[0].x_pos .. while its counter2 is set (nobody counts that down), dead_cam_rot
        self.engine_zoom = 0                        # the statics of Draw_Frame.c:33-41
        self.seen_last_frame = False                # ship_viewed_last_frame == the player
        self.last_x_rot = 0                         # ship_viewed_last_frame_x_rot
        self.viewed = False                         # ship_being_viewed == the player (cockpit only)
        self.size = s32((1 << 22) + sim.gr.ships[0].raw[0]) >> 12       # Draw_Frame.c:43 (clip_size)

    def draw_frame(self):
        sim, p = self.sim, self.sim.player
        ground = sim.which_set != SPACE_GFX
        if sim.status == STATUS_GAMEOVERWAIT and self.lost:             # 289-297: around the place of who had to survive
            self.seen_last_frame = self.viewed = False
            self.lost_rot = (self.lost_rot + 16) & 1023
            x, y, z = self.lost
            self.x, self.y, self.z = s32(x + (COS(self.lost_rot) << 15)), s32(y + (SIN(self.lost_rot) << 15)), s32(z + (8 << 24))
            if ground:
                self.z = max(self.z, s32(s32(sim.find_ground_height(self.x & M32, self.y & M32)) + (1 << 24)))
            sim.count('camera_lost')
        elif sim.status in (STATUS_CRASHED, STATUS_GAMEOVERWAIT):       # Star3000.c:655
            self.seen_last_frame = False                                # Draw_Frame.c:202
            self.x = s32((asr(p.x_pos, 28) << 28) + (1 << 27))          # 218-220
            self.y = s32((asr(p.y_pos, 28) << 28) + (1 << 27))
            self.z = s32((asr(p.z_pos, 28) << 28) + (1 << 27))
            if ground:                                                  # 301-306
                g = s32(sim.find_ground_height(self.x & M32, self.y & M32))
                if self.z < s32(g + (1 << 24)):
                    self.z = s32(g + (1 << 24))
            self.viewed = False
            sim.count('camera_tracking')
        elif sim.docked_view() is not None:                             # Draw_Frame.c:53-58, 269-287, 301-306
            m = sim.docked_view()
            self.seen_last_frame = self.viewed = False
            self.x, self.y, self.z = self.at(m, 0, 7 << 21, 5 << 20, m.x_rot, m.y_rot, m.z_rot)
            if ground:
                g = s32(sim.find_ground_height(self.x & M32, self.y & M32))
                self.z = max(self.z, s32(g + (1 << 24)))
            sim.count('camera_docked')
        else:
            if self.view == CHASE:
                self.chase(p)
            if ground:                                                  # 337-345
                g = s32(sim.find_ground_height(self.x & M32, self.y & M32))
                if self.z < s32(g + (1 << 21)):
                    self.z = s32(g + (1 << 21))
                    sim.count('camera_ground')
            self.viewed = self.view == COCKPIT
            if self.viewed:                                             # 363-383
                self.x, self.y, self.z = self.at(p, 0, 0, 1 << 20, p.x_rot, p.y_rot, p.z_rot)
                self.seen_last_frame = False
                sim.count('camera_cockpit')
        self.engine_zoom += asr(p.thrust_control, 6)                    # 389-391
        self.engine_zoom -= asr(self.engine_zoom, 4)
        self.near_by_ships()

    def at(self, p, x, y, z, xr, yr, zr):
        flags = self.sim.flags
        x, y, z = self.sim.rotate_node(x, y, z, xr, yr, zr)
        self.sim.flags = flags                      # the draw pass is not part of the player's flight
        return s32(p.x_pos + x), s32(p.y_pos + y), s32(p.z_pos + z)

    def chase(self, p):
        """Draw_Frame.c:69-192, the player's ship, the camera's own rotations 0"""
        cy = p.y_rot & ROT_LIMIT                                        # 78-85
        if cy > HALF:
            cy -= FULL
        cy = asr(s32(cy * COS(0)), 12) & ROT_LIMIT
        zr = asr(p.z_rot, 10)
        back = asr(s32(1100 * self.size), 10)
        x = asr(s32(p.y_control * SIN(zr)), 1)                          # 91-99
        y = s32(-(back + self.engine_zoom) << 12)
        z = s32(s32(asr(back, 2) * COS(0)) + asr(s32(p.y_control * COS(zr)), 3))
        cx = (512 + asr(p.x_rot, 10)) & 1023                            # 131-132
        cy = asr(cy, 10)
        if self.seen_last_frame:                                        # 134-160
            t = cx - self.last_x_rot
            if t > 512:
                t -= 1024
            if t < -512:
                t += 1024
            if t > 32:
                t -= asr(t - 32, 1)
                if t > 48:
                    t -= asr(t - 48, 1)
                if t > 64:
                    t = 64
                self.sim.count('camera_turn_limited')
            if t < -32:
                t -= asr(t + 32, 1)
                if t < -48:
                    t -= asr(t + 48, 1)
                if t < -64:
                    t = -64
            cx = (self.last_x_rot + t) & 1023
        self.last_x_rot = cx
        self.x, self.y, self.z = self.at(p, x, y, z, ((cx - 512) << 10) & ROT_LIMIT, cy << 10, 0)     # 166-176
        self.seen_last_frame = True                                     # 192

    def near_by_ships(self):
        """Draw_Land.c:144-290: can_see for the next frame. Only ship_control reads it, so only small ships and the
        player are kept here. Cloaking is off for both SDBs."""
        k = self.sim.ships.start
        while k.status == 1:
            s = k.d
            small, big = (s.type >> 4) == SMALL_SHIP, (s.type >> 4) == BIG_SHIP
            if (small or big) and not isinstance(s.special_data, str) and s.special_data.cloak != 0 and s32(s.who_hit_me) <= 0:
                s.can_see = 1                       # 160-172, 283-289: a cloaked ship's range is 0, and then the flag is set
            elif small or big or (k is self.sim.pnode and not self.viewed):
                r = (1 << 30) if small or big else (1 << 29)
                d = [s32(s.x_pos - self.x), s32(s.y_pos - self.y), s32(s.z_pos - self.z)]
                see = 1 if all(-r < v < r for v in d) else 0
                if see and small and max(abs(v) for v in d) > (r >> 1):
                    see = 0
                s.can_see = see
                if small:
                    self.sim.count('can_see_%d' % see)
            k = k.next


# ------------------------------------------------------------------------------------------------------------------
# the simulation


class Fighters(F.Flight):
    """flight_sim's frame with the hangars open"""

    def __init__(self, mapname):
        super().__init__(mapname)
        b = mission_bytes(self.mission['id'])
        self.hangar_capacity = b[32]                                    # SF_Mission.h: hangar_capacity
        self.ground_ship_type = b[35]                                   # shiplaunchtype_ground (Setup_Tables.c:86)
        self.performances = [FighterPerf(struct.unpack_from('>19i', b, 44 + 76 * i), 'mission%d' % i) for i in range(4)]
        self.pleb_target = 0                                            # pleb_special_data.command_address
        self.enemy_aircount = 0                                         # status.enemy_aircount
        self.camera = Camera(self)
        self.multi_gen = {}                                             # the guard: gen[target], [target2], [target3] of a search
        self.owner_gen = {}                                             # the guard: gen[owner] when a missile left
        self.laser_gen = {}
        self.hit_gen = {}                                               # the guard: (ship, who_hit_me) -> gen[who_hit_me] when the shot was fired
        self.sides = {}                                                 # the guard: (slot, gen) -> its side
        self.stale = 0
        self.events = []

    def docked_view(self):
        """the ship the player is docked in: the camera is there"""
        return None

    def event(self, *a):
        self.events.append([self.frame_no + 1] + list(a))

    # ---------------------------------------------------------------- Ship_Control.c
    def add_ship(self, x_pos, y_pos, z_pos, x_rot, type_, sdb, perf):
        if sdb is not None and (type_ >> 4) == SMALL_SHIP and side_of(sdb) == SDB_SIDE_ENEMY and type_ == (SMALL_SHIP << 4) + 3:
            type_ = (SMALL_SHIP << 4) + (self.rand() & 1) + (self.rand() & 1)       # 1627-1642 (type 3 is a friend's)
        n = super().add_ship(x_pos, y_pos, z_pos, x_rot, type_, sdb, perf)
        if n is not None and sdb is not None:
            self.sides[addr(n), self.gen[addr(n)]] = side_of(sdb)
        return n

    # ---------------------------------------------------------------- Ground_Control.c
    def hangar_launch(self, f, t, x_grid, y_grid):
        """Ground_Control.c:121-184, after the roll, the cooldown and the capacity test"""
        self.coll[(y_grid << 7) | ((x_grid + 1) & 127)] -= 1            # 124
        sd = self.gr.statics[t].ship_data                               # 126
        if sd is None:
            raise NotImplementedError('hangar type %d without ship_data: the C reads a NULL pointer (Q3)' % t)
        kind, sx, sy, sz = sd
        x_pos, y_pos = s32(x_grid << 25), s32(y_grid << 25)             # 15-18 FIND_OBJECT_POSITION
        z_pos = s32((self.h[((y_grid << 1) << 8) | (x_grid << 1)] - 17) << 21)
        if kind in (SHIP_RUNWAY_TAKEOFF, SHIP_SOUTH_LAUNCH):            # 129-155, 158-178
            runway = kind == SHIP_RUNWAY_TAKEOFF
            n = self.add_ship(s32(x_pos - sx), s32(y_pos - sy), s32(z_pos + sz), HALF if runway else 0,
                              (SMALL_SHIP << 4) + self.ground_ship_type, PLEB,
                              self.performances[self.ground_ship_type + 1])
            if n is not None:
                n.d.who_owns_me = f
                n.d.command, n.d.command_counter = (COMMAND_TAXI_TURN, COUNTER_TAXI_TURN) if runway else \
                    (COMMAND_TAKEOFF_CLIMB, COUNTER_TAKEOFF_CLIMB)
                self.war_settoattack(n, PLAYER_ADDR)
                self.count('launch_runway' if runway else 'launch_south')
                self.event('launch', f, n.d.type, n.d.command)
            else:
                self.count('launch_list_full')
        self.hangar_counter = 64                                        # 181: also when the list was full

    # ---------------------------------------------------------------- Update_Frame.c:648-650
    def small_ship_update(self, n):
        self.ship_control(n)

    # ---------------------------------------------------------------- Ship_Command.c
    def small_ship_command_update(self, n):
        """Ship_Command.c:32-128"""
        s = n.d
        if s.attacker_rating == AI_RATING:                              # 44-48
            self.new_fighter_control(n)
            return
        s.command_counter -= 1                                          # 53
        c = s.command
        self.count('command_%d_frames' % c)
        if c == COMMAND_TAXI_TURN:                                      # 58-72
            s.x_rot = (s.x_rot + (256 // COUNTER_TAXI_TURN) * 1024) & ROT_LIMIT
            s.fire_request = WEAPON_NOTHING
            if s.command_counter <= 0:
                s.command, s.command_counter = COMMAND_TAXI_TAKEOFF, COUNTER_TAXI_TAKEOFF >> 1
                self.count('taxi_turn_done')
        elif c == COMMAND_TAXI_TAKEOFF:                                 # 74-90
            s.thrust_control = 512
            s.fire_request = WEAPON_NOTHING
            s.y_control = 64
            if s.command_counter <= 0:
                s.command, s.command_counter = COMMAND_TAKEOFF_CLIMB, COUNTER_TAKEOFF_CLIMB
                self.count('taxi_takeoff_done')
        elif c == COMMAND_TAKEOFF_CLIMB:                                # 92-115
            s.thrust_control = 1024
            s.y_control = 160
            s.fire_request = WEAPON_NOTHING
            if s.command_counter <= 0:
                s.who_owns_me = addr(n)
                s.command, s.command_counter = COMMAND_ATTACK, 512
                s.attacker_rating = AI_RATING
                self.count('takeoff_climb_done')
                self.event('attack', s.type)
        elif c == COMMAND_BIGSHIP_LAUNCH:                               # 117-122
            raise NotImplementedError('COMMAND_BIGSHIP_LAUNCH: no big ships here')
        else:                                                           # 124-125
            s.attacker_rating = AI_RATING

    # ---------------------------------------------------------------- test_prog.c
    def table_cos(self, r):
        """cosine_table[angle >> 10] for an angle that may be negative (y_dir after a DAMAGE_VERY_BAD frame, y_rot after
        a wobble): the words in front of the table as in flight_sim (OOT_COSINE), refused further out"""
        i = asr(r, 10)
        if i >= 0:
            return COS(i)
        v = F.OOT_COSINE.get(i)
        self.count('oot_aim_read')
        if v is None:
            raise IndexError('new_fighter_control reads cosine_table[%d]: live explosion data, change the scenario' % i)
        return v

    def new_fighter_control(self, n):
        """test_prog.c:34-580, SDB_MODE_ATTACK, the target a small ship"""
        s = n.d
        mode = self.mode_of(s)                                          # 58-78
        if mode == MODE_FLIGHTPATH:
            self.new_flight_path_control(n)
            return
        if mode == MODE_FORMATION:
            self.new_formation_control(n)
            s.command = COMMAND_ENTER_FORMATION
            return
        t = self.by_addr[self.command_of(s)].d                          # 56: special_data->command_address
        rnd = self.rand
        s.who_owns_me = addr(n)                                         # 86
        s.goto_x, s.goto_y, s.goto_z = t.x_pos, t.y_pos, t.z_pos        # 88-90
        xd, yd, zd = (absd(s32(a - b)) for a, b in ((s.x_pos, s.goto_x), (s.y_pos, s.goto_y), (s.z_pos, s.goto_z)))
        dist = max(xd, yd, zd)                                          # 92-111 (s32: an exact -2^31 cannot happen)
        s.aim_counter -= 1                                              # 113-128
        if s.aim_counter < 0:
            # `if (arm_random()&3 == 0)` is `arm_random() & (3 == 0)`, always 0: the else branch always runs. The original
            # compiler folded the test away, call included (test_prog.c.o, new_fighter_control + 0xcc..0xf0): no draw.
            s.aim_counter = 256 + (rnd() & 511)
            s.aim_x_vel = 256 + (rnd() & 255)
            self.count('ai_aim_reset')

        hill = False                                                    # 131-187 avoid hills
        gx = gy = gz = 0
        if -(16 << 24) < s.z_pos < (40 << 24) and self.which_set != SPACE_GFX:
            i = asr(s.x_rot, 10)
            for loop in range(4):
                gx = s32(s.x_pos - s32(SIN(i) << (12 + loop)))
                gy = s32(s.y_pos - s32(COS(i) << (12 + loop)))
                h = s32(self.find_ground_height(gx & M32, gy & M32))
                if h > s32(s32(s.z_pos + s32(s.z_vel << (2 + loop))) - (1 << (23 + loop))):
                    gz = s32(h + (1 << (23 + loop)))
                    s.aim_counter = 10
                    s.aim_x_vel = 512
                    hill = True
                    self.count('ai_avoid_hill_%d' % loop)
                    break
        run_away = s.command == COMMAND_ATTACK_RUN_AWAY
        # 191-231 the aim point relative to the fighter
        if hill:
            ax, ay, az = gx, gy, gz
            nx, ny, nz = asr(s32(s.x_pos - gx), 6), asr(s32(s.y_pos - gy), 6), asr(s32(gz - s.z_pos), 6)
        elif run_away:
            ax, ay, az = s.aim_goto_x, s.aim_goto_y, s.aim_goto_z
            nx, ny, nz = asr(s32(s.x_pos - ax), 6), asr(s32(s.y_pos - ay), 6), asr(s32(az - s.z_pos), 6)
        else:
            ax, ay, az = s.goto_x, s.goto_y, s.goto_z
            d = asr(dist, 12)                                           # lead: the product wraps at 32 bits
            for v in (t.x_vel, t.y_vel, t.z_vel):
                if s32(d * v) != d * v:
                    self.count('ai_lead_wrap')
            nx = asr(s32(s.x_pos - s32(ax + asr(s32(d * t.x_vel), 14))), 6)
            ny = asr(s32(s.y_pos - s32(ay + asr(s32(d * t.y_vel), 14))), 6)
            nz = asr(s32(s32(az + asr(s32(d * t.z_vel), 14)) - s.z_pos), 6)
        nx, ny, nz = oppo_rotate(nx, ny, nz, s.x_rot, (FULL - s.y_rot) & ROT_LIMIT, s.z_rot)     # 233-237
        div = abs(-asr(ny, 10) - 1)                                     # 239-241
        if div == 0:
            div = 1
        xr, yr, _ = target_finder(s.x_pos, s.y_pos, s.z_pos, ax, ay, az)                          # 243-287
        x_aim = wrap_delta(s32(xr - s.x_rot))                           # 290-295
        y_aim = wrap_delta(s32(yr - s.y_rot))
        roll = -x_aim                                                   # 298-302
        if roll > 256 * 1024:
            roll -= HALF
        if roll < -256 * 1024:
            roll += HALF
        roll &= ROT_LIMIT
        aim = max(abs(x_aim), abs(y_aim))                               # 305-314

        q = -cdiv(nx, div)                                              # 317-329 yaw
        s.z_control = q if -128 < q < 128 else s32(s.z_control + clamp(s32(q - s.z_control), -128, 128))
        z_roll = s32(s.z_rot - roll)                                    # 333-337 bank
        if z_roll > HALF:
            z_roll -= FULL
        if z_roll < -HALF:
            z_roll += FULL
        s.x_control = -asr(z_roll, 8)
        if ny > 0:                                                      # 342-369 climb: the target is behind
            s.y_control += 32 if nz > 0 else -32
            self.count('ai_target_behind_up' if nz > 0 else 'ai_target_behind_down')
        else:
            q = cdiv(nz, div)
            s.y_control = q if -128 < q < 128 else s32(s.y_control + clamp(s32(q - s.y_control), -128, 128))
        s.x_control = clamp(s.x_control, -1024, 1024)                   # 374-375 (376-424: a value nobody uses)
        lim = s.aim_x_vel                                               # 405-431
        s.y_control = clamp(s.y_control, -lim, lim)
        s.z_control = clamp(s.z_control, -lim, lim)

        max_speed, min_speed = 2048, 0                                  # 44-45
        big = (t.type >> 4) == BIG_SHIP
        if not run_away and big:                                        # 437-452: nothing is noted about the way out
            if dist < (8 << 24):
                s.command = COMMAND_ATTACK_RUN_AWAY
                s.command_counter = 128 + (rnd() & 127)
                s.aim_counter = s.command_counter
                s.aim_x_vel = 1024
                self.count('ai_run_away_big')
            dist = max(0, dist - (6 << 24))
        elif not run_away:                                              # 433-506
            if dist < (4 << 24):
                s.command = COMMAND_ATTACK_RUN_AWAY
                s.command_counter = 128 + (rnd() & 127)
                s.aim_counter = s.command_counter
                s.aim_x_vel = 1024
                s.aim_x_rot, s.aim_y_rot = s.x_rot, s.y_rot             # y_rot unmasked, see table_cos
                s.aim_z_rot = (rnd() & 2047) - 1024
                if s.z_pos > (34 << 24) or s.z_pos < -(34 << 24):
                    up = (rnd() & 1) == 0
                    self.count('ai_run_away_high_%s' % ('up' if up else 'down'))
                else:
                    up = s.z_pos > 0
                    self.count('ai_run_away_low_%s' % ('up' if up else 'down'))
                s.aim_goto_z = s32(t.z_pos + ((4 << 24) if up else -(4 << 24)))
                self.event('run_away', s.type)
            dist = max(0, dist - (5 << 24))                             # 503-504

        if s.command == COMMAND_ATTACK_RUN_AWAY:                        # 509-567
            s.command_counter -= 1
            if s.command_counter < 0:
                s.command = COMMAND_ATTACK
                self.count('ai_run_away_timeout')
            if dist < (4 << 24):
                xi = asr(s.x_dir, 10)
                c = self.table_cos(s.y_dir)
                s.aim_goto_x = s32(t.x_pos - s32(s32(SIN(xi) * c) << 3))
                s.aim_goto_y = s32(t.y_pos - s32(s32(COS(xi) * c) << 3))
                min_speed = 1 << 20
                self.count('ai_run_away_close')
            else:
                xi = asr(s.aim_x_rot, 10)
                c = self.table_cos(s.aim_y_rot)
                s.aim_goto_x = s32(t.x_pos - s32(s32(SIN(xi) * c) << 6))
                s.aim_goto_y = s32(t.y_pos - s32(s32(COS(xi) * c) << 6))
                s.aim_goto_z = s32(t.z_pos + s32(SIN(asr(s.aim_y_rot, 10)) << 18))
                w = ((s.command_counter & 63) - 32) << 6
                s.aim_x_rot = s32(s.aim_z_rot + s.aim_x_rot + w) & ROT_LIMIT
                s.aim_y_rot = s32(s.aim_y_rot - asr(w, 1)) & ROT_LIMIT
                if s.aim_y_rot > HALF:
                    s.aim_y_rot -= FULL
                s.aim_y_rot = (s.aim_y_rot - asr(s.aim_y_rot, 4)) & ROT_LIMIT
                if dist < (8 << 24):
                    min_speed = s32(asr(t.speed, 4) + t.speed)
                    self.count('ai_run_away_near')
                else:
                    min_speed = t.speed
                    self.count('ai_run_away_far')
                max_speed = s32(min_speed + 64)
                if dist > (24 << 24):
                    s.command = COMMAND_ATTACK
                    self.count('ai_run_away_distance')
            if s.command == COMMAND_ATTACK:
                self.event('back_to_attack', s.type)

        if dist > (32 << 24):                                           # 578
            min_speed = 1024 + 256
        if min_speed > max_speed:                                       # 580
            max_speed = min_speed
        if s.speed > max_speed:                                         # 583-631
            up, why = False, 'too_fast'
        elif s.speed < min_speed:
            up, why = True, 'too_slow'
        elif dist > (64 << 24):
            up, why = True, 'far'
        elif dist > (32 << 24):
            up = not s.speed > asr(t.speed, 1)
            why = 'middle_slow' if up else 'middle_fast'
        else:
            up = not s32(asr(dist, 16) - s.speed) < 0
            why = 'near_slow' if up else 'near_fast'
        self.count('ai_thrust_' + why)
        s.thrust_control = clamp(s32(s.thrust_control + (128 if up else -128)), 0, 1024)         # 634-635

        if s.fire_request != WEAPON_NOTHING:                            # 639-660
            why = None
            if s.command == COMMAND_ATTACK_RUN_AWAY:
                why = 'run_away'
            elif dist > ((48 if big else 32) << 24):
                why = 'range_big' if big else 'range'
            elif aim > ((64 if big else 32) << 10):
                why = 'aim_big' if big else 'aim'
            if why:
                s.fire_request = WEAPON_NOTHING
                self.count('ai_hold_fire_' + why)

    def mode_of(self, s):
        return MODE_ATTACK if s.special_data == PLEB else s.special_data.mode

    def command_of(self, s):
        """special_data->command_address"""
        return self.pleb_target if s.special_data == PLEB else s.special_data.command

    def _fly_to(self, n, nx, ny, nz, roll):
        """what new_flight_path_control (test_prog.c:712-757) and new_formation_control (978-1032) have in common"""
        s = n.d
        nx, ny, nz = oppo_rotate(nx, ny, nz, s.x_rot, (FULL - s.y_rot) & ROT_LIMIT, s.z_rot)
        div = abs(-asr(ny, 10) - 1)
        if div == 0:
            div = 1
        s.z_control = clamp(-cdiv(nx, div), -1024, 1024)
        z_roll = s32(s.z_rot - roll)
        if z_roll > HALF:
            z_roll -= FULL
        if z_roll < -HALF:
            z_roll += FULL
        s.x_control = clamp(-asr(z_roll, 8), -1024, 1024)
        s.y_control = (1024 if nz > 0 else -1024) if ny > 0 else clamp(cdiv(nz, div), -1024, 1024)
        self.count('fly_to_behind' if ny > 0 else 'fly_to_ahead')

    def _max_dist(self, s):
        return max(absd(s32(a - b)) for a, b in ((s.x_pos, s.goto_x), (s.y_pos, s.goto_y), (s.z_pos, s.goto_z)))

    def new_flight_path_control(self, n):
        """test_prog.c:584-789"""
        s = n.d
        dist = self._max_dist(s)                                        # 608-630
        xr, _yr, _ = target_finder(s.x_pos, s.y_pos, s.z_pos, s.goto_x, s.goto_y, s.goto_z)       # 656-676
        roll = -wrap_delta(s32(xr - s.x_rot))
        if roll > 256 * 1024:
            roll -= HALF
        if roll < -256 * 1024:
            roll += HALF
        self._fly_to(n, asr(s32(s.x_pos - s.goto_x), 6), asr(s32(s.y_pos - s.goto_y), 6), asr(s32(s.goto_z - s.z_pos), 6),
                     roll & ROT_LIMIT)
        up = dist > (32 << 24) or not s32(asr(dist, 16) - s.speed) < 0  # 762-783
        s.thrust_control = min(s32(s.thrust_control + 128), 1024) if up else max(s32(s.thrust_control - 128), 0)
        self.count('path_thrust_%s' % ('up' if up else 'down'))
        if s.speed > 1024 + 256:                                        # 785
            s.thrust_control -= 256
            self.count('path_too_fast')

    def new_formation_control(self, n):
        """test_prog.c:793-1053"""
        s, sd = n.d, n.d.special_data
        t = self.by_addr[sd.command].d
        docked = (t.type >> 4) == PLAYERS_SHIP and self.dock_status != DOCKING_OUT                 # it keeps further back
        if docked:
            self.count('formation_docked')
        if s.command == COMMAND_FIXED_FORMATION and sd.point != 255:    # 826-854: straight into its place
            x, y, z = self.rotate_node(sd.offset[0], s32(-(sd.offset[1] + ((4 if docked else 1) << 24))), sd.offset[2],
                                       t.x_rot, t.y_rot, t.z_rot)
            s.x_pos, s.y_pos, s.z_pos = s32(t.x_pos + x), s32(t.y_pos + y), s32(t.z_pos + z)
            self.count('formation_fixed')
        s.command = COMMAND_ENTER_FORMATION                             # 859
        s.who_owns_me = sd.command                                      # 861: it cannot hit its leader
        self.owner_gen[addr(n)] = sd.command_gen
        x, y, z = self.rotate_node(sd.offset[0], s32(-(sd.offset[1] + ((2 if docked else -1) << 24))), sd.offset[2],
                                   t.x_rot, t.y_rot, t.z_rot)
        s.goto_x, s.goto_y, s.goto_z = s32(t.x_pos + x), s32(t.y_pos + y), s32(t.z_pos + z)
        dist = self._max_dist(s)
        s.aim_counter -= 1                                              # 921-945: (the rates found here are not used)
        if s.aim_counter < 0:
            s.aim_goto_x, s.aim_goto_y, s.aim_goto_z = s.goto_x, s.goto_y, s.goto_z
            s.aim_counter = 7
        s.aim_x_vel, s.aim_y_vel, s.aim_z_vel = 1024, 0, 0              # 947-949
        xr, yr, _ = target_finder(s.x_pos, s.y_pos, s.z_pos, s.goto_x, s.goto_y, s.goto_z)
        aim = max(abs(wrap_delta(s32(xr - s.x_rot))), abs(wrap_delta(s32(yr - s.y_rot))))
        self._fly_to(n, asr(s32(s.x_pos - s32(s.goto_x + 1024)), 6), asr(s32(s.y_pos - s.goto_y), 6),
                     asr(s32(s.goto_z - s.z_pos), 6), t.z_rot)
        dist = max(0, dist - (1 << 24))                                 # 1034-1035
        if dist > (32 << 24):                                           # 1039-1058
            s.thrust_control = 1024
            self.count('formation_far')
        elif s32(asr(dist, 16) - s.speed) < 0:
            s.thrust_control = max(s32(s.thrust_control - 128), 0)
        else:
            s.thrust_control = min(s32(s.thrust_control + 128), 1024)
        if s.fire_request != WEAPON_NOTHING and (aim > (16 << 10) or dist > (4 << 24)):           # 1060-1066
            s.fire_request = WEAPON_NOTHING

    # ---------------------------------------------------------------- the weapons, for the coverage and the guard
    def small_fighter_lasers(self, n):
        super().small_fighter_lasers(n)
        if n is not self.pnode:
            self.count('fighter_laser_shots')

    def add_laser(self, x_pos, y_pos, z_pos, x_vel, y_vel, z_vel, x_rot, y_rot, type_, ref, laser_ref):
        free = self.lasers.next_free
        super().add_laser(x_pos, y_pos, z_pos, x_vel, y_vel, z_vel, x_rot, y_rot, type_, ref, laser_ref)
        if free.status == 1:
            self.laser_gen[free.id] = self.gen.get(ref)

    def add_air_to_air(self, n, target, tgen):
        free = self.ships.next_free
        super().add_air_to_air(n, target, tgen)
        if free.status == 1:
            self.owner_gen[addr(free)] = self.gen[addr(n)]
        if n is not self.pnode:
            self.count('fighter_missile_shots')

    def missile_collision(self, n):
        o, was = self.by_addr[n.d.what_hit_me], self.gen[n.d.what_hit_me]
        super().missile_collision(n)
        if self.gen[addr(o)] == was and o.d.who_hit_me == n.d.who_owns_me and addr(n) in self.owner_gen:
            self.hit_gen[addr(o), o.d.who_hit_me] = self.owner_gen[addr(n)]

    def hit_by_reused(self, n):
        """who hit it has died since the shot, and somebody else has its slot"""
        a = n.d.who_hit_me
        return s32(a) > 16384 and a in self.gen and self.hit_gen.get((addr(n), a), self.gen[a]) not in (None, self.gen[a])

    def stale_hit(self, n):
        """... and that makes a difference: not when all three are on one side, nor for a ship that keeps its path under fire
        (878), nobody answers then"""
        a, sd = n.d.who_hit_me, n.d.special_data
        if self.hit_by_reused(n) and not (isinstance(sd, Sdb) and sd.mode == MODE_FLIGHTPATH and sd.fire == FIRE_KEEPFLIGHTPATH):
            by = self.by_addr[a].d.special_data
            if by is None or not side_of(by) == self.sides.get((a, self.hit_gen[addr(n), a])) == side_of(sd):
                self.stale += 1

    def on_alloc(self, n):
        super().on_alloc(n)
        self.hit_gen = {k: g for k, g in self.hit_gen.items() if k[0] != addr(n)}
        self.owner_gen.pop(addr(n), None)

    def deref_target(self, s):
        if self.gen[s.target] != s.target_gen:
            self.stale += 1
        return super().deref_target(s)

    def armcol(self):
        """the literal sweep, plus the guard: does a reused owner slot keep a laser or a missile off a ship?"""
        out = super().armcol()
        self.hit_gen = {(addr(sn), ln.d.who_owns_me): self.laser_gen.get(ln.id) for ln, sn in out if s32(ln.d.who_owns_me) > 16384}
        near = lambda a, b, r: all(abs(s32(getattr(a, k) - getattr(b, k))) <= r for k in ('x_pos', 'y_pos', 'z_pos'))  # noqa: E731
        live = self.ships.active()
        for ln in self.lasers.active():
            o = ln.d.who_owns_me
            if s32(o) > 16384 and self.laser_gen.get(ln.id, self.gen[o]) != self.gen[o]:
                self.count('orphan_laser_frames')
                for k in live:
                    if near(ln.d, k.d, k.d.collision_size) and \
                            (addr(k) == o or k.d.who_owns_me == o or addr(k) == self.by_addr[o].d.who_owns_me):
                        self.stale += 1
                        self.count('stale_laser_owner')
        for m in live:
            o = m.d.who_owns_me
            if (m.d.type >> 4) == SMALL_SHIP and o != addr(m) and o in self.gen and \
                    self.owner_gen.get(addr(m), self.gen[o]) != self.gen[o]:                       # its leader, its carrier
                self.count('orphan_ship_frames')
                if any(k is not m and near(m.d, k.d, s32(m.d.collision_size + k.d.collision_size)) and
                       (addr(k) == o or k.d.who_owns_me == o) for k in live):
                    self.stale += 1
                    self.count('stale_ship_owner')
            if (m.d.type >> 4) == WEAPON and o in self.gen and self.owner_gen.get(addr(m), self.gen[o]) != self.gen[o]:
                self.count('orphan_missile_frames')
                for k in live:
                    if k is not m and near(m.d, k.d, s32(m.d.collision_size + k.d.collision_size)) and \
                            (addr(k) == o or k.d.who_owns_me == o):
                        self.stale += 1
                        self.count('stale_missile_owner')
        return out

    # ---------------------------------------------------------------- SF_War.c
    def war_updatemissionships(self):
        """SF_War.c:274-351 with both kinds of SDB, in list order"""
        k = self.ships.start
        while k.status == 1:
            s = k.d
            if s.special_data is not None:
                s.last_fire_request = s.fire_request                    # 311-312
                s.fire_request = WEAPON_NOTHING
                if s.special_data == PLEB:
                    self.war_updateship_attack(k)                       # 314-317, 355-390 (incoming fire is ignored)
                elif (self.clock2 & 7) == 7:                            # 339-344
                    if s.shields < (s.performance.shields << 5) and s.shields > 0:
                        s.shields += 1
                        self.count('shield_regen')
            k = k.next

    def war_updateship_attack(self, n):
        """SF_War.c:396-497, the enemy's half"""
        s = n.d
        if self.by_addr[self.command_of(s)].d.shields <= 0:             # 441-442
            if self.ship_setmultipletargets(n, WAR_SR_AREA, side_of(s.special_data)) != 0:         # 470-474
                self.war_settoattack(n, s.target)
                self.count('war_target_dying')
            else:
                self.count('war_limbo_frames')
                return
        self.war_fire(n)

    def war_fire(self, n):
        s = n.d
        r = self.rand() & 2047                                          # 483-496
        if r < s.performance.laser_rate:
            s.fire_request = W_LASER
        if r < s.performance.missile_rate:
            s.fire_request = W_ATA
            self.set_target(s, self.command_of(s))

    def war_settoattack(self, n, a):
        """SF_War.c:863-891"""
        self.pleb_target = a
        self.set_target(n.d, a)

    def ship_setmultipletargets(self, n, maxd, side):
        """SF_War.c:973-1081. The distance of a target is never written to target_distances, so every ship in range goes
        to place 0 and moves the others down: the last three in list order, the newest first."""
        s = n.d
        targets = [0, 0, 0]
        k = self.ships.start
        while k.status == 1:
            o = k.d
            if o.special_data is not None and side_of(o.special_data) != side:
                if all(absd(s32(a - b)) < maxd for a, b in ((o.x_pos, s.x_pos), (o.y_pos, s.y_pos), (o.z_pos, s.z_pos))):
                    targets = [addr(k)] + targets[:2]
            k = k.next
        self.set_target(s, targets[0])
        s.target2, s.target3 = targets[1], targets[2]
        self.multi_gen[addr(n)] = [self.gen.get(a, 0) for a in targets]
        if n is self.pnode:
            self.count('player_targets_%d' % sum(1 for a in targets if a))
        return 1 if targets[0] else 0

    # ---------------------------------------------------------------- Collision_Update.c
    def is_friend(self, o):
        return side_of(o.special_data) == SDB_SIDE_FRIEND                  # 263-271

    def ship_v_ship(self, n, o):
        """Collision_Update.c:386-439"""
        s = n.d
        size = asr(s32(s.collision_size + o.collision_size), 1)         # 394-402
        if all(absd(s32(a - b)) < size for a, b in ((s.x_pos, o.x_pos), (s.y_pos, o.y_pos), (s.z_pos, o.z_pos))):
            s.speed = s32(-s.speed)                                     # 415
            s.who_hit_me = s.what_hit_me                                # 420
            t = abs(asr(s.speed, 4))                                    # 424-431
            s.shields = s32(s.shields - t)
            o.shields = s32(o.shields - t)
            player = (s.type >> 4) == PLAYERS_SHIP or (o.type >> 4) == PLAYERS_SHIP
            self.count('ship_v_ship_%s' % ('player' if player else 'fighters'))
            if player and (self.rand() & 3) == 0:                       # 436-439
                self.bonus_downgrade_ship(asr(t - 16, 4))
                self.count('ship_v_ship_downgrade')
        else:
            self.count('ship_v_ship_near')
        s.what_hit_me = 0                                               # 445

    # ---------------------------------------------------------------- Weapons.c
    def add_mine(self, n):
        """Weapons.c:492-540"""
        s = n.d
        s.counter = 12
        m = self.ships.sorttolist(s.x_pos, node_x)
        if m is None:
            self.count('ships_list_full')
            return
        a = m.d
        a.clear()
        for k in ('x_pos', 'y_pos', 'z_pos', 'x_rot', 'y_rot', 'z_rot', 'x_vel', 'y_vel', 'z_vel'):
            setattr(a, k, getattr(s, k))
        a.type = MINE
        a.shields = 50
        a.who_owns_me = addr(n)
        a.target, a.target_gen = s.target, s.target_gen
        a.collision_size = 1 << 22
        self.on_alloc(m)
        self.owner_gen[addr(m)] = self.gen[addr(n)]
        self.count('mines')
        k = self.ships.start                                            # 526-535
        while k.status == 1:
            if (k.d.type >> 4) == WEAPON and k.d.target == addr(n):
                self.set_target(k.d, addr(m))
                self.count('mine_decoys')
            k = k.next

    def mine_control(self, n):
        """Weapons.c:428-490"""
        m = n.d
        t = self.deref_target(m)
        lim = 8 << 24
        d = [clamp(s32(a - b), -lim, lim) for a, b in ((m.x_pos, t.x_pos), (m.y_pos, t.y_pos), (m.z_pos, t.z_pos))]
        m.x_pos, m.y_pos, m.z_pos = s32(m.x_pos + m.x_vel), s32(m.y_pos + m.y_vel), s32(m.z_pos + m.z_vel)
        m.z_rot = (m.z_rot + 64 * 1024) & ROT_LIMIT
        v = [s32(a - asr(b, 6)) for a, b in zip((m.x_vel, m.y_vel, m.z_vel), d)]
        m.x_vel, m.y_vel, m.z_vel = (s32(a - asr(a, 4)) for a in v)
        m.shields -= 1
        hit = self.check_collision(m.x_pos & M32, m.y_pos & M32, m.z_pos)
        if hit != 0:
            if hit > 0:
                self.static_explode(hit, 255)
                self.count('mine_static_hits')
            else:
                self.terrain.dent_ground(m.x_pos & M32, m.y_pos & M32, 20)
                self.count('mine_digs')
            m.shields = 0
        if m.what_hit_me != 0:
            self.missile_collision(n)

    # ---------------------------------------------------------------- Explosion.c, SF_Control.c
    def explode_ship(self, n):
        s = n.d
        if (s.type >> 4) != SMALL_SHIP:
            return super().explode_ship(n)
        self._released = []
        t = s.type
        self.event('death', t)
        super().explode_ship(n)                                         # the five rolls E1-E5: groups 0..4
        for g in range(5):
            self.count('death_group%d_%s' % (g, 'released' if g in self._released else 'kept'))

    def add_ship_explosion_section(self, n, group_mask, centre_group):
        if (n.d.type >> 4) == SMALL_SHIP:
            self._released.append(centre_group)
        return super().add_ship_explosion_section(n, group_mask, centre_group)

    def add_bonus(self, x_pos, y_pos, z_pos, x_vel, y_vel, z_vel, type_, why='?'):
        if why == 'ship' and getattr(self, '_released', None) is not None and self._dying is not None:
            self.count('fighter_crystals')
        return super().add_bonus(x_pos, y_pos, z_pos, x_vel, y_vel, z_vel, type_, why)

    _released = _dying = None

    def explode_ship_from_collision_box(self, n, ev, owner, style, bit_mask, bonus_counter):
        self._dying = n if (n.d.type >> 4) == SMALL_SHIP else None
        super().explode_ship_from_collision_box(n, ev, owner, style, bit_mask, bonus_counter)
        self._dying = None

    def control_registerdeath(self, n):
        s = n.d
        if (s.type >> 4) == SMALL_SHIP:
            if s.shields != PARACHUTE_NO_EXPLODE:
                self.add_score(self.ship_scores[s.type])                # Explosion.c:322-326, before the death is noted
            if side_of(s.special_data) != SDB_SIDE_FRIEND:
                self.enemy_aircount += 1                                # SF_Control.c:253-256
            self.count('fighter_deaths')
        super().control_registerdeath(n)

    # ---------------------------------------------------------------- the test frame
    def apply_flight(self, ops):
        """flight_sim's inputs and the ones a fight needs (INPUT_DOC)"""
        p = self.player
        for op in ops:
            k = op[0]
            if k == 'target':
                self.set_target(p, addr(self.ships.active()[op[1]]) if op[1] is not None else 0)
            elif k == 'hit':
                self.ships.active()[op[1]].d.shields = op[2]
            elif k == 'move':
                s = self.ships.active()[op[1]].d
                s.x_pos, s.y_pos, s.z_pos = op[2:5]
            elif k == 'ammo':
                p.performance.weapons[op[1]] = op[2]
            elif k == 'pods':
                for _ in range(op[1]):
                    self.add_wing_pod(self.pnode)
            elif k == 'view':
                self.camera.view = op[1]
            elif k == 'rates':
                b = self.performances[op[1]]
                b.laser_rate, b.missile_rate, b.launch_rate = op[2:5]
            else:
                super().apply_flight([op])

    def update_frame(self):
        keep = self.player.can_see
        self.player_can_see = keep                  # flight_sim sets the player's from its own input
        super().update_frame()

    def tick(self, ops=()):
        d = super().tick(ops)
        self.camera.draw_frame()
        return d


# ------------------------------------------------------------------------------------------------------------------
# the ships a mission file places: fighters (attack, flight path, formation), the big ships that attack or
# keep to a path, satellites, vehicles. Left out, as in the demo: big ships in formation (space missions).

FORMATION_NORMAL, FORMATION_AGGRESSIVE, FORMATION_DEFENSIVE = 0, 1, 2
KILL_MUSTDIE, KILL_MUSTSURVIVE, KILL_MUSTSURVIVEFLIGHT, KILL_MUSTSTOPFLIGHT = 1, 2, 3, 4       # SF_War.h
FIRE_IGNORE, FIRE_KEEPFLIGHTPATH = 1, 2
BIG_CMD_NORMAL, BIG_CMD_ROTATE_Z, BIG_CMD_ROTATE_X, BIG_CMD_STATIC, BIG_CMD_STATIC_FREE = range(5)     # Ship_Struct.h
WAR_MFF, WAR_TC, WAR_MDC_ENEMY = 15, 24, 8              # SF_War.h:20-29
DEMO_AT = 16                                            # mission_data.demo_mission
SHIPS_AT, PATHS_AT = 3440, 1360                         # mission_data: special_ships, then ship_special[32]; flight_paths[8]


def mission_ship_bytes(mid, whole=False):
    """the mission file's ship_special entries that are kept, init_ref renumbered to match -> [(file index, 44 bytes)]"""
    b = mission_bytes(mid)
    count = struct.unpack_from('>i', b, SHIPS_AT)[0]
    raw = [bytearray(b[SHIPS_AT + 4 + 44 * k:SHIPS_AT + 48 + 44 * k]) for k in range(count)]
    if whole or b[DEMO_AT] == 1:                                        # a demo battle, tools/space_sim.py: all of them
        return [(k, bytes(e)) for k, e in enumerate(raw)]
    keep = [k for k, e in enumerate(raw) if (e[15] >> 4) in (SMALL_SHIP, SATELLITE, CAR) or
            (e[15] >> 4) == BIG_SHIP and e[0] != MODE_FORMATION]
    for k in keep:
        e = raw[k]
        if e[0] != MODE_FLIGHTPATH and e[16] != 255:
            if e[16] not in keep:
                raise NotImplementedError('%s: ship %d refers to ship %d, which is left out' % (mid, k, e[16]))
            e[16] = keep.index(e[16])
    return [(k, bytes(raw[k])) for k in keep]


class Sdb:
    """ship_sdb (SF_Mission.h): the fields the simulation reads"""
    FIELDS = (('mode', 0), ('alive', 1), ('side', 2), ('kill', 3), ('point', 4), ('override', 5), ('formation', 6), ('fire', 7), ('dist', 8),
              ('cloak', 10), ('bombs', 13), ('bomb_timer', 14), ('target_counter', 22))

    def __init__(self, i, e):
        self.i = i
        for k, at in self.FIELDS:
            setattr(self, k, e[at])
        self.start_dir, self.type, self.init = e[11], e[15], e[16]
        self.start = e[17], e[18], e[19]
        self.offset = struct.unpack_from('>3i', e, 32)
        self.multiple = False
        self.command = 0                                                # a ship's address, or the flight path's number
        self.ship = 0


# SF_War.c:25-36 formation[]: the places behind the player in quarter cells: x, y (behind it when positive), z
PLACES = (None, (-8, 2, 0), (8, 2, 0), (-16, 4, 0), (16, 4, 0), (0, 4, 4), (-8, 6, 5), (8, 6, 5))
WAR_MDC_FRIEND = 4
DOCKING_OUT, DOCKING_ENTER, DOCKING_EXIT, DOCKING_FIXED = range(4)      # Misc_Struct.h:35-38
MOTHER_SHIP = 33                                        # Ship_Struct.h
START_DOCKED = ('E/4',)                                 # the missions whose scenarios start in the mothership, as the file says


class MissionFighters(Fighters):
    """the frame of a mission file ('T/10') with its fighters"""

    def __init__(self, mid, whole=False):
        t = mission_bytes(mid)[-72:]
        name = ('%s_%s' % tuple(t[a:a + 20].split(b'\0')[0].decode('latin1') for a in (32, 52))).upper()
        super().__init__(name)
        self.mapname = name
        self.sparse = mid in SPARSE
        b = mission_bytes(mid)
        i32 = lambda o: struct.unpack_from('>i', b, o)[0]  # noqa: E731
        planet = b[808:824].split(b'\0')[0].decode('latin1').upper()
        if planet != D.graphics_for(name):
            raise NotImplementedError('%s flies %s, the map\'s first mission %s' % (mid, planet, D.graphics_for(name)))
        self.mission = {'id': mid, 'defence_timer': i32(24), 'difficulty': i32(28), 'hangar_capacity_file': b[32],
                        'ground_lasertype': struct.unpack_from('b', b, 33)[0], 'mission_timer_file': i32(20)}
        self.difficulty = i32(28)
        self.ground_laser_rate = (self.difficulty * C.LASER_FIRE_RATE) >> 10
        self.ground_sam_rate = (self.difficulty * C.SAM_FIRE_RATE) >> 12
        self.ground_ship_rate = self.difficulty >> 4
        self.ground_laser_type = self.mission['ground_lasertype']
        self.defence_timer = i32(24)
        self.hangar_capacity, self.ground_ship_type = b[32], b[35]
        self.performances = [FighterPerf(struct.unpack_from('>19i', b, 44 + 76 * i), 'mission%d' % i) for i in range(10)]
        self.paths = []
        for k in range(8):
            at = PATHS_AT + 260 * k
            self.paths.append([tuple(b[at + 4 + 4 * q:at + 8 + 4 * q]) for q in range(max(0, min(64, i32(at))))])
        self.sdbs = [Sdb(i, e) for i, (_, e) in enumerate(mission_ship_bytes(mid, whole))]
        self.friendly_fire = self.flag_allshipdead = self.flag_defendland = 0
        self.formation_mode = FORMATION_NORMAL                          # status.formation_mode
        self.formation = [0] * 8                                        # formation[1..7].occupied: an address
        self.starting_docked = b[12] if whole or mid in START_DOCKED else 0
        self.docked = 0                                                 # status.docked: the ship the player is docked in
        self.dock_this_frame = self.dock_ship = self.dock_counter = 0   # docking_struct docked
        self.dock_status = DOCKING_OUT

    # ---------------------------------------------------------------- SF_War.c
    def add_ship(self, x_pos, y_pos, z_pos, x_rot, type_, sdb, perf):
        if (type_ >> 4) == PLAYERS_SHIP:                                # 135-141: the list is sorted by the real start
            x_pos = s32(F.mission_start(self.mission['id'])[0] << 24)
        elif (type_ >> 4) == SMALL_SHIP and isinstance(sdb, Sdb) and sdb.side == SDB_SIDE_FRIEND:
            type_ = (SMALL_SHIP << 4) + 3                               # Ship_Control.c:1627-1633, whatever the file says
        n = super().add_ship(x_pos, y_pos, z_pos, x_rot, type_, sdb, perf)
        if n is not None and isinstance(sdb, Sdb):
            n.d.command = (COMMAND_ATTACK_FAR, COMMAND_FLIGHT_PATH, COMMAND_FIXED_FORMATION)[sdb.mode]
        return n

    def setup(self, relocate=True):
        """war_addmissionships 149-267, before setup_tables (the player is in the list)"""
        self.pleb_target = PLAYER_ADDR
        for sd in self.sdbs:
            if sd.kill in (KILL_MUSTDIE, KILL_MUSTSTOPFLIGHT):
                self.flag_allshipdead += 1
            elif sd.kill == KILL_MUSTSURVIVEFLIGHT:
                self.flag_defendland += 1
            cls, inst = sd.type >> 4, sd.type & 15
            if cls == BIG_SHIP:
                sd.multiple, sd.fire = True, FIRE_KEEPFLIGHTPATH
            elif cls == SATELLITE:
                sd.multiple, sd.fire = True, FIRE_IGNORE
            perf = self.performances[8 if cls == SATELLITE else 9 if cls == CAR else (1 if cls == SMALL_SHIP else 5) + inst]
            n = self.add_ship(sd.start[0] << 24, sd.start[1] << 24, sd.start[2] << 24, sd.start_dir << 17, sd.type, sd, perf)
            sd.alive, sd.ship = 1, addr(n)
            if self.starting_docked == 1 and n.d.type == MOTHER_SHIP:   # 230
                self.docked = addr(n)
        for sd in self.sdbs:
            n = self.by_addr[sd.ship]
            sd.formation = 0
            if sd.mode == MODE_ATTACK:
                self.war_settoattack(n, PLAYER_ADDR if sd.init == 255 else self.sdbs[sd.init].ship)
                self.war_updateship_attack(n)
            elif sd.mode == MODE_FORMATION:
                self.set_command(sd, PLAYER_ADDR if sd.init == 255 else self.sdbs[sd.init].ship)
                if sd.side == SDB_SIDE_FRIEND and sd.init == 255:
                    self.war_addshiptoformation(n)
            else:
                sd.command = sd.init
                self.ship_settoflightpoint(n)
        super().setup(relocate)
        if self.starting_docked != 0:                                   # Setup_Tables.c:105-119
            self.dock_this_frame, self.dock_ship, self.dock_counter, self.dock_status = 1, self.docked, 0, DOCKING_FIXED

    def set_command(self, sd, a):
        sd.command, sd.command_gen = a, self.gen[a]

    def command_of(self, s):
        sd = s.special_data
        if sd == PLEB:
            return self.pleb_target
        if sd.mode != MODE_FLIGHTPATH and self.gen[sd.command] != sd.command_gen:
            self.stale += 1                                             # the slot belongs to another ship by now
            self.count('stale_command')
        return sd.command

    def war_settoattack(self, n, a):
        sd = n.d.special_data
        if sd == PLEB:
            super().war_settoattack(n, a)
            return 1
        if sd.mode == MODE_FLIGHTPATH and sd.fire == FIRE_KEEPFLIGHTPATH:                         # 878
            return 0
        self.set_command(sd, a)
        sd.mode = MODE_ATTACK
        self.set_target(n.d, a)
        return 1

    def ship_settoflightpoint(self, n):
        """895-917"""
        s, sd = n.d, n.d.special_data
        x, y, z, cmd = self.paths[sd.command][sd.point]
        s.goto_x, s.goto_y, s.goto_z = s32(x << 24), s32(y << 24), s32(z << 24)
        if cmd > 0:
            sd.bombs, sd.bomb_timer = cmd, 0

    def war_updatemissionships(self):
        """274-351, all kinds of data blocks in list order"""
        k = self.ships.start
        while k.status == 1:
            s, sd = k.d, k.d.special_data
            if sd is not None and (isinstance(sd, str) or sd.alive == 1):
                s.last_fire_request = s.fire_request
                s.fire_request = WEAPON_NOTHING
                if sd == PLEB:
                    self.war_updateship_attack(k)
                elif sd != 'player':
                    self.war_updatemissionship(k)
                if isinstance(sd, Sdb) and sd.multiple:
                    self.war_update_multipleattackrequests(k)
                if side_of(sd) == SDB_SIDE_FRIEND:                      # 325-344
                    t = 3 if sd != 'player' else 7 if self.docked == 0 else 1
                    if (self.clock2 & t) == t and 0 < s.shields < (s.performance.shields << 5):
                        s.shields += 1
                        self.count('shield_regen' if sd == 'player' else 'shield_regen_ship')
            k = k.next

    def war_updatemissionship(self, n):
        """355-390"""
        s, sd = n.d, n.d.special_data
        if s32(s.who_hit_me) > 16384 and sd.fire != FIRE_IGNORE:
            self.stale_hit(n)
            if sd.side == SDB_SIDE_FRIEND:
                self.war_update_attacked_friend(n)
            else:
                self.war_update_attacked_enemy(n)
        if sd.mode == MODE_ATTACK:
            self.war_updateship_attack(n)
        elif sd.mode == MODE_FLIGHTPATH:
            self.war_updateship_flightpath(n)
        else:
            self.war_updateship_formation(n)

    def war_updateship_attack(self, n):
        """396-497, the friend's half: who lost its target looks nearby (40 cells), then everywhere unless the formation mode is
        NORMAL, else it joins the player's formation"""
        s, sd = n.d, n.d.special_data
        if side_of(sd) == SDB_SIDE_FRIEND and self.by_addr[self.command_of(s)].d.shields <= 0:                      # 441
            if self.ship_setmultipletargets(n, C.WAR_SR_LOCAL, sd.side) != 0:                     # 450-451
                self.count('friend_target_near')
            elif self.formation_mode != FORMATION_NORMAL and self.ship_setmultipletargets(n, WAR_SR_AREA, sd.side) != 0:
                self.count('friend_target_far')                         # 460-461
            else:                                                       # 454-466: no draw; with every place taken it asks again
                self.count('friend_joins_after_attack' if self.war_addshiptoformation(n) else 'friend_waits_for_a_place')
                return
            self.war_settoattack(n, s.target)                           # who may be dying as well: not asked again this frame
            self.war_fire(n)
        else:
            was = sd.command if (s.type >> 4) == BIG_SHIP else None
            super().war_updateship_attack(n)
            if was is not None:
                self.count('big_ship_attacks')
                if sd.command != was:
                    self.count('big_ship_new_target')
                elif self.by_addr[was].d.shields <= 0:
                    self.count('big_ship_limbo')

    def war_update_attacked_friend(self, n):
        """663-771"""
        s, sd = n.d, n.d.special_data
        by = self.by_addr[s.who_hit_me].d
        if by.special_data is None:
            return
        if sd.override == BIG_CMD_STATIC_FREE:
            sd.override = BIG_CMD_NORMAL
        if s.who_hit_me == PLAYER_ADDR:
            self.friendly_fire += 1
            if self.friendly_fire > WAR_MFF and (self.rand() & 3) == 0:
                self.war_settoattack(n, PLAYER_ADDR)
                sd.side = SDB_SIDE_ENEMY
                self.count('mutiny')
            else:
                self.count('friendly_fire')
        if side_of(by.special_data) != SDB_SIDE_ENEMY:
            return
        self.count('friend_attacked')
        if sd.formation != 0:                                           # 753-770: in the player's formation
            if self.formation_mode == FORMATION_DEFENSIVE:
                return
            self.formation[sd.formation] = sd.formation = 0
            self.count('wingman_leaves')
        self.war_settoattack(n, s.who_hit_me)

    def war_update_attacked_enemy(self, n):
        """777-807"""
        s, sd = n.d, n.d.special_data
        by = self.by_addr[s.who_hit_me].d
        if by.special_data is None:
            return
        if sd.override == BIG_CMD_STATIC_FREE:
            sd.override = BIG_CMD_NORMAL
        if side_of(by.special_data) == SDB_SIDE_FRIEND:
            self.count('enemy_answers_mode_%d' % sd.mode)
            self.war_settoattack(n, s.who_hit_me)
        else:
            self.count('enemy_hit_by_enemy')

    def war_updateship_formation(self, n):
        """504-552"""
        s, sd = n.d, n.d.special_data
        lead = self.by_addr[self.command_of(s)]                         # 527: before the distance check, which may turn it on the player
        leader = lead.d
        if sd.dist == 1:
            self.war_distancecheckwithplayer(n)
        if s32(leader.who_hit_me) > 16384:
            self.stale_hit(lead)
            # war_update_defend_leader, 813-859: `if (arm_random () & 3 != 3)` is `& 0`; the call is not in the machine code
            by, side = self.by_addr[leader.who_hit_me].d, SDB_SIDE_ENEMY
            if by.special_data is None:                                 # a piece of wreck has the firer's slot, and this function does not
                self.stale += 1                                         # ask: it reads the side at address 2 (tools/arm_referee.py: 0)
                self.count('leader_hit_by_a_wreck')
            else:
                side = side_of(by.special_data)
            if side != side_of(leader.special_data) and not (leader is self.player and self.formation_mode == FORMATION_DEFENSIVE):
                self.count('defends_player' if leader is self.player else 'defends_leader')
                if leader is self.player and sd.formation != 0:         # 846-852
                    self.formation[sd.formation] = sd.formation = 0
                if self.war_settoattack(n, leader.who_hit_me):
                    self.war_updateship_attack(n)
                    return
        if leader.last_fire_request == W_LASER and leader is self.player and self.dock_status == DOCKING_OUT:       # 548-551
            if self.clock1 & 1:
                s.fire_request = W_LASER
                self.count('wingman_fires')

    def war_addshiptoformation(self, n):
        """1121-1149, war_setformationposition 1085-1117: the first free place -> 1, or 0"""
        sd = n.d.special_data
        for k in range(1, 8):
            if self.formation[k] == 0:
                sd.offset = tuple(v << 22 for v in PLACES[k])
                self.formation[k], sd.formation = addr(n), k
                self.set_command(sd, PLAYER_ADDR)
                sd.mode, sd.dist = MODE_FORMATION, 0
                self.count('joins_place_%d' % k)
                return 1
        self.count('formation_full')
        return 0

    def war_updateship_flightpath(self, n):
        """558-656"""
        s, sd = n.d, n.d.special_data
        if sd.dist == 1:                                                # SDB_DO_DISTANCECHECK
            path = self.paths[sd.command]
            self.war_distancecheckwithplayer(n)
        else:
            path = self.paths[sd.command]
        if sd.bombs > 0:
            t, sd.bomb_timer = sd.bomb_timer, (sd.bomb_timer - 1) & 255
            if t == 0:
                sd.bomb_timer = 15
                sd.bombs -= 1
                s.fire_request = W_MEGA
        axes = (s.goto_x, s.x_pos), (s.goto_y, s.y_pos), (s.goto_z, s.z_pos)
        for a, b in axes[:2] if (s.type >> 4) == CAR else axes:         # a vehicle never looks at z
            if abs(asr(s32(a - b), 22)) > 4:
                return
        if sd.mode != MODE_FLIGHTPATH:                                  # it attacks since this frame's distance check
            raise NotImplementedError('a flight point reached in the frame of the distance check: command_address is a ship')
        sd.point += 1
        self.count('flight_points')
        if sd.point >= len(path):
            if sd.kill == KILL_MUSTSTOPFLIGHT:
                self.control_gameover()
            if sd.kill == KILL_MUSTSURVIVEFLIGHT:
                sd.kill = 0
                self.flag_defendland -= 1
            sd.point = 0
            self.count('flight_path_ends')
        self.ship_settoflightpoint(n)

    def war_distancecheckwithplayer(self, n):
        """1166-1212: 8 cells on every axis, a friend 4, in whole cells of the signed positions"""
        s, sd, p = n.d, n.d.special_data, self.player
        for a, b in ((s.x_pos, p.x_pos), (s.y_pos, p.y_pos), (s.z_pos, p.z_pos)):
            if abs(asr(a, 24) - asr(b, 24)) > (WAR_MDC_FRIEND if sd.side == SDB_SIDE_FRIEND else WAR_MDC_ENEMY):
                return
        sd.dist = 0                                                     # also when the formation is full: it asks once
        if sd.side == SDB_SIDE_FRIEND:
            self.count('distance_check_joins')
            self.war_addshiptoformation(n)
            return
        self.count('distance_check_attacks')
        self.war_settoattack(n, PLAYER_ADDR)

    def war_update_multipleattackrequests(self, n):
        """921-969"""
        s, sd = n.d, n.d.special_data
        was, sd.target_counter = sd.target_counter, (sd.target_counter - 1) & 255
        if was == 0:
            sd.target_counter = WAR_TC
            self.ship_setmultipletargets(n, C.WAR_SR_LOCAL, sd.side)
        if s.target == 0:
            return
        r, p = self.rand() & 4095, s.performance
        if r < p.laser_rate:
            s.fire_request = W_LASER
        if r < p.missile_rate:
            s.fire_request = W_ATA
        if sd.side == SDB_SIDE_ENEMY and r < p.launch_rate:
            s.fire_request = C.W_LAUNCH

    # ---------------------------------------------------------------- Collision.s, Collision_Update.c
    def big_ship_collision_check(self, big, small):
        """Collision.s:569-606 -> 0, or the box's number + 1 (1 the hull, 2 the docking bay)"""
        x, y, z = oppo_rotate(s32(big.x_pos - small.x_pos), s32(big.y_pos - small.y_pos), s32(small.z_pos - big.z_pos),
                              big.x_rot, FULL - big.y_rot, big.z_rot)
        for b in self.gr.ships[big.type].boxes:
            # cmp x,x1 / cmpgt y,y1 / cmpgt z,z1 / blt: an equal earlier coordinate skips the later ones
            if x == b.x or x > b.x and (y == b.y or y > b.y and z >= b.z):
                if x < b.x2 and y < b.y2 and z < b.z2:
                    return b.type + 1
        return 0

    def ship_v_ship(self, n, o):
        """Collision_Update.c:381-445 against a big ship"""
        s = n.d
        if (o.type >> 4) not in (BIG_SHIP, CAR):
            super().ship_v_ship(n, o)
            return
        cc = self.big_ship_collision_check(o, s)
        player = n is self.pnode
        friend = side_of(o.special_data) != SDB_SIDE_ENEMY
        if cc == 2 and player and friend:                               # 398-403
            self.dock_this_frame, self.dock_ship = 1, s.what_hit_me
            self.count('in_the_bay_of_type_%d' % o.type)
        if cc:
            s.speed = s32(-s.speed)
        if cc and player and friend and (self.dock_status != DOCKING_OUT or self.dock_this_frame == 1):             # 410-411
            self.count('docking_no_ram')
        elif cc:
            s.who_hit_me = s.what_hit_me
            t = abs(asr(s.speed, 4))
            s.shields = s32(s.shields - t)
            o.shields = s32(o.shields - t)
            self.count('%s_rams_%s' % ('car' if (o.type >> 4) == CAR else 'big_ship', 'player' if player else 'fighter'))
            if player and (self.rand() & 3) == 0:
                self.bonus_downgrade_ship(asr(t - 16, 4))
        else:
            self.count('car_near' if (o.type >> 4) == CAR else 'big_ship_near')
        s.what_hit_me = 0

    # ---------------------------------------------------------------- Ship_Control.c big_ship_control (1132-1594)
    def _points(self, t, k):
        """a record's thruster (13) or smoke (12) data: a counter, then x, y, z -> how many"""
        at = self.gr.ships[t].raw[k]
        return struct.unpack_from('>i', self.gr.data, self.gr.shbase + at)[0] + 1 if at else 0

    def reused(self, n):
        """which of a ship's three targets were taken over by another ship since it chose them"""
        s = n.d
        gens = [s.target_gen] + self.multi_gen.get(addr(n), [0, 0, 0])[1:]
        return [k for k, a in enumerate((s.target, s.target2, s.target3)) if a and self.gen.get(a) != gens[k]]

    def big_ship_control(self, n):
        s, sd = n.d, n.d.special_data
        if sd.override == BIG_CMD_NORMAL:
            xr, yr, _ = target_finder(s.x_pos, s.y_pos, s.z_pos, s.goto_x, s.goto_y, s.goto_z)
            xa, ya = (clamp(wrap_delta(s32(v)), -64 * 1024, 64 * 1024) for v in (xr - s.x_rot, yr - s.y_rot))
            s.x_control = s32(s.x_control + asr(xa, 2))
            s.y_control = s32(s.y_control + asr(ya, 2))
            s.x_control -= asr(s.x_control, 4)
            s.y_control -= asr(s.y_control, 4)
            s.x_rot = (s.x_rot + asr(s.x_control, 6)) & ROT_LIMIT
            s.y_rot = (s.y_rot + asr(s.y_control, 6)) & ROT_LIMIT
            s.z_rot = asr(-s.x_control, 2) & ROT_LIMIT
            s.speed = 640
            xi, yi = asr(s.x_rot, 10), asr(s.y_rot, 10)
            s.x_vel = s32(-(asr(SIN(xi) * COS(yi), 12) * s.speed))
            s.y_vel = s32(-(asr(COS(xi) * COS(yi), 12) * s.speed))
            s.z_vel = s32(SIN(yi) * s.speed)
            s.x_pos, s.y_pos, s.z_pos = s32(s.x_pos + s.x_vel), s32(s.y_pos + s.y_vel), s32(s.z_pos + s.z_vel)
        elif sd.override in (BIG_CMD_ROTATE_Z, BIG_CMD_ROTATE_X, BIG_CMD_STATIC):
            if sd.override == BIG_CMD_ROTATE_Z:
                s.z_rot = (s.z_rot + 8 * 1024) & ROT_LIMIT
            elif sd.override == BIG_CMD_ROTATE_X:
                s.x_rot = (s.x_rot + 8 * 1024) & ROT_LIMIT
            s.speed = s.x_vel = s.y_vel = s.z_vel = 0
        if s.can_see and sd.override != BIG_CMD_STATIC:
            if s.type != (BIG_SHIP << 4) + 2:
                for _ in range(self._points(s.type, 13)):
                    self.add_smoke(D.BIG_THRUSTER_SMOKE)
            if s.shields < 128:
                for _ in range(self._points(s.type, 12)):
                    self.add_smoke(D.BIG_DAMAGE_SMOKE)
                    self.count('big_ship_smokes')
        if s.fire_request in (W_LASER, W_ATA) and s.counter == 0 and s.target != 0 and self.reused(n):
            self.stale += 1
            self.count('stale_big_ship_target')
        if s.fire_request == W_LASER and s.counter == 0 and s.target != 0:
            for k, pt in enumerate(self.gr.ships[s.type].lasers[1]):
                x, y, z = self.rotate_node(*pt, s.x_rot, s.y_rot, s.z_rot)
                x, y, z = s32(s.x_pos + x), s32(s.y_pos + y), s32(s.z_pos + z)
                best = None
                for a in (s.target, s.target2, s.target3):
                    if a == 0:
                        continue
                    t = self.by_addr[a].d
                    d = max(absd(s32(t.x_pos - x)), absd(s32(t.y_pos - y)), absd(s32(t.z_pos - z)))
                    if best is None or d < best[0]:
                        best = d, t
                t = best[1]
                self.aim_laser(x, y, z, t.x_pos, t.y_pos, t.z_pos, s.x_vel, s.y_vel, s.z_vel, t.x_vel, t.y_vel, t.z_vel,
                               min(self.ground_laser_type + k, 6), addr(n))
            s.counter = 2
            self.count('big_ship_shots')
        if s.fire_request == W_ATA and s.counter == 0 and s.target != 0:
            pts = self.gr.ships[s.type].missiles
            if pts is not None:
                for pt in pts[1]:
                    x, y, z = self.rotate_node(*pt, s.x_rot, s.y_rot, s.z_rot)
                    self.add_sam(s32(s.x_pos + x), s32(s.y_pos + y), s32(s.z_pos + z), s.target, addr(n))
                    self.count('big_ship_missiles')
                s.counter = 4
        if s.fire_request == W_MEGA:
            self.add_mega_bomb(n)
            self.count('big_ship_bombs')
        if s.fire_request == C.W_LAUNCH and s.counter == 0:
            self.big_ship_launch(n)
        if s.counter > 0:
            s.counter -= 1

    def craft_control(self, n):
        if (n.d.type >> 4) == CAR:
            self.car_control(n)
        else:
            self.satellite_control(n)

    # ---------------------------------------------------------------- Ship_Control.c car_control (895-1122)
    def car_control(self, n):
        """a truck (type 112) and a tank (every other): the same drive, but the truck brakes and the tank fires at the player"""
        s, truck = n.d, n.d.type == CAR << 4
        s.fire_request = W_LASER if (self.rand() & 31) == 1 else WEAPON_NOTHING                   # 908: trucks roll as well
        xr, _, dist = target_finder(s.x_pos, s.y_pos, s.z_pos, s.goto_x, s.goto_y, s.z_pos)
        xa = wrap_delta(xr - s.x_rot)
        s.x_rot = (s.x_rot + asr(xa, 3)) & ROT_LIMIT
        if truck:
            if dist < 4 * CELL:
                s.speed = max(asr(dist, 16), 512)
                self.count('truck_brakes')
            else:
                s.speed = min(s32(s.speed + 32), 1024)
                self.count('truck_full_speed' if s.speed == 1024 else 'truck_speeds_up')
            if xa < -(16 << 10) or xa > (16 << 10):
                s.speed = 512
                self.count('truck_turns')
        else:
            s.speed = 512
        i, j = asr(s.x_rot, 10), asr(s.y_rot, 10)                       # y_rot as the last frame left it; z_vel stays 0
        s.x_vel = s32(-(asr(SIN(i) * COS(j), 12) * s.speed))
        s.y_vel = s32(-(asr(COS(i) * COS(j), 12) * s.speed))
        s.x_pos, s.y_pos = s32(s.x_pos + s.x_vel), s32(s.y_pos + s.y_vel)
        ground = lambda x, y: s32(self.find_ground_height(x & M32, y & M32))  # noqa: E731
        s.z_pos = ground(s.x_pos, s.y_pos)
        h = asr(s32(ground(s.x_pos - (SIN(i) << 11), s.y_pos - (COS(i) << 11)) - s.z_pos), 10)    # 1/2 cell ahead
        s.y_rot = (s.y_rot + asr(wrap_delta(find_rotation(-h, 1 << 13) - s.y_rot), 2)) & ROT_LIMIT
        side = h
        h = asr(s32(ground(s.x_pos - (COS(i) << 11), s.y_pos + (SIN(i) << 11)) - s.z_pos), 10)    # 1/2 cell to the side
        s.z_rot = (s.z_rot + asr(wrap_delta(find_rotation(-h, 1 << 13) - s.z_rot), 2)) & ROT_LIMIT
        if side and h:
            self.count('car_on_a_slope')
        if not truck and s.fire_request != WEAPON_NOTHING:
            p = self.player                                             # 1083: the line with command_address is commented out
            if max(absd(s32(s.x_pos - p.x_pos)), absd(s32(s.y_pos - p.y_pos)), absd(s32(s.z_pos - p.z_pos))) < 32 * CELL:
                self.aim_laser(s.x_pos, s.y_pos, s32(s.z_pos + (1 << 23)), p.x_pos, p.y_pos, p.z_pos, s.x_vel, s.y_vel, s.z_vel,
                               p.x_vel, p.y_vel, p.z_vel, s.performance.weapons[W_LASER], addr(n))
                self.count('tank_shots')
            else:
                self.count('tank_out_of_range')

    # ---------------------------------------------------------------- Ship_Control.c satellite_control (800-848)
    def satellite_control(self, n):
        s = n.d
        if s.fire_request != WEAPON_NOTHING:                            # whatever it is, it fires its laser
            t = self.by_addr[self.command_of(s)].d
            x, y, z = absd(s32(s.x_pos - t.x_pos)), s32(s.y_pos - t.y_pos), absd(s32(s.z_pos - t.z_pos))
            if y < 0:
                self.count('satellite_y_quirk' if x >= 32 * CELL > -y else 'satellite_y_below')
                x = -y                                                  # 823: writes x_pos, and y stays negative
            dist = max(x if x > y else y, z)
            if dist < 32 * CELL:
                self.aim_laser(s.x_pos, s.y_pos, s.z_pos, t.x_pos, t.y_pos, t.z_pos, s.x_vel, s.y_vel, s.z_vel,
                               t.x_vel, t.y_vel, t.z_vel, s.performance.weapons[W_LASER], addr(n))
                self.count('satellite_shots_request_%d' % s.fire_request)
            else:
                self.count('satellite_out_of_range')
        s.x_rot = (s.x_rot + 32 * 1024) & ROT_LIMIT

    def big_ship_launch(self, n):
        """1545-1590: `ship_data` of the big ship's record is where the fighter appears; its type word is not read. The two draws
        for the type come before the list is asked for a place (add_ship)"""
        s = n.d
        sd = self.gr.ships[s.type].ship_data
        if sd is None:
            self.count('ship_launch_no_point')
            return
        x, y, z = self.rotate_node(sd[1], sd[2], sd[3], s.x_rot, s.y_rot, s.z_rot)
        k = self.add_ship(s32(s.x_pos + x), s32(s.y_pos + y), s32(s.z_pos + z), (s.x_rot - HALF) & ROT_LIMIT,
                          (SMALL_SHIP << 4) + 3, PLEB, self.performances[4])
        if k is None:
            self.count('ship_launch_list_full')
            return
        k.d.who_owns_me = addr(n)
        self.owner_gen[addr(k)] = self.gen[addr(n)]
        k.d.y_rot, k.d.z_rot = -s.y_rot & ROT_LIMIT, -s.z_rot & ROT_LIMIT
        k.d.command, k.d.command_counter = COMMAND_TAKEOFF_CLIMB, COUNTER_TAKEOFF_CLIMB
        self.war_settoattack(k, PLAYER_ADDR)
        s.counter = 8
        live = self.ships.active()
        self.count('ship_launch_%s' % ('ahead' if live.index(k) > live.index(n) else 'behind'))
        self.event('ship_launch', s.type, k.d.type)

    # ---------------------------------------------------------------- Ship_Control.c update_docking (27-181)
    def docking_blocks(self, n):
        if self.dock_this_frame != 1 and self.dock_status == DOCKING_OUT:                         # 217-224
            return False
        self.update_docking(n.d)
        return True

    def update_docking(self, s):
        m = self.by_addr[self.dock_ship].d
        nx, ny, nz = self.rotate_node(0, 1 << 21, 1 << 21, m.x_rot, m.y_rot, m.z_rot)
        if self.dock_status == DOCKING_OUT:
            self.dock_counter, self.dock_status = 16, DOCKING_ENTER
            return
        if (m.type >> 4) != BIG_SHIP or m.shields <= 0:
            self.dock_status, self.dock_counter = DOCKING_OUT, 0
            self.count('docking_refused')
        x, y, z = s32(m.x_pos + nx), s32(m.y_pos + ny), s32(m.z_pos + nz)
        self.count('docking_state_%d' % self.dock_status)
        if self.dock_status == DOCKING_ENTER:
            self.docked = self.dock_ship
            rot = [wrap_delta(s32(getattr(s, k) - getattr(m, k))) for k in ('x_rot', 'y_rot', 'z_rot')]
            c = 16 - self.dock_counter
            pull = lambda a, b, v: s32(s32(a - asr(s32(c * s32(a - b)), 4)) + v)  # noqa: E731
            s.x_pos, s.y_pos, s.z_pos = pull(s.x_pos, x, s.x_vel), pull(s.y_pos, y, s.y_vel), pull(s.z_pos, z, s.z_vel)
            s.x_vel, s.y_vel, s.z_vel = (s32(v - asr(v, 4)) for v in (s.x_vel, s.y_vel, s.z_vel))
            s.x_rot, s.y_rot, s.z_rot = ((a - asr(s32(c * r), 4)) & ROT_LIMIT for a, r in zip((s.x_rot, s.y_rot, s.z_rot), rot))
            if self.dock_counter <= 0:
                self.dock_counter, self.dock_status = 0, DOCKING_FIXED
        elif self.dock_status == DOCKING_EXIT:
            if self.dock_counter >= 16:
                self.dock_counter, self.dock_status, self.docked = 0, DOCKING_OUT, 0
            self.dock_counter += 2
            s.x_dir, s.y_dir = m.x_rot, m.y_rot
            s.speed = s32(s.speed - 8)
            self.set_velocity(s)
            s.x_pos, s.y_pos, s.z_pos = s32(s.x_pos + s.x_vel), s32(s.y_pos + s.y_vel), s32(s.z_pos + s.z_vel)
        elif self.dock_status == DOCKING_FIXED:
            s.x_pos, s.y_pos, s.z_pos = x, y, z
            for k in ('x_vel', 'y_vel', 'z_vel', 'x_rot', 'y_rot', 'z_rot', 'speed'):
                setattr(s, k, getattr(m, k))
            if s.fire_request != WEAPON_NOTHING:
                self.dock_status, self.dock_counter = DOCKING_EXIT, 0
        if self.dock_counter > 0:
            self.dock_counter -= 1

    def collision_update(self):
        self.dock_this_frame = 0                                        # Update_Frame.c:686
        super().collision_update()

    def player_out(self):
        return self.dock_status == DOCKING_OUT

    def docked_view(self):
        return None if self.player_out() else self.by_addr[self.dock_ship].d

    def status_updatestatus(self, score_before):
        st = self.status
        super().status_updatestatus(score_before)
        if st == C.STATUS_CONTINUE and self.docked != 0:                # SF_Status.c:166-196
            if self.flag_allshipdead == 0 and self.flag_defendland == 0:
                raise NotImplementedError('docked with nothing left to do, the mission is over: change the scenario')
            self.by_addr[self.docked].d.special_data.side = SDB_SIDE_FRIEND

    def respawn(self):
        if not self.suspended():
            raise NotImplementedError('the mission is over (free flight goes on here): change the scenario')
        super().respawn()

    # ---------------------------------------------------------------- SF_Control.c control_registerdeath
    def control_registerdeath(self, n):
        sd, t = n.d.special_data, n.d.type >> 4
        if t == BIG_SHIP:
            self.add_score(self.ship_scores[n.d.type])
            if sd.side == SDB_SIDE_ENEMY:
                self.enemy_aircount += 1
            self.count('big_ship_deaths')
        elif t == SATELLITE:                                            # no score (Explosion.c:322-326), whatever its record says
            if sd.side == SDB_SIDE_ENEMY:
                self.enemy_aircount += 1
            self.count('satellite_deaths')
        elif t == CAR:
            self.add_score(self.ship_scores[n.d.type])
            if sd.side == SDB_SIDE_ENEMY:
                self.enemy_aircount += 1
            self.count('car_deaths')
        if self.docked == addr(n):                                      # 202
            self.docked = 0
        super().control_registerdeath(n)
        if isinstance(sd, Sdb):
            sd.alive = 0
            if sd.formation != 0:                                       # (the word stays, nobody reads it again)
                self.formation[sd.formation] = 0
                self.count('wingman_dies')
            if sd.kill in (KILL_MUSTSURVIVE, KILL_MUSTSURVIVEFLIGHT):
                self.camera.lost = n.d.x_pos, n.d.y_pos, n.d.z_pos
                self.control_gameover()
            elif sd.kill in (KILL_MUSTDIE, KILL_MUSTSTOPFLIGHT):
                self.flag_allshipdead -= 1
                self.count('targets_destroyed')


# ------------------------------------------------------------------------------------------------------------------
# the battle that the game plays by itself (Star3000.c:1222 game_demo): 'D/2', every ship of the mission file, nobody flies

TRACKING, FLYBY = 'tracking', 'flyby'               # CAMERA_TRACKING, CAMERA_FLYBY
CAMERA_NUMBER = {CHASE: 0, COCKPIT: 1, TRACKING: 2, FLYBY: 3}           # Camera_Struct.h
LASER_LEVEL_AT = 0x3b19c + 12                       # `ships` in the released executable (Star3000, an AIF linked at 0), first slot
SHIP_STACK = 228                                    # sizeof(ship_stack)


BATTLES = ('D/2',)
# the original's; two more that together reach what it does not (every camera on a big ship, the ground under each camera, fighters and
# missiles that go on after a slot which somebody else has by now)
BATTLE_SEEDS = ((1023, 1023), (418871, 1316231), (1047170, 3290462))
BATTLE_FRAMES = 7745                                # 240 x 32, then 64 of STATUS_GAMEOVERWAIT


def laser_level(slot):
    """Laser_Control.c:423: level 255 takes bits 5 to 7 of the ship's address. The address comes from the released executable;
    its image starts at a multiple of 256, so these bits do not depend on where the console loads it"""
    return (LASER_LEVEL_AT + SHIP_STACK * slot) >> 5 & 7


class BattleCamera(Camera):
    """camera[0], steered by game_demo (Star3000.c:1276-1330), any ship in the picture (Draw_Frame.c:29-391)"""

    def __init__(self, sim):
        super().__init__(sim)
        self.type, self.last_type = TRACKING, CHASE                     # last_camera is 0 at power-on
        self.ship = None                                                # view_ship
        self.ship_gen = 0
        self.side, self.instance = 1, 0                                 # view: 1 friends, 2 enemies
        self.cut_view = self.cut_type = 128                             # timeout_cameraview, timeout_cameratype
        self.swivel = self.x_rot = self.counter = 0
        self.last_ship = None                                           # ship_viewed_last_frame

    def search(self, instance):
        """SF_Control.c:431-528 control_searchcamera"""
        if instance < 0:
            instance = 255
        n, found, k = -1, None, self.sim.ships.start
        want = SDB_SIDE_FRIEND if self.side == 1 else SDB_SIDE_ENEMY
        while k.status == 1 and n < instance:
            sd = k.d.special_data
            if sd is not None and k is not self.sim.pnode and side_of(sd) == want:
                n, found = n + 1, k
            k = k.next
        if n == instance:
            self.instance, self.ship, self.ship_gen = instance, found, self.sim.gen[addr(found)]
        elif n >= 0:
            self.search(0)
        else:
            raise NotImplementedError('no ship of that side is left: the camera waits for one')

    def choose(self):
        """what game_demo does before update_frame"""
        rnd, sim = self.sim.rand, self.sim
        self.cut_view -= 1
        if self.cut_view < 0:                                           # 1277: not while the ship is in trouble
            if self.ship.d.shields > 32:
                if rnd() & 63:
                    self.cut_view = 128
                    self.side = 1 + (rnd() & 1)
                    self.search(self.instance + 1)
                    sim.count('cut_ship')
                else:
                    sim.count('cut_ship_later')
            else:
                sim.count('cut_ship_in_trouble')
        self.cut_type -= 1
        if self.cut_type < 0:
            if rnd() & 63:
                self.cut_type = 128
                r = rnd() & 7
                if r >= 5:
                    self.type = TRACKING
                elif r >= 2:
                    self.type = FLYBY
                elif r == 1:
                    self.x_rot = 0 if (rnd() & 1) == 0 else HALF
                    self.type = CHASE
                    self.swivel = 64 if (rnd() & 3) == 3 else 0
                    sim.count('cut_swivel_%d' % self.swivel)
                else:
                    self.type = COCKPIT
                sim.count('cut_to_' + self.type)
            else:
                sim.count('cut_type_later')
        if self.swivel > 0:
            self.swivel -= 1
            self.x_rot += 16 << 10

    def draw_frame(self):
        sim, node = self.sim, self.ship
        v = node.d
        if sim.gen[addr(node)] != self.ship_gen:                        # the guard: the slot belongs to somebody else
            sim.stale += 1
            sim.count('stale_camera')
        elif node.status != 1:
            sim.count('camera_on_a_dead_ship')
        ground, big = sim.which_set != SPACE_GFX, (v.type >> 4) == BIG_SHIP
        if self.type in (TRACKING, FLYBY):
            self.last_ship = None
            if self.type == TRACKING:                                   # 207-223
                b = 30 if big else 28
                self.x, self.y, self.z = (s32((asr(q, b) << b) + (1 << (b - 1))) for q in (v.x_pos, v.y_pos, v.z_pos))
            elif self.type != self.last_type or self.counter < 0:       # 228-281
                out = []
                for q, vel in ((v.x_pos, v.x_vel), (v.y_pos, v.y_vel), (v.z_pos, v.z_vel)):
                    t = ((sim.rand() & 127) + 128) << (18 if big else 16)
                    if (sim.rand() & 1) == 0:
                        t = -t
                    out.append(s32(q + s32(vel << (6 if big else 4)) + t))
                self.x, self.y, self.z = out
                self.counter = 128 if big else 32
                sim.count('flyby_placed_%s' % ('big' if big else 'small'))
            if ground:                                                  # 319-325
                g = s32(sim.find_ground_height(self.x & M32, self.y & M32))
                if self.z < s32(g + (1 << 24)):
                    self.z = s32(g + (1 << 24))
                    sim.count('camera_ground_%s' % self.type)
        else:
            if self.type == CHASE:
                self.chase(v)
            if ground:                                                  # 337-361
                g = s32(sim.find_ground_height(self.x & M32, self.y & M32))
                if self.z < s32(g + (1 << 21)):
                    self.z = s32(g + (1 << 21))
                    if self.type == CHASE:
                        sim.count('camera_ground')
        if self.type == COCKPIT:                                        # 363-383
            self.x, self.y, self.z = self.at(v, 0, 0, 1 << 20, v.x_rot, v.y_rot, v.z_rot)
            self.last_ship = None
        self.viewed = self.type == COCKPIT
        self.engine_zoom += asr(v.thrust_control, 6)                    # 389-391
        self.engine_zoom -= asr(self.engine_zoom, 4)
        self.near_by_ships()
        self.last_type = self.type
        self.counter -= 1
        sim.count('frames_%s_%s' % (self.type, 'big' if big else 'small' if (v.type >> 4) == SMALL_SHIP else 'other'))

    def chase(self, v):
        """69-192 for any ship, or for whatever took its slot"""
        if v.type >= len(self.sim.gr.ships):
            raise NotImplementedError('the chase camera behind a wreck part %d: its size is read behind the table' % v.type)
        big, weapon = (v.type >> 4) == BIG_SHIP, (v.type >> 4) == WEAPON
        cy = v.y_rot & ROT_LIMIT                                        # 78-85
        if cy > HALF:
            cy -= FULL
        cy = asr(s32(cy * COS((self.x_rot & ROT_LIMIT) >> 10)), 12) & ROT_LIMIT
        zr = asr(v.z_rot, 10)
        size = s32((1 << 22) + self.sim.gr.ships[v.type].raw[0]) >> 12
        back = asr(s32(1100 * size), 10)
        x = asr(s32(v.y_control * SIN(zr)), 2 if big else 1)            # 91-116
        y = s32(-(back + self.engine_zoom) << 12)
        z = s32(s32(asr(back, 2) * COS(0)) + asr(s32(v.y_control * COS(zr)), 4 if big else 3))
        if weapon:                                                      # 118-130
            x, z = 0, s32(asr(back, 2) * COS(0))
        cx = (512 + asr(self.x_rot, 10) + asr(v.x_rot, 10)) & 1023      # 131-132
        cy = asr(cy, 10)
        if self.last_ship is self.ship:                                 # 134-160
            t = cx - self.last_x_rot
            if t > 512:
                t -= 1024
            if t < -512:
                t += 1024
            if t > 32:
                t -= asr(t - 32, 1)
                if t > 48:
                    t -= asr(t - 48, 1)
                if t > 64:
                    t = 64
            if t < -32:
                t -= asr(t + 32, 1)
                if t < -48:
                    t -= asr(t + 48, 1)
                if t < -64:
                    t = -64
            cx = (self.last_x_rot + t) & 1023
        self.last_x_rot = cx
        self.x, self.y, self.z = self.at(v, x, y, z, ((cx - 512) << 10) & ROT_LIMIT, cy << 10, 0)     # 166-176
        self.last_ship = self.ship

    def near_by_ships(self):
        """the ship whose cockpit it is keeps its flag (Draw_Land.c:151)"""
        keep = self.ship.d.can_see
        super().near_by_ships()
        if self.viewed:
            self.ship.d.can_see = keep


class DemoBattle(MissionFighters):
    """game_demo's loop. Seeds other than the original's 1023, 1023 (control_startmission sets them, so the original plays the
    same battle every time) are written after arm_randominit, on both sides"""

    def __init__(self, mid, seeds=None):
        super().__init__(mid)
        self.player_perf = Perf(C.RESET_PERF, 'normal')
        self.camera = BattleCamera(self)
        self.mission_timer = self.mission['mission_timer_file']
        self.starting = False
        if seeds:
            self.rng.s1, self.rng.s2 = seeds

    def boot(self):
        """control_startmission; unlike game_play there is no update_frame before the loop"""
        self.starting = True
        super().boot()
        self.starting = False
        self.status_register(C.STATUS_ZOOMIN, 256, 8)                   # SF_Control.c:139
        self.camera.search(0)                                           # Star3000.c:1246-1249
        self.formation_mode = FORMATION_AGGRESSIVE

    def setup(self, relocate=True):
        C.suspenditem(self.ships, self.pnode)                           # SF_War.c:146: the player is out of the list
        super().setup(relocate)

    def update_frame(self):
        if not self.starting:
            super().update_frame()

    def small_fighter_lasers(self, n):
        w = n.d.performance.weapons
        if w[W_LASER] != 255:
            return super().small_fighter_lasers(n)
        w[W_LASER] = laser_level(n.id)
        super().small_fighter_lasers(n)
        w[W_LASER] = 255

    def control_registerdeath(self, n):
        s = n.d
        if (s.type >> 4) != SMALL_SHIP:
            return super().control_registerdeath(n)
        self.add_score(self.ship_scores[s.type])                        # Explosion.c:322-326
        s.shields = s.performance.shields << 5                          # SF_Control.c:229-241: it comes back somewhere else
        s.damage = s.damage_counter = 0
        s.x_pos = s32(self.rand())
        s.y_pos = s32(self.rand())
        s.z_pos = (50 + (self.rand() & 15)) << 24
        self.count('returned_%s' % ('friend' if side_of(s.special_data) == SDB_SIDE_FRIEND else 'enemy'))
        self.event('returned', n.id)

    def status_updatestatus(self, score_before):
        """SF_Status.c: what combat_sim leaves out, the zoom-in at the start and the mission timer"""
        st = self.status
        over = st == STATUS_GAMEOVERWAIT and self.status_count - self.status_dec < 0
        if over:
            self.status = C.STATUS_GAMEOVER                             # not combat_sim's new game
        super().status_updatestatus(score_before)
        if self.clock2 == 0 and self.mission_timer > 0:                 # 105-114
            self.mission_timer -= 1
            if self.mission_timer <= 0:
                self.control_gameover()
        if st == C.STATUS_ZOOMIN and self.status_count < 0:             # 138-145
            self.status_register(C.STATUS_CONTINUE, 32, 1)
            self.display_lives = 32
        elif over:
            self.status_register(C.STATUS_GAMEOVER, 0, 0)

    def tick(self, ops=()):
        d0 = self.rng.draws
        self.camera.choose()
        super().tick(ops)                                               # update_frame, status_updatestatus, draw_frame
        return self.rng.draws - d0


# ------------------------------------------------------------------------------------------------------------------
# state rows and the fixture's format

FIGHTER_WORDS = ('index', 'type', 'x_pos', 'y_pos', 'z_pos', 'x_rot', 'y_rot', 'z_rot', 'x_dir', 'y_dir', 'x_vel', 'y_vel',
                 'z_vel', 'speed', 'x_control', 'y_control', 'z_control', 'thrust_control', 'z_roller', 'misc_counter',
                 'counter', 'fire_request', 'last_fire_request', 'shields', 'damage', 'damage_counter', 'can_see', 'command',
                 'command_counter', 'attacker_rating', 'aim_counter', 'aim_x_vel', 'aim_goto_x', 'aim_goto_y', 'aim_goto_z',
                 'aim_x_rot', 'aim_y_rot', 'aim_z_rot', 'owner', 'target', 'what_hit_me', 'who_hit_me')
REFS = {'owner': 'who_owns_me', 'target': 'target', 'what_hit_me': 'what_hit_me', 'who_hit_me': 'who_hit_me'}
KEY_PLAYER, KEY_LIST, KEY_GONE = 1 << 20, (1 << 20) + 1, (1 << 20) + 255
VECTOR_FIELDS = C.FRAME_FIELDS + ('flight_fnv', 'cam_x', 'cam_y', 'cam_z', 'viewed', 'nfighters', 'fighters_fnv',
                                  'enemy_aircount')


def fighter_rows(sim):
    live = sim.ships.active()
    place = {addr(n): KEY_LIST + i for i, n in enumerate(live)}
    place[PLAYER_ADDR] = KEY_PLAYER

    def key(v):
        v = s32(v)
        return v if v < 16384 else place.get(v, KEY_GONE)
    out = []
    for i, n in enumerate(live):
        s = n.d
        if (s.type >> 4) == SMALL_SHIP:
            out.append([i] + [key(getattr(s, REFS[w])) if w in REFS else s32(getattr(s, w)) for w in FIGHTER_WORDS[1:]])
    return out


def vector(sim, frame, draws):
    mission = isinstance(sim, MissionFighters)
    c, rows = sim.camera, mission_rows(sim, sparse=sim.sparse) if mission else fighter_rows(sim)
    return C.frame_vector(sim, frame, draws) + [
        s32(C.words_fnv(F.state_words(sim))), c.x, c.y, c.z, int(c.viewed), len(rows), C.rows_fnv(rows),
        sim.enemy_aircount] + ([sim.flag_allshipdead, sim.friendly_fire] if mission else []), rows


# a mission's fixtures: the big ships have rows too, and every row has its data block's words and the targets
MISSION_WORDS = FIGHTER_WORDS + ('goto_x', 'goto_y', 'goto_z', 'target2', 'target3', 'control_mode', 'side', 'command_address',
                                 'flightpath_point', 'distance_check', 'bomb_todrop', 'bomb_timer', 'target_counter')
MISSION_VECTOR_FIELDS = VECTOR_FIELDS + ('flag_allshipdead', 'friendly_fire')
# words that nothing reads for a ship that is not small: 0 in the sparse files
NOT_BIG = ('x_dir', 'y_dir', 'z_control', 'thrust_control', 'command', 'command_counter', 'attacker_rating', 'aim_counter',
           'aim_x_vel', 'aim_goto_x', 'aim_goto_y', 'aim_goto_z', 'aim_x_rot', 'aim_y_rot', 'aim_z_rot')
ROWS_EVERY = 16                                     # the sparse files: the ships' rows of every 16th frame, a checksum of them in every one


def mission_rows(sim, raw=False, sparse=False):
    """raw: a pointer to a slot that was given to another ship names that ship, as in the C (the battles)"""
    live = sim.ships.active()
    place = {addr(n): KEY_LIST + i for i, n in enumerate(live)}
    place[PLAYER_ADDR] = KEY_PLAYER
    key = lambda v: s32(v) if s32(v) < 16384 else place.get(s32(v), KEY_GONE)  # noqa: E731
    out = []
    for i, n in enumerate(live):
        s = n.d
        if (s.type >> 4) not in (SMALL_SHIP, BIG_SHIP, SATELLITE, CAR):
            continue
        r = [i] + [key(getattr(s, REFS[w])) if w in REFS else s32(getattr(s, w)) for w in FIGHTER_WORDS[1:]]
        r += [s32(s.goto_x), s32(s.goto_y), s32(s.goto_z), key(s.target2), key(s.target3)]
        for k in () if raw else sim.reused(n):          # it holds a ship that is gone, whoever has the slot now
            r[(FIGHTER_WORDS.index('target'), len(FIGHTER_WORDS) + 3, len(FIGHTER_WORDS) + 4)[k]] = KEY_GONE
        o = s.who_owns_me
        if not raw and o != addr(n) and o in sim.gen and sim.owner_gen.get(addr(n), sim.gen[o]) != sim.gen[o]:       # the same for its carrier or leader
            r[FIGHTER_WORDS.index('owner')] = KEY_GONE
        if not raw and sim.hit_by_reused(n):
            r[FIGHTER_WORDS.index('who_hit_me')] = KEY_GONE
        sd = s.special_data
        if sd == PLEB:
            r += [0, 0, key(sim.pleb_target), 0, 0, 0, 0, 0]
        else:
            r += [sd.mode, sd.side, 0 if sd.mode == MODE_FLIGHTPATH else key(sd.command), sd.point, sd.dist, sd.bombs,
                  sd.bomb_timer, sd.target_counter]
        if sparse and (s.type >> 4) != SMALL_SHIP:
            for w in NOT_BIG:
                r[MISSION_WORDS.index(w)] = 0
        out.append(r)
    return out


FORMAT = {
    'purpose': 'Reference runs for the port of the enemy fighters (tools/fighter_sim.py --make-fixtures). Written from the '
               'C/asm and the original data, checked against the original\'s machine code, not against any JS.',
    'how to replay': '1. new game on `map` as tests/flight_oracle_test.js does it (the player flies, every gameplay option '
                     'off), hangar capacity, ship type and performances from `mission`, the player\'s performance block from '
                     'the scenario\'s player_perf (set before the boot). 2. boot (row 0 = after the pre-loop update_frame). '
                     '3. per frame f = 1..frames: set can_see from the camera of row f-1 (see camera), apply the inputs of '
                     'frame f, update_frame + status_updatestatus, compare with row f.',
    'vec': 'zlib + base64 of int32 rows [row k = after frame k], written as 4 byte planes per column (all low bytes of column '
           '0, then its next byte plane, ...), columns = vec_fields. Up to `draws` they are the columns of '
           'tests/fixtures/combat_*.json (its "checksum" text explains them; draws = arm_random draws in the frame). s1, s2 '
           '= the random generator after the frame. flight_fnv = FNV-1a over the player\'s words of '
           'tests/fixtures/flight_*.json (format.words). enemy_aircount = status.enemy_aircount.',
    'ships_fnv': 'as in combat_*.json, a small ship (type 16..19) is the row [type, x, y, z, shields].',
    'fighters': 'zlib + base64 of int32 rows as byte planes like vec: [frame, words...] with fighter_words, one row per live '
                'small ship after each frame, in list order. index = its place in the ships list (0 = first entry). '
                'References (owner, target, what_hit_me, who_hit_me) are keys: -1, 0 or a grid ref 0..16383 as they are, '
                '1048576 = the player, 1048577 + i = entry i of the ships list after the frame, 1048831 = an entry that is '
                'gone. who_hit_me and what_hit_me are cleared and set inside collision_update. nfighters rows per frame; '
                'fighters_fnv = FNV-1a over the frame\'s rows without the frame number.',
    'camera': 'cam_x, cam_y, cam_z = the camera after frame k\'s draw pass (row 0: no picture yet, every can_see is 0). It decides '
              'can_see for frame k+1 (Draw_Land.c:144-290): a small ship is seen if the largest of |x|, |y|, |z| of '
              's32(ship - camera) is <= 1<<29 (32 cells); the player if all three are < 1<<29, unless viewed = 1 (cockpit '
              'camera: the flag keeps its value). can_see gates the thruster draws (Ship_Control.c:477), so it moves the '
              'random stream.',
    'inputs': 'zlib + base64 of JSON: rows [frame, op, ...], applied in order before that frame. ["pose", x_pos, y_pos, z_pos, '
              'x_rot, y_rot, z_rot, x_dir, y_dir, speed]; ["stick", x, y, z, thrust] = these control values, persists; '
              '["keys", mask] = digital pad (flight_*.json); ["fire", weapon id or null], persists; ["shields", n]; '
              '["ammo", i, n] = performance.weapons[i] of the block flown; ["pods", n] = add_wing_pod n times; ["target", i '
              'or null] = the player\'s lock: entry i of the ships list; ["view", "chase" or "cockpit"] = camera from this '
              'frame\'s picture on.',
    'deltas': 'as in combat_*.json: per frame u16 n + n x (u16 index, u8 value) for the poly map, the same for the collision '
              'map (hangar capacities are in it: cell x+1 of a hangar), u32 n + n x (u16, u8) for the height map; base = boot.',
    'events': '[frame, what, ...]: launch (hangar grid ref, type, command), attack (the climb is over, the AI takes over), '
              'run_away, back_to_attack, death. For reading, not for comparing.',
}


MISSION_FORMAT = dict(FORMAT, **{
    'how to replay': '1. new game of the mission `mission.id`: of its ships only the enemy fighters (type 16..19, side ENEMY) and '
                     'the big ships on a flight path, in file order (`mission.ships` = their places in the file); not docked, '
                     'nothing to destroy on the ground, status CONTINUE, no docking. The player\'s performance block from '
                     'the scenario\'s player_perf (set before the boot). 2. and 3. as in the free flights\' files.',
    'vec': FORMAT['vec'] + ' flag_allshipdead = the ships that still have to be destroyed, friendly_fire = status.friendly_fire.',
    'fighters': FORMAT['fighters'].replace('one row per live small ship', 'one row per live small or big ship') +
                ' The words after counter: goto_x, goto_y, goto_z; target2, target3 (keys); the ship\'s data block (ship_sdb): '
                'control_mode (0 attack, 1 flight path, 2 formation), side (0 friend, 1 enemy), command_address (a key; 0 on a flight path), '
                'flightpath_point, distance_check, bomb_todrop, bomb_timer, target_counter. A fighter from a hangar has the '
                'shared block: 0, 0, its target, 0, 0, 0, 0, 0.',
    'camera': FORMAT['camera'] + ' A big ship is seen while all three are < 1<<30, a ship with a cloaking device that nobody '
              'has hit always.',
    'inputs': FORMAT['inputs'] + ' ["hit", i, n] = the shields of entry i of the ships list become n.',
})
SPARSE_FORMAT = {k: v for k, v in dict(MISSION_FORMAT, **{
    'how to replay': MISSION_FORMAT['how to replay'].replace('of its ships only the enemy fighters (type 16..19, side ENEMY) and '
                     'the big ships on a flight path, in file order (`mission.ships` = their places in the file)',
                     'of its ships the ones in `mission.ships` (their places in the file), in file order')
                    .replace('; not docked,', '; not docked but where `mission.starting_docked` is 1,').replace(', no docking.', '.'),
    'fighters': MISSION_FORMAT['fighters'].replace('after each frame, in list order',
                                                   'after frame 0, %d, %d ..., in list order' % (ROWS_EVERY, 2 * ROWS_EVERY))
                .replace('side (0 friend, 1 enemy)', 'side (0 enemy, 1 friend)')
                .replace('live small or big ship', 'live small ship, big ship, satellite or vehicle') +
                ' In every other frame only fighters_fnv is there. Words of a ship that is not small and that nothing reads are 0: ' +
                ', '.join(NOT_BIG) + '.',
    'inputs': MISSION_FORMAT['inputs'] + ' ["rates", b, laser, missile, launch] = these rates in the mission\'s performance block b. '
              '["move", i, x, y, z] = entry i of the ships list is there.',
}).items() if k != 'deltas'}


# a battle is long: one checksum per group of things and frame, the ships' rows every BATTLE_ROWS frames
BATTLE_ROWS, BATTLE_MAPS = 128, 32
BATTLE_FIELDS = ('s1', 's2', 'draws', 'status', 'status_count', 'clock2', 'mission_timer', 'score', 'nships', 'ships_fnv',
                 'rows_fnv', 'nlasers', 'lasers_fnv', 'effects_fnv', 'player_fnv', 'maps_fnv', 'cam_x', 'cam_y', 'cam_z',
                 'cam_type', 'cam_ship', 'cam_view', 'cam_instance')
BATTLE_FORMAT = {
    'purpose': 'The battle D/2 that the game plays by itself (Star3000.c:1222 game_demo), all of it, for some random seeds '
               '(tools/fighter_sim.py --make-fixtures). Written from the C/asm and the original data, equal in every frame to '
               'the original\'s own game_demo() in machine code (tools/arm_referee.py battles), not made from any JS.',
    'how to replay': '1. new game of the mission with all its ships, the player suspended, performance as after a new game, every '
                     'gameplay option off. The random generator starts at `seeds` (the original: 1023, 1023). 2. row 0 = after '
                     'control_startmission and game_demo\'s first camera, no frame before the loop. 3. per frame: the camera\'s '
                     'choices, update_frame, status_updatestatus, draw_frame (the fly-by camera draws there; can_see for the next '
                     'frame), compare. The last frame is the one that ends the battle.',
    'vec': 'zlib + base64 of int32 rows, written as 4 byte planes per column like fighters_*.json, columns = vec_fields. s1, s2 = the '
           'random generator, draws = its calls in the frame. ships_fnv, lasers_fnv as in combat_*.json (its "checksum" text); '
           'effects_fnv = FNV-1a over the smokes\', pieces\' and explosions\' words of combat_*.json one after the other; '
           'player_fnv = flight_fnv of fighters_*.json; maps_fnv = FNV-1a over the height, poly and collision map every %d '
           'frames, else 0. cam_type 0 chase, 1 cockpit, 2 tracking, 3 fly-by; cam_ship = the ship it watches, a key; cam_view 1 '
           'friends, 2 enemies; cam_instance = status word of control_searchcamera.' % BATTLE_MAPS,
    'rows': 'every %dth frame: [frame, words...], one row per live small or big ship as in the missions\' fighters_*.json '
            '(fighter_words); rows_fnv = FNV-1a over the same rows in every frame.' % BATTLE_ROWS,
    'references': 'keys as in fighters_*.json, but by slot: the C keeps raw pointers, so a missile, a fighter or the camera that goes '
                  'on after a dead ship reads whatever has its place in memory (1048576 the player, 1048577 + i entry i of the '
                  'ships list, 1048831 a place that is free). A free place is taken by the next entry; the place freed last goes first.',
    'laser level 255': 'the performance block says "bits 5 to 7 of the ship\'s address": level_by_slot[slot], slot 0 = the player.',
}


def battle_vector(sim, draws):
    c, live = sim.camera, sim.ships.active()
    rows = mission_rows(sim, raw=True)
    where = KEY_LIST + live.index(c.ship) if c.ship in live else KEY_GONE
    maps = fnv1a(bytes(sim.h) + bytes(sim.poly) + bytes(sim.coll)) if sim.frame_no % BATTLE_MAPS == 0 else 0
    lasers = sim.laser_rows()
    return [sim.rng.s1, sim.rng.s2, draws, sim.status, sim.status_count, sim.clock2, sim.mission_timer, sim.score, len(live),
            C.rows_fnv(sim.ship_rows()), C.rows_fnv(rows), len(lasers), C.rows_fnv(lasers),
            C.rows_fnv(sim.smoke_rows() + sim.bit_rows() + sim.expl_rows()), s32(C.words_fnv(F.state_words(sim))), maps,
            c.x, c.y, c.z, CAMERA_NUMBER[c.type], where, c.side, c.instance], rows


def battle_block(j):
    """-> what the fixture stores for one battle"""
    mid, seeds = j
    sim = DemoBattle(mid, seeds)
    sim.boot()
    v, rows = battle_vector(sim, sim.rng.draws)
    vecs, kept = [v], [[0] + r for r in rows]
    while sim.status != C.STATUS_GAMEOVER:
        v, rows = battle_vector(sim, sim.tick())
        vecs.append(v)
        if sim.frame_no % BATTLE_ROWS == 0:
            kept += [[sim.frame_no] + r for r in rows]
    if sim.frame_no != BATTLE_FRAMES:
        raise RuntimeError('%s %s ends after %d frames' % (mid, seeds, sim.frame_no))
    return {'seeds': list(seeds), 'frames': sim.frame_no, 'vec': F.b64z(F.planes(vecs)), 'nrows': len(kept),
            'rows': F.b64z(F.planes(kept)), 'most_ships': sim.cov['max_ships'],
            'coverage': {k: sim.cov[k] for k in sorted(sim.cov)}}


def battle_path(mid, outdir=None):
    return os.path.join(outdir or FIXDIR, 'battle_%s.json' % mid.replace('/', ''))


def make_battles(outdir=FIXDIR, log=print):
    from multiprocessing import Pool
    for mid in BATTLES:
        with Pool(len(BATTLE_SEEDS)) as pool:
            blocks = pool.map(battle_block, [(mid, q) for q in BATTLE_SEEDS])
        missing = [k for k in BATTLE_REQUIRED if not any(b['coverage'].get(k) for b in blocks)]
        if missing:
            raise RuntimeError('coverage lost: %s' % missing)
        sim = DemoBattle(mid)
        fx = {'what': 'Oracle runs of a battle that the original plays by itself. Replayed by tests/battle_test.js.',
              'map': sim.mapname, 'graphics': D.graphics_for(sim.mapname), 'mission': dict(sim.mission),
              'format': BATTLE_FORMAT, 'vec_fields': list(BATTLE_FIELDS), 'fighter_words': list(MISSION_WORDS),
              'level_by_slot': [laser_level(k) for k in range(64)], 'battles': blocks}
        with open(battle_path(mid, outdir), 'w', newline='\n') as fh:
            json.dump(fx, fh, indent=1)
            fh.write('\n')
        for b in blocks:
            log('%s %s: %d frames, %d ships at most, %d returned' % (mid, b['seeds'], b['frames'], b['most_ships'],
                b['coverage']['returned_friend'] + b['coverage']['returned_enemy']))
        log('  -> %s  %d bytes' % (os.path.relpath(battle_path(mid, outdir), ROOT), os.path.getsize(battle_path(mid, outdir))))


SPARSE = ('T/7', 'M/3', 'M/1', 'T/4', 'T/1', 'H/5', 'E/4', 'E/5', 'E/15', 'H/7')                       # the missions with sparse files: all but the first five


def fresh(name):
    """a free flight over a map, or a mission file's own ships ('T/10'), or a demo battle ('D/2')"""
    if name.startswith('D/'):
        return DemoBattle(name)
    return MissionFighters(name) if '/' in name else Fighters(name)


def booted(mapname, perf):
    """a new game with the player's performance block perf, after the pre-loop frame (Star3000.c:593)"""
    sim = fresh(mapname)
    sim.player_perf = Perf(perf, 'normal')
    sim.boot()
    return sim


class Runner:
    """runs a scenario script, records what the fixture stores"""

    def __init__(self, mapname, perf, trace=None, salt=0):
        sim = self.sim = booted(mapname, perf)
        self.perf = perf
        self.trace = trace
        self.inputs = []
        v, rows = vector(sim, 0, sim.boot_draws)
        self.vecs, self.rows = [v], [[0] + r for r in rows]
        self.deltas = bytearray()
        self.base = self.prev = self.maps()
        self.stale_frames = []
        self.r = XorShift32(0xF1660000 + salt * 65536 + fnv1a(mapname.encode()) % 65536)

    def maps(self):
        s = self.sim
        return bytes(s.poly), bytes(s.coll), bytes(s.h)

    @property
    def p(self):
        return self.sim.player

    def frame(self, ops=()):
        sim = self.sim
        f = sim.frame_no + 1
        ops = [list(o) for o in ops]
        if ops:
            self.inputs.append([f] + ops)
        stale = sim.stale
        draws = sim.tick(ops)
        if sim.stale != stale:
            self.stale_frames.append(f)
        v, rows = vector(sim, f, draws)
        self.vecs.append(v)
        self.rows += [[f] + r for r in rows]
        cur, d = self.maps(), []
        for a, b, w in zip(self.prev, cur, (128, 128, 256)):
            d.append(C._diff(a, b, w))
        for k, fmt in ((0, '<H'), (1, '<H'), (2, '<I')):
            self.deltas += struct.pack(fmt, len(d[k])) + b''.join(struct.pack('<HB', i, cur[k][i]) for i in d[k])
        if self.trace and self.trace[0] <= f <= self.trace[1]:
            print(trace_text(self, f, ops, v, rows))
        self.prev = cur

    # ---- helpers for the scripts
    def fighters(self, attack=False):
        """[(list index, ship)]"""
        return [(i, n.d) for i, n in enumerate(self.sim.ships.active()) if (n.d.type >> 4) == SMALL_SHIP and
                n.d.shields > 0 and (not attack or n.d.attacker_rating == AI_RATING)]

    def place(self, s):
        return [n.d for n in self.sim.ships.active()].index(s)

    def big(self):
        return [n.d for n in self.sim.ships.active() if (n.d.type >> 4) == BIG_SHIP and n.d.shields > 0]

    def count_type(self, t):
        return sum(1 for n in self.sim.ships.active() if n.d.type == t)

    def dist(self, s, p=None):
        p = p or self.p
        return max(abs(s32(s.x_pos - p.x_pos)), abs(s32(s.y_pos - p.y_pos)), abs(s32(s.z_pos - p.z_pos)))

    def pose(self, x, y, z, xr, yr=0, zr=0, speed=1024):
        xr, yr, zr = xr & ROT_LIMIT, yr & ROT_LIMIT, zr & ROT_LIMIT
        return ['pose', s32(x), s32(y), s32(max(z, s32(self.sim.find_height(x & M32, y & M32)) + (1 << 22))), xr, yr, zr, xr, yr,
                speed]

    def behind(self, s, cells, ahead=0, speed=None, side=0):
        """a pose `cells` behind the ship s (or in front of it: cells < 0), nose on the point `ahead` frames in front of it"""
        i = asr(s.x_dir, 10)
        x = s32(s.x_pos + (SIN(i) * cells << 12) + (COS(i) * side << 12))
        y = s32(s.y_pos + (COS(i) * cells << 12) - (SIN(i) * side << 12))
        z = max(s32(self.sim.find_height(x & M32, y & M32)) + CELL, s.z_pos + (CELL >> 1))
        tx, ty, tz = s.x_pos + s.x_vel * ahead, s.y_pos + s.y_vel * ahead, s.z_pos + s.z_vel * ahead
        xr, yr, _ = target_finder(x, y, z, s32(tx), s32(ty), s32(tz))
        return self.pose(x, y, z, xr, yr, 0, s.speed if speed is None else speed)

    def care(self, floor=60):
        """fresh shields before they run out"""
        return [['shields', self.p.performance.shields << 5]] if self.sim.alive() and self.p.shields < floor else []


def trace_text(run, f, ops, v, rows):
    sim = run.sim
    text = C.trace_text(sim, f, ops, v[:len(C.FRAME_FIELDS)], run.prev)
    text += '\n  FL ' + ' '.join('%s=%d' % kv for kv in zip(F.WORDS, F.state_words(sim)))
    text += '\n  CAM %d,%d,%d viewed=%d aircount=%d' % (sim.camera.x, sim.camera.y, sim.camera.z, sim.camera.viewed,
                                                         sim.enemy_aircount)
    for k, r in enumerate(rows):
        text += '\n  FI%d ' % k + ' '.join('%s=%d' % kv for kv in zip(MISSION_WORDS, r))
    return text


# ------------------------------------------------------------------------------------------------------------------
# the scenarios (scripts that read the oracle's state; the inputs they make are stored in the fixture)

STOCK = (4, 4, 4, (3, 10, 10, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0))
STRONG = (5, 5, 7, (7, 50, 50, 5, 200, 20, 20, 5, 0, 0, 0, 0, 0))


def around(run, xc, yc, radius, z_cells, speed):
    """a pose on a circle of `radius` cells around an object cell, flying along it"""
    a = run.r.below(1024)
    x, y = s32((xc << 25) + (SIN(a) * radius << 12)), s32((yc << 25) + (COS(a) * radius << 12))
    return run.pose(x, y, z_cells << 24, ((a + 256) & 1023) << 10, 0, 0, speed)


def scn_launch(run, frames=1000):
    """four runways and two south launch decks round object cell (117, 111), all on sea level (their ships start under
    the water line and bounce at once). The player drifts past at 8..30 cells: launches, taxi, take-off and climb, the
    first attacks, run away and back. From frame 700 on it is far away now and then (the far and middle thrust rules)."""
    r = run.r
    for f in range(1, frames + 1):
        ops = run.care()
        if run.sim.alive():
            if f % 110 == 1:
                far = f > 700 and (f // 110) % 2 == 0
                ops.append(around(run, 117, 111, 90 if far else 12 + r.below(16), 8 + r.below(22), 300 + r.below(3000)))
                ops.append(['stick', 0, 0, 0, r.below(700)])
            elif f % 110 == 60:
                ops.append(['stick', r.below(401) - 200, r.below(201) - 100, 0, r.below(1025)])
        run.frame(ops)


def scn_dogfight(run, frames=1100):
    """one runway, four of the strongest fighters (type 18, laser level 7, missiles). The player sits behind the nearest
    one and shoots it down with lasers, then flies into the crystals it dropped; between two fights it lets them hunt
    it. It dies once (frame 600 on, no more fresh shields): the fighters are in limbo until it is back."""
    r, home = run.r, (71, 40)
    for f in range(1, frames + 1):
        ops = [] if f >= 600 and not run.sim.cov.get('player_deaths') else run.care()
        fire = None
        if run.sim.alive():
            foes = run.fighters(attack=True)
            crystals = [n.d for n in run.sim.ships.active() if (n.d.type >> 4) == BONUS and n.d.shields > 3 and run.dist(n.d) < 60 * CELL]
            chase = foes and (f % 260 > 90) and not (560 < f and not run.sim.cov.get('player_deaths'))
            if crystals and f % 9 == 0:
                b = min(crystals, key=run.dist)
                ops.append(run.pose(b.x_pos, b.y_pos, b.z_pos, run.p.x_rot, 0, 0, 256))
            elif chase:
                s = min((s for _, s in foes), key=run.dist)
                ops.append(run.behind(s, 6 + r.below(3), 5))
                fire = W_LASER
            elif f % 130 == 1:
                ops.append(around(run, home[0], home[1], 8 + r.below(14), 6 + r.below(16), 300 + r.below(1500)))
                ops.append(['stick', 0, 0, 0, r.below(400)])
        if fire != run.sim.fire:
            ops.append(['fire', fire])
        run.frame(ops)


def scn_weapons(run, frames=1000):
    """round the decks of `launch` with more fighters in the air: multi-missiles at one, two and three targets, ATA
    missiles with the lock on a fighter, an ATG with a fighter as target, mines, the beam laser on a fighter, ECM, wing
    pods. Weapons turn: one try every 24 frames once a fighter is in range"""
    r = run.r
    turn = 0
    order = (W_ATA, W_MULTI, W_MINE, W_ATA, W_MULTI, W_ATG, W_BEAM, W_MULTI, W_MINE, W_ECM, W_ATA, W_MEGA)
    beam = 0
    for f in range(1, frames + 1):
        ops = run.care()
        if f == 30:
            ops.append(['pods', 4])
        fire = None
        if run.sim.alive():
            foes = run.fighters(attack=True)
            if f % 140 == 1:
                ops.append(around(run, 117, 111, 6 + r.below(12), 8 + r.below(18), 500 + r.below(2000)))
                ops.append(['stick', 0, 0, 0, r.below(600)])
            elif foes and f % 24 == 0:
                w = order[turn % len(order)]
                i, s = min(foes, key=lambda e: run.dist(e[1]))
                if run.dist(s) < 38 * CELL or w == W_ECM:
                    turn += 1
                    ops.append(run.behind(s, 9 + r.below(6), 0, None, r.below(5) - 2))
                    ops.append(['target', i])
                    fire = w
                    beam = 10 if w == W_BEAM else 0
            elif beam:
                beam -= 1
                fire = W_BEAM
                ops += lock_ops(run)
        if fire is None and run.sim.alive() and run.p.target:
            ops += lock_ops(run)
        if fire != run.sim.fire:
            ops.append(['fire', fire])
        run.frame(ops)


def lock_ops(run):
    """the draw pass finds the lock anew every frame (Draw_Land.c:610-643): no lock on a ship that is gone"""
    t = run.p.target
    n = run.sim.by_addr.get(t)
    if n is not None and (n.status != 1 or run.sim.gen[t] != run.p.target_gen):
        return [['target', None]]
    return []


def scn_missiles(run, frames=1000):
    """one runway, type 18 fighters: they shoot missiles at the player, which drops mines (a mine takes over every
    missile that is after the ship that dropped it), jams them with ECM or flies on. It keeps in front of them."""
    r = run.r
    last = 0
    for f in range(1, frames + 1):
        ops = run.care()
        fire = None
        if run.sim.alive():
            foes = run.fighters(attack=True)
            mine = [n.d for n in run.sim.ships.active() if n.d.type == AIR_TO_AIR and n.d.target == PLAYER_ADDR]
            if mine and f - last > 14:
                last = f
                fire = (W_MINE, W_MINE, W_ECM, None)[(f // 15) % 4]
            elif foes and f % 40 == 0:
                s = min((s for _, s in foes), key=run.dist)
                ops.append(run.behind(s, -12 - r.below(8), 0, 700 + r.below(1200), r.below(9) - 4))
                ops.append(['stick', 0, 0, 0, 300])
            elif not foes and f % 150 == 1:
                ops.append(around(run, 71, 40, 8 + r.below(14), 6 + r.below(10), 300 + r.below(900)))
        if run.p.target:
            ops += lock_ops(run)
        if fire != run.sim.fire:
            ops.append(['fire', fire])
        run.frame(ops)


def scn_high(run, frames=1000):
    """one runway, four fighters with a few missiles, cockpit camera for the first half. Stages of 140 frames: the player
    waits 46..56 cells up, so the fighters that come close break off above 34 cells (the draw for climb or dive); the player
    in their way, or right on them (rams); the player low over the hills (hill avoidance, bounces of the fighters)."""
    r, home = run.r, (65, 70)
    for f in range(1, frames + 1):
        ops = run.care(90)
        if f == 1:
            ops.append(['view', COCKPIT])
        if f == 500:
            ops.append(['view', CHASE])
        if run.sim.alive():
            foes = run.fighters(attack=True)
            stage, k = (f // 140) % 3, f % 140
            if len(foes) < 2 and f < 260 or not foes:
                if f % 70 == 1:
                    ops.append(around(run, home[0], home[1], 6 + r.below(12), 8 + r.below(8), 300 + r.below(900)))
                    ops.append(['stick', 0, 0, 0, 200])
            else:
                s = min((s for _, s in foes), key=run.dist)
                if stage == 0 and (k == 0 or run.p.z_pos < (40 << 24) and k < 100):         # high up
                    ops.append(run.pose(s.x_pos + (12 << 24), s.y_pos, (46 + r.below(11)) << 24, r.below(FULL), 0, 0, 300))
                    ops.append(['stick', 0, 0, 0, 100])
                elif stage == 1 and k % 28 == 0:                                            # in its way
                    ops.append(run.behind(s, -3, 0, 1500))
                elif stage == 1 and k % 28 > 14 and k % 7 == 0 and run.dist(s) < 6 * CELL:  # on it
                    ops.append(run.pose(s.x_pos, s.y_pos, s.z_pos, r.below(FULL), 0, 0, 1500 + r.below(2500)))
                elif stage == 2 and k % 35 == 0:                                            # low
                    x, y = s32(s.x_pos + ((r.below(25) - 12) << 24)), s32(s.y_pos + ((r.below(25) - 12) << 24))
                    ops.append(run.pose(x, y, 0, r.below(FULL), 0, 0, 1800))
        run.frame(ops)


# ---- a mission file's ships
def fight_on(run, order, fire_at, reach=(5, 9)):
    """sit behind ship s and shoot (order: how to choose it), or keep out of the way"""
    foes = [(i, s) for i, s in run.fighters() if fire_at(s)]
    if not foes:
        return None, []
    i, s = min(foes, key=order)
    return s, [run.behind(s, reach[0] + run.r.below(reach[1] - reach[0] + 1), 5)]


def scn_paths(run, frames=700):
    """T/3: four fighters on flight paths that ignore fire, and the mothership on its own. The player shoots down two of
    them from behind, then shoots at the mothership from afar until it has enough of that, and crosses the paths of the
    other two (rams)."""
    r = run.r
    for f in range(1, frames + 1):
        ops, fire = run.care(), None
        if run.sim.alive():
            foes = [s for _, s in run.fighters()]
            big = run.big()
            if f < 260 and len(foes) > 2:
                if f % 3 == 1:
                    ops.append(run.behind(foes[-1], 5 + r.below(3), 5))
                fire = W_LASER
            elif f < 520 and big:
                if big[0].shields < 1000:               # it has to live
                    ops.append(['hit', run.place(big[0]), 2000])
                if f % 5 == 1:
                    ops.append(run.behind(big[0], 26 + r.below(4), 10, 640, r.below(9) - 4))
                fire = W_LASER
            elif foes and f % 40 == 1:
                ops.append(run.behind(foes[0], -5, 0, 1200))
            elif not foes and f % 60 == 1:
                ops.append(around(run, 64, 64, 30, 20, 800))
        if fire != run.sim.fire:
            ops.append(['fire', fire])
        run.frame(ops)


def scn_mother(run, frames=500):
    """H/9: eight fighters come for the mothership, which shoots back. The player keeps beside it, shoots at the ones that
    pass, but never while one of the mothership's missiles is after somebody (its target's slot would be used again)."""
    r = run.r
    for f in range(1, frames + 1):
        ops, fire = run.care(), None
        big = run.big()
        if f == 1:                                      # they start 60 cells away and more: bring the fight forward
            ops.append(run.behind(big[0], 24, 0, 640, 14))
        elif run.sim.alive() and big:
            near = [(i, s) for i, s in run.fighters() if run.dist(s, big[0]) < 40 * CELL]
            if near and f % 4 == 1 and f > 150:
                s = min((s for _, s in near), key=run.dist)
                ops.append(run.behind(s, 6 + r.below(4), 4))
            elif f % 50 == 1:
                ops.append(run.behind(big[0], 24, 0, 640, 14 - r.below(29)))
            chased = any(n.d.type == AIR_TO_AIR and n.d.shields > 0 for n in run.sim.ships.active())
            if near and f > 150 and not chased:         # nobody dies with one of the mothership's missiles behind them
                fire = W_LASER
        if fire != run.sim.fire:
            ops.append(['fire', fire])
        run.frame(ops)


def scn_swarm(run, frames=700):
    """T/13: twenty-two fighters, most of them after each other, some after the player: the most a mission has. The player
    flies through and shoots at whoever is near."""
    r = run.r
    for f in range(1, frames + 1):
        ops, fire = run.care(), None
        if run.sim.alive():
            foes = run.fighters()
            if foes and f % 120 < 60:
                s = min((s for _, s in foes), key=run.dist)
                if f % 6 == 0:
                    ops.append(run.behind(s, 6 + r.below(4), 5))
                fire = W_LASER
            elif f % 60 == 1:
                ops.append(run.pose(r.next(), r.next(), (14 + r.below(30)) << 24, r.below(FULL), 0, 0, 1000 + r.below(1500)))
        if fire != run.sim.fire:
            ops.append(['fire', fire])
        run.frame(ops)


def scn_respond(run, frames=700):
    """T/15: four fighters on flight paths that answer fire and attack a player who comes within 8 cells, two that go for
    the mothership. The player shoots one from afar, flies right up to another, leaves the rest alone, then fights."""
    r = run.r
    for f in range(1, frames + 1):
        ops, fire = run.care(), None
        if run.sim.alive():
            path = [s for _, s in run.fighters() if s.special_data.mode == MODE_FLIGHTPATH]
            foes = run.fighters()
            if 60 < f < 140 and path:
                if f % 3 == 1:
                    ops.append(run.behind(path[0], 14, 14))
                fire = W_LASER if len(path) == 4 else None
            elif f == 200 and path:
                ops.append(run.behind(path[-1], 6, 0))
            elif f > 330 and foes and f % 160 < 80:
                s = min((s for _, s in foes), key=run.dist)
                if f % 5 == 0:
                    ops.append(run.behind(s, 6 + r.below(4), 5))
                fire = W_LASER
            elif f in (1, 240, 420):
                ops.append(run.pose(r.next(), r.next(), 60 << 24, r.below(FULL), 0, 0, 600))
        if fire != run.sim.fire:
            ops.append(['fire', fire])
        run.frame(ops)


def scn_formation(run, frames=700):
    """E/10: a leader on a flight path that ignores fire, two behind it in formation, three that attack. The player follows
    the leader and shoots at it: the ones behind break off and come for the player."""
    r = run.r
    for f in range(1, frames + 1):
        ops, fire = run.care(), None
        if run.sim.alive():
            foes = run.fighters()
            lead = [s for _, s in foes if s.special_data != PLEB and s.special_data.i == 1]
            if 150 < f < 420 and lead:
                if f % 3 == 1:
                    ops.append(run.behind(lead[0], 9, 9, None, 3))
                fire = W_LASER
            elif f in (1, 420):
                ops.append(run.pose(r.next(), r.next(), 60 << 24, r.below(FULL), 0, 0, 600))
            elif f > 450 and foes and f % 6 == 0:
                s = min((s for _, s in foes), key=run.dist)
                ops.append(run.behind(s, 6 + r.below(4), 5))
                fire = W_LASER
        if fire != run.sim.fire:
            ops.append(['fire', fire])
        run.frame(ops)


def scn_orphans(run, frames=420):
    """E/10: the leader dies before anyone has shot at it (its shields are taken away), then the first of the two behind it:
    who follows a dead ship keeps the place it had. The player looks on from the side, then comes within reach."""
    for f in range(1, frames + 1):
        ops = run.care()
        if run.sim.alive():
            left = {s.special_data.i: s for _, s in run.fighters() if s.special_data != PLEB}
            s = left.get({90: 1, 220: 2}.get(f))
            if s is not None:
                ops.append(['hit', run.place(s), 0])
            s = left.get(3)
            if f % 70 == 1 and s is not None:
                ops.append(run.pose(s.x_pos + (18 << 24), s.y_pos + (6 << 24), 40 << 24, s.x_rot, 0, 0, 600))
        run.frame(ops)


def scn_launches(run, frames=560):
    """T/7: the cruiser throws out fighters far more often than in the file (launch rate 200 of 4096). The player keeps near it and
    shoots down who comes; then the cruiser dies, with a fighter that has not finished its climb still belonging to it."""
    r, wait = run.r, 0
    for f in range(1, frames + 1):
        ops, fire = run.care(), None
        foe = [s for s in run.big() if side_of(s.special_data) == SDB_SIDE_ENEMY]
        if f == 1:
            ops += [['rates', 6, 256, 24, 200], run.behind(foe[0], 30, 0, 640, 16)]
        elif run.sim.alive():
            foes = [s for _, s in run.fighters(True)]
            chased = any(n.d.type == AIR_TO_AIR and n.d.shields > 0 for n in run.sim.ships.active())
            if foes and f % 100 > 30 and f < 440:
                s = min(foes, key=run.dist)
                if f % 5 == 0:
                    ops.append(run.behind(s, 6 + r.below(4), 5))
                fire = None if chased else W_LASER
            elif foe and f % 100 == 1:
                ops.append(run.behind(foe[0], 26, 0, 640, 14 - r.below(29)))
            if foe and f > 440 and not chased and any(s.special_data == PLEB and s.attacker_rating != AI_RATING
                                                      for _, s in run.fighters()):
                ops.append(['hit', run.place(foe[0]), 0])
        if fire != run.sim.fire:
            ops.append(['fire', fire])
        run.frame(ops)


def scn_bombers(run, frames=640):
    """M/3 as the file has it, nobody flies: three bombers on their paths drop their bombs and launch fighters (rate 100), a cruiser
    launches too; the buildings under the bombs fall."""
    for _ in range(frames):
        run.frame(run.care())


def scn_full(run, frames=560):
    """M/3 with every big ship asking for a launch in every frame, nobody flies: the ships list fills up, and a launch into the full
    list costs its two draws. At the bombers' points a launch request takes the place of most bombs."""
    for f in range(1, frames + 1):
        ops = run.care()
        if f == 1:
            ops += [['rates', 5, 400, 50, 4096], ['rates', 6, 500, 24, 4096]]
        run.frame(ops)


def scn_satellites(run, frames=640):
    """M/1: fourteen satellites that go for the player. It stands 38 cells to the side of one, first at a greater y (they fire: the
    distance in x is overwritten), then at a smaller one (they do not); comes near; shoots one with lasers and one with
    missiles, rams a third, all of them asking for missiles and launches by now; dies, and they go for the mothership."""
    sim = run.sim

    def off(s, dx, dy, dz=0, speed=0):
        x, y, z = s32(s.x_pos + (dx << 24)), s32(s.y_pos + (dy << 24)), s32(s.z_pos + (dz << 24))
        xr, yr, _ = target_finder(x, y, z, s.x_pos, s.y_pos, s.z_pos)
        return run.pose(x, y, z, xr, yr, 0, speed)
    for f in range(1, frames + 1):
        ops, fire, n = run.care(), None, None
        if sim.alive():
            sats = [q for q in sim.ships.active() if (q.d.type >> 4) == SATELLITE and q.d.shields > 0]
            sats.sort(key=lambda q: q.d.special_data.i)
            a, b, c = (sats[0].d, sats[1].d, sats[2].d)
            if f <= 60:
                if f % 10 == 1:
                    ops.append(off(a, 38, 20))
            elif f <= 120:
                if f % 10 == 1:
                    ops.append(off(a, 38, -20))
            elif f <= 230:                                              # its lasers
                if f == 121:                                            # (the mothership only shoots: its missiles would be the end of them)
                    ops += [['rates', 8, 200, 60, 30], ['rates', 6, 512, 0, 0]]
                if f % 8 == 1:
                    ops.append(off(a, 6 + f % 3, 7, 0, 200))
                fire = W_LASER if f > 170 and len(sats) == 14 else None
            elif f <= 330 and len(sats) >= 13:                          # its missiles
                if f % 20 == 11:
                    ops += [off(b, 4, -14, 2, 200), ['target', sim.ships.active().index(sats[1])]]
                fire = W_ATA if f in (251, 262) else None
            elif f <= 400 and f % 12 == 1:
                ops.append(off(c, 1, 4, 0, 3000))
            elif f == 440:
                ops.append(['shields', 0])
        if fire != sim.fire:
            ops.append(['fire', fire])
        run.frame(ops)


def beside(run, s, dx, dy, dz, speed, dive=0):
    """a pose (dx, dy, dz) quarter cells from the ship s, nose on the spot it reaches in `dive` frames"""
    x, y, z = s32(s.x_pos + (dx << 22)), s32(s.y_pos + (dy << 22)), s32(s.z_pos + (dz << 22))
    xr, yr, _ = target_finder(x, y, z, s32(s.x_pos + s.x_vel * dive), s32(s.y_pos + s.y_vel * dive), s32(s.z_pos + (1 << 21)))
    return run.pose(x, y, z, xr, yr, 0, speed)


def at_node(run, s, x, y, z, speed, turn=0):
    """a pose at the place (x, y, z in cells, y ahead) of the ship s, on its course"""
    dx, dy, dz = D.rotate_node_from_c(int(x * CELL), int(y * CELL), int(z * CELL), s.x_rot, s.y_rot, s.z_rot)
    return ['pose', s32(s.x_pos + dx), s32(s.y_pos + dy), s32(s.z_pos + dz)] + [(s.x_rot + turn) & ROT_LIMIT, s.y_rot, s.z_rot] + \
        [(s.x_rot + turn) & ROT_LIMIT, s.y_rot, speed]


def scn_escort(run, frames=420):
    """H/5: two wingmen behind the player. Bursts of the laser on four courses at three speeds: they answer on every other frame, the
    one before it in the list a frame late, and not at full speed. Another weapon leaves them cold."""
    sim, r = run.sim, run.r
    for f in range(1, frames + 1):
        ops, fire = run.care(), None
        if sim.alive():
            if f % 100 == 1:
                k = f // 100
                ops.append(run.pose(r.next(), r.next(), 60 << 24, (k * FULL // 4 + 30000) & ROT_LIMIT, 0, 0, (500, 640, 1080, 1300)[k % 4]))
            if f % 100 in (1, 41):
                ops.append(['stick', 0, 0, 0, (200, 400, 900, 1024)[f // 100 % 4]] if f % 100 == 1 else ['stick', 300, 40, 0, 500])
            fire = W_LASER if f % 50 in range(10, 35) else W_ATA if f % 100 == 90 else None
        if fire != sim.fire:
            ops.append(['fire', fire])
        run.frame(ops)


def scn_wingmen(run, frames=620):
    """H/5: enemies are put behind the player and its two wingmen. One hit on a wingman sends that one off, one on the player both; they
    fight on nearby and come back when nobody is left there. Then the player shoots at one on its way until it turns on it, and
    rams a fighter while it fires: the wingman left fires through the 64 frames of its death and follows the wreck."""
    sim, r = run.sim, run.r
    mine = lambda: [q.d for q in sim.ships.active() if q.d.type == 19 and isinstance(q.d.special_data, Sdb) and  # noqa: E731
                    q.d.special_data.i > 10 and q.d.shields > 0]
    for f in range(1, frames + 1):
        ops, fire, p = run.care(), None, run.p
        foes = [s for _, s in run.fighters() if s not in mine()]
        if sim.alive() and foes:
            near = [s for s in foes if run.dist(s) < 40 * CELL]
            put = lambda s, x, y, z: ['move', run.place(s)] + [s32(v) for v in (p.x_pos + x * CELL, p.y_pos + y * CELL, p.z_pos + z * CELL)]  # noqa: E731
            if f == 1:
                ops.append(run.pose(p.x_pos, p.y_pos, 60 << 24, 0, 0, 0, 600))
            if f in (10, 200):
                far = sorted(foes, key=run.dist)[-2:]
                ops += [put(far[0], -7, 2, 0), put(far[1], 7, 2, 0)]
            if f in (180, 330):
                ops += [['hit', run.place(s), 0] for s in near]
            away = [s for s in mine() if s.special_data.mode == MODE_ATTACK and s.special_data.side == SDB_SIDE_FRIEND]
            if f in (340, 350, 360, 370, 380, 400, 420) and len(near) < 3:
                ops.append(put(max(foes, key=run.dist), 1, 5, 0))
            if 340 < f < 540 and away and 'mutiny' not in sim.cov:
                if f % 3 == 0:
                    ops.append(run.behind(away[0], 3, 2))
                ops.append(['hit', run.place(away[0]), 120])
                fire = W_LASER
            if f in (540, 541, 542) and 'player_deaths' not in sim.cov:
                ops = [['shields', 20], run.pose(p.x_pos, p.y_pos, p.z_pos, p.x_rot, 0, 0, 2400), put(foes[0], 0, 0, 0)]
            if f >= 530:
                fire = W_LASER
        if fire != sim.fire:
            ops.append(['fire', fire])
        run.frame(ops)


def scn_docked(run, frames=420):
    """E/4: the start in the mothership, the two wingmen behind her; the launch, a turn, back into the bay from behind, out again."""
    sim = run.sim
    mother = next(q.d for q in sim.ships.active() if q.d.type == MOTHER_SHIP)
    for f in range(1, frames + 1):
        ops, fire = run.care(), None
        if f in (30, 31, 340, 341):
            fire = W_LASER
        elif 60 < f < 200 and f % 30 < 12:
            fire = W_LASER
        if f == 60:
            ops.append(['stick', 200, 60, 0, 700])
        if f in (215, 235, 255) and sim.dock_status == DOCKING_OUT:
            ops += [['stick', 0, 0, 0, 300], at_node(run, mother, 0, -4, 0.2, 700)]
        if fire != sim.fire:
            ops.append(['fire', fire])
        run.frame(ops)


def scn_survivors(run, frames=460):
    """E/15: two friends who have to survive start with an attack. One loses its target and finds the next, one comes back to the player;
    then it is shot down, and the mission is lost."""
    sim = run.sim
    for f in range(1, frames + 1):
        ops = run.care()
        friends = [q.d for q in sim.ships.active() if isinstance(q.d.special_data, Sdb) and q.d.special_data.side == SDB_SIDE_FRIEND and
                   (q.d.type >> 4) == SMALL_SHIP and q.d.shields > 0]
        ops += [['hit', run.place(s), 200] for s in friends if s.shields < 80 and f < 400]
        if f % 60 == 30 and friends and f < 390:
            a = friends[0].special_data
            ops += [['hit', run.place(self_), 0] for self_ in [sim.by_addr[sim.command_of(friends[0])].d] if a.mode == MODE_ATTACK and self_.shields > 0]
        if f == 250:
            for _, s in run.fighters():
                if side_of(s.special_data) != SDB_SIDE_FRIEND:
                    ops.append(['hit', run.place(s), 0])
        if f == 400 and friends:
            ops.append(['hit', run.place(friends[0]), 0])
        if sim.status == STATUS_GAMEOVERWAIT and sim.status_count < 2:
            return
        run.frame(ops)


def scn_crowd(run, frames=440):
    """E/5: the player flies past the friends' groups until its seven places are taken; the next two find it full. A cruiser is put
    beside those two: they attack it, it dies, nobody else is near: they ask for a place in every frame, and get one when a
    wingman is shot down."""
    sim = run.sim
    who = {q.d.special_data.i: q.d for q in sim.ships.active() if isinstance(q.d.special_data, Sdb)}
    waits = lambda: sim.cov.get('friend_waits_for_a_place', 0)  # noqa: E731
    seen = 0
    for f in range(1, frames + 1):
        ops, p = run.care(), run.p
        if sim.alive():
            if 40 <= f < 220 and f % 12 == 4:
                left = [k for k in (1, 2, 3, 4, 5, 6, 7, 8, 9) if who[k].shields > 0 and who[k].special_data.dist == 1]
                if left:
                    ops.append(run.behind(who[left[0]], 2, 0, 640))
            if f in (225, 226):
                ops.append(run.pose(95 << 24, 110 << 24, 60 << 24, 0, 0, 0, 300))
            t = who[9]
            if f == 250:
                ops.append(['move', run.place(who[15])] + [s32(v) for v in (t.x_pos - 8 * CELL, t.y_pos - 12 * CELL, t.z_pos + 3 * CELL)])
            attackers = [k for k in (8, 9) if who[k].shields > 0 and who[k].special_data.mode == MODE_ATTACK]
            if f > 250:
                ops += [['hit', run.place(who[k]), 250] for k in (8, 9) if 0 < who[k].shields < 120]
            if f >= 270 and who[15].shields > 0 and attackers and f % 10 == 0:
                ops.append(['hit', run.place(who[15]), 0])
            if waits() > 40 and not seen:
                seen = f
                ops += [['hit', run.place(who[k]), 0] for k in (1, 2, 3) if who[k].shields > 0][:1]
        run.frame(ops)


def scn_siege(run, frames=600):
    """H/7: two cruisers that turn on the spot and attack the player: missiles from 60 cells, lasers and fighters from nearby. It dies
    in front of one: they look for somebody else within 127 cells, and stay on that one when it is back. One is shot
    down."""
    sim, r = run.sim, run.r
    big = sorted((s for s in run.big() if s.type == 34), key=lambda s: s.special_data.i)
    for f in range(1, frames + 1):
        ops, fire = run.care() if not 170 < f < 260 else [], None
        if sim.alive():
            if f <= 100 and f % 50 == 1:
                ops.append(run.pose(big[1].x_pos + 60 * CELL, big[1].y_pos, 70 << 24, r.below(FULL), 0, 0, 500))
            elif 100 < f < 420 and f % 30 == 11 and big[1].shields > 0:
                ops.append(run.behind(big[1], 12 + r.below(12), 0, 300))
            if f == 180:
                ops.append(['shields', 12])
            fire = W_LASER if f > 340 and f % 30 > 12 else None
            if f == 420:
                ops.append(['hit', run.place(big[1]), 100])
            if f == 450 and big[1].shields > 0:
                ops.append(['hit', run.place(big[1]), 0])
        if fire != sim.fire:
            ops.append(['fire', fire])
        run.frame(ops)


def scn_tanks(run, frames=560):
    """T/4: six tanks on their round. The player comes low over the nearest, takes its fire, kills one with lasers and one with
    air-to-ground missiles, flies into a third, and dies once: they shoot at where it lies."""
    sim, r = run.sim, run.r
    sim_tanks = lambda: sorted((q for q in sim.ships.active() if (q.d.type >> 4) == CAR and q.d.shields > 0),  # noqa: E731
                               key=lambda q: q.d.special_data.i)
    for f in range(1, frames + 1):
        ops, fire = run.care(), None
        if sim.alive():
            tanks = sim_tanks()
            if f <= 150:
                if f % 25 == 1:
                    ops.append(beside(run, tanks[0].d, 40 + r.below(40), 30 - r.below(60), 12, 0))
            elif f <= 230:
                if f % 4 == 1 and len(tanks) == 6:
                    ops.append(beside(run, tanks[0].d, 20, 6, 14, 300, 6))
                fire = W_LASER if len(tanks) == 6 else None
            elif f <= 320:
                if f in (241, 262) and len(tanks) == 5:
                    ops += [beside(run, tanks[0].d, -36, 10, 16, 300), ['target', sim.ships.active().index(tanks[0])]]
                    fire = W_ATG
            elif f <= 400:
                if f % 10 == 1:
                    ops.append(beside(run, tanks[0].d, 6, 1, 3, 2400, 3))
            elif f % 25 == 1 and f < 440:
                ops.append(beside(run, tanks[0].d, 30, 30, 16, 0))
            elif f == 445:
                ops.append(['shields', 0])
        if fire != sim.fire:
            ops.append(['fire', fire])
        run.frame(ops)


def scn_trucks(run, frames=520):
    """T/1: the convoy of three trucks, friends: they pick up speed, brake for the bends, follow the ground. The player looks on, then
    flies into the last one's back and shoots at the first; they take no notice."""
    sim = run.sim
    for f in range(1, frames + 1):
        ops, fire = run.care(), None
        trucks = [q.d for q in sim.ships.active() if q.d.type == CAR << 4 and q.d.shields > 0]
        trucks.sort(key=lambda s: s.special_data.i)
        if sim.alive() and trucks:
            if f % 60 == 1 and f < 240:
                ops.append(beside(run, trucks[1], 60, 20, 30, 300))
            elif 240 < f <= 300 and f % 15 == 1:
                ops.append(run.behind(trucks[-1], 2, 0, 700))
            elif f == 310:                                              # into the cab: the box is a docking bay
                ops.append(at_node(run, trucks[-1], 0, 2.5, 0.5, 1024))
            elif f > 330 and f % 5 == 1:
                ops.append(beside(run, trucks[0], 24, 2, 12, 200, 6))
            fire = W_LASER if f > 330 else None
        if fire != sim.fire:
            ops.append(['fire', fire])
        run.frame(ops)


SCENARIOS = {
    'EARTH1_H_08H_08': (('launch', scn_launch, STOCK, 17), ('weapons', scn_weapons, STRONG, 18)),
    'EARTH2_M_21M_21': (('dogfight', scn_dogfight, STRONG, 11), ('missiles', scn_missiles, STRONG, 1)),
    'EARTH1_M_34BLNK': (('high', scn_high, STRONG, 33),),
    'T/3': (('paths', scn_paths, STRONG, 1),),
    'H/9': (('mother', scn_mother, STRONG, 137),),
    'T/13': (('swarm', scn_swarm, STRONG, 99),),
    'T/15': (('respond', scn_respond, STRONG, 4),),
    'E/10': (('formation', scn_formation, STRONG, 7), ('orphans', scn_orphans, STRONG, 6)),
    'T/7': (('launches', scn_launches, STRONG, 7),),
    'H/5': (('escort', scn_escort, STRONG, 5), ('wingmen', scn_wingmen, STRONG, 5)),
    'E/4': (('docked', scn_docked, STRONG, 4),),
    'E/15': (('survivors', scn_survivors, STRONG, 15),),
    'E/5': (('crowd', scn_crowd, STRONG, 5),),
    'H/7': (('siege', scn_siege, STRONG, 2),),
    'M/1': (('satellites', scn_satellites, STRONG, 8),),
    'T/4': (('tanks', scn_tanks, STRONG, 4),),
    'T/1': (('trucks', scn_trucks, STRONG, 1),),
    'M/3': (('bombers', scn_bombers, STRONG, 3), ('full', scn_full, STRONG, 3)),
}
MAPS = tuple(SCENARIOS)


def fixture_path(name, outdir=None):
    return os.path.join(outdir or FIXDIR, 'fighters_%s.json' % (name.replace('/', '') if '/' in name else name))


# reached at least once over all scenarios, else --make-fixtures refuses. Grouped as the brief asks
REQUIRED = tuple('''
launch_runway launch_south command_1_frames command_2_frames command_3_frames taxi_turn_done taxi_takeoff_done takeoff_climb_done
ai_aim_reset ai_avoid_hill_0 ai_avoid_hill_1 ai_avoid_hill_2 ai_avoid_hill_3 ai_lead_wrap ai_target_behind_up ai_target_behind_down
ai_run_away_low_up ai_run_away_high_up ai_run_away_high_down ai_run_away_close ai_run_away_near ai_run_away_far
ai_run_away_timeout ai_run_away_distance ai_thrust_too_fast ai_thrust_too_slow ai_thrust_far ai_thrust_middle_slow
ai_thrust_middle_fast ai_thrust_near_slow ai_thrust_near_fast ai_hold_fire_run_away ai_hold_fire_range ai_hold_fire_aim
war_target_dying war_limbo_frames shield_regen
fighter_laser_shots fighter_missile_shots fighter_digs fighter_laser_static_hits laser_hits_player missile_hits_player
laser_hits_type_17 laser_hits_type_18 missile_hits_type_17 missile_hits_type_18 beam_frames_ship
fighter_deaths fighter_crystals crystal_pickups parachutes_added death_group0_released death_group0_kept death_group1_released
death_group1_kept death_group2_released death_group2_kept death_group3_released death_group3_kept death_group4_released
death_group4_kept
fired_ata fired_atg fired_multi fired_mega fired_ecm player_targets_1 player_targets_2 player_targets_3 mines mine_decoys
mine_digs ecm_kills
flight_points flight_path_ends path_thrust_up path_thrust_down path_too_fast fly_to_ahead fly_to_behind
formation_fixed defends_leader distance_check_attacks enemy_answers_mode_0 enemy_answers_mode_1
enemy_answers_mode_2 enemy_hit_by_enemy friend_attacked friendly_fire mutiny shield_regen_ship targets_destroyed
ai_run_away_big ai_hold_fire_range_big ai_hold_fire_aim_big big_ship_shots big_ship_missiles big_ship_near
big_ship_rams_fighter laser_hits_type_16 laser_hits_type_33
satellite_y_quirk satellite_y_below satellite_out_of_range satellite_shots_request_%d satellite_shots_request_%d
satellite_shots_request_%d satellite_deaths laser_hits_type_80 missile_hits_type_80
car_deaths car_on_a_slope tank_shots tank_out_of_range truck_brakes truck_turns truck_speeds_up truck_full_speed
car_rams_player car_near laser_hits_type_112 laser_hits_type_113 missile_hits_type_113
wingman_fires wingman_leaves wingman_dies defends_player friend_joins_after_attack formation_docked formation_far joins_place_1
docking_state_0 docking_state_1 docking_state_2 docking_state_3 docking_refused docking_no_ram in_the_bay_of_type_33
in_the_bay_of_type_112 camera_docked camera_lost
big_ship_attacks big_ship_new_target formation_full friend_waits_for_a_place distance_check_joins joins_place_7
ship_launch_ahead ship_launch_behind ship_launch_list_full big_ship_deaths big_ship_smokes big_ship_bombs orphan_ship_frames
ship_v_ship_player ship_v_ship_fighters ship_v_ship_near ship_v_ship_downgrade ram_static bounce_flat bounce_uphill
bounce_downhill bounce_damage_1 bounce_damage_2 bounce_damage_4 oot_cosine_-1
camera_cockpit camera_tracking camera_turn_limited camera_ground can_see_0 can_see_1 player_deaths respawns
'''.replace('request_%d', 'request_{}').format(W_LASER, W_ATA, C.W_LAUNCH).split())
BATTLE_REQUIRED = tuple('''
friend_target_near friend_target_far returned_friend returned_enemy big_ship_deaths ships_list_full big_ship_smokes defends_leader
cut_ship cut_ship_later cut_ship_in_trouble cut_type_later cut_swivel_0 cut_swivel_64 cut_to_tracking cut_to_flyby cut_to_chase
cut_to_cockpit flyby_placed_small flyby_placed_big frames_tracking_small frames_tracking_big frames_flyby_small frames_flyby_big
frames_chase_small frames_chase_big frames_cockpit_small frames_cockpit_big camera_ground camera_ground_tracking
camera_ground_flyby camera_on_a_dead_ship stale_camera stale_command stale_target_reuse_read laser_level_0 laser_level_1
laser_level_2 laser_level_3 laser_level_4 laser_level_5 laser_level_6 laser_level_7
'''.split())
# branches of the ported code that no scenario reaches, and why
NOT_REACHED = {
    'ai_run_away_low_down': 'needs a fighter at or under sea level within 4 cells of the player while the attack AI flies; the '
                            'ones that start under water are out of it before the AI takes over',
    'big_ship_rams_player': 'the player against a hull; covered by a self-test',
    'formation_far': 'a ship starts in its place, and who leaves the formation does not come back; covered by a self-test',
    'launch_list_full': 'needs 63 ships in the list; covered by a self-test',
    'mine_static_hits': 'a mine that drifts into a building; the branch is the one of missile_static_hits',
    'oot_aim_read': 'the AI reads cosine_table in front of its start; covered by a self-test',
}


def run_scenario(mapname, scn, trace=None, salt=None):
    fn, perf, seed = [q[1:] for q in SCENARIOS[mapname] if q[0] == scn][0]
    run = Runner(mapname, perf, trace, seed if salt is None else salt)
    fn(run)
    return run


def scenario_block(mapname, scn):
    """-> (what the fixture stores for one scenario, coverage)"""
    run = run_scenario(mapname, scn)
    if run.stale_frames:
        raise RuntimeError('%s:%s reads a ships-list slot that was given to another ship, frames %s: change the scenario'
                           % (mapname, scn, run.stale_frames[:10]))
    fn, perf, _ = [q[1:] for q in SCENARIOS[mapname] if q[0] == scn][0]
    if not run.rows:
        raise RuntimeError('%s:%s: no fighter' % (mapname, scn))
    cov = {k: run.sim.cov[k] for k in sorted(run.sim.cov)}
    return {'doc': ' '.join(fn.__doc__.split()), 'frames': len(run.vecs) - 1, 'player_perf': list(perf[:3]) + list(perf[3]),
            'inputs': F.b64z(json.dumps(run.inputs, separators=(',', ':')).encode()), 'vec': F.b64z(F.planes(run.vecs)),
            **(sparse_rows(run) if mapname in SPARSE else {
                'nrows': len(run.rows), 'fighters': F.b64z(F.planes(run.rows)), 'deltas': F.b64z(bytes(run.deltas)),
                'boot': {'poly': F.b64z(run.base[0]), 'coll': F.b64z(run.base[1]),
                         'height_fnv': C.map_fnv(run.sim, 'x', run.base[2]), 'height_crc32': zlib.crc32(run.base[2])}}),
            'events': run.sim.events, 'coverage': cov}, cov


def sparse_rows(run):
    rows = [r for r in run.rows if r[0] % ROWS_EVERY == 0]
    return {'nrows': len(rows), 'fighters': F.b64z(F.planes(rows))}


def _job(j):
    return j, scenario_block(*j)


def make_fixtures(only=None, outdir=FIXDIR, log=print):
    from multiprocessing import Pool
    names = [m for m in MAPS if not only or m in only]
    jobs = [(m, q[0]) for m in names for q in SCENARIOS[m]]
    with Pool(min(F.workers(), len(jobs))) as pool:
        res = dict(pool.map(_job, jobs, chunksize=1))
    missing = [k for k in REQUIRED if not any(c.get(k) for _, c in res.values())]
    if missing and len(names) == len(MAPS):
        raise RuntimeError('coverage lost: %s' % missing)
    total = 0
    for m in names:
        sim = fresh(m)
        mission = isinstance(sim, MissionFighters)
        fx = {'what': 'Oracle runs of a mission\'s enemy fighters (tools/fighter_sim.py --make-fixtures). Written from the C/asm '
                      'and the original data, not from the JS, and checked against the original\'s machine code '
                      '(tools/arm_referee.py). Replayed by tests/fighter_test.js.' if mission else
                      'Oracle runs of the enemy fighters (tools/fighter_sim.py --make-fixtures). Written from the C/asm and '
                      'the original data, not from the JS, and checked against the original\'s machine code '
                      '(tools/arm_referee.py). No JS replays them yet: the port (phase 3a) starts from here.',
              'map': sim.mapname if mission else m, 'graphics': D.graphics_for(sim.mapname if mission else m),
              'mission': dict(sim.mission, hangar_capacity=sim.hangar_capacity, ship_type=sim.ground_ship_type,
                              fighter_performance=sim.performances[sim.ground_ship_type + 1].words()),
              'format': SPARSE_FORMAT if m in SPARSE else MISSION_FORMAT if mission else FORMAT,
              'vec_fields': list(MISSION_VECTOR_FIELDS if mission else VECTOR_FIELDS),
              'fighter_words': list(MISSION_WORDS if mission else FIGHTER_WORDS),
              'scenarios': {q[0]: res[(m, q[0])][0] for q in SCENARIOS[m]}}
        if mission:
            fx['mission']['ships'] = [k for k, _ in mission_ship_bytes(m)]
            if sim.starting_docked:
                fx['mission']['starting_docked'] = 1
        if m in SPARSE:
            fx['rows_every'] = ROWS_EVERY
        path = fixture_path(m, outdir)
        os.makedirs(outdir, exist_ok=True)
        with open(path, 'w', newline='\n') as fh:
            json.dump(fx, fh, indent=1)
            fh.write('\n')
        total += os.path.getsize(path)
        for q in SCENARIOS[m]:
            b = fx['scenarios'][q[0]]
            c = b['coverage']
            log('%-16s %-9s %d frames, %d fighter rows, %d launches, %d deaths' % (
                m, q[0], b['frames'], b['nrows'], c.get('launch_runway', 0) + c.get('launch_south', 0), c.get('fighter_deaths', 0)))
        log('  -> %s  %d bytes' % (os.path.relpath(path, ROOT) if outdir == FIXDIR else path, os.path.getsize(path)))
    log('total %d bytes' % total)
    return total


# ------------------------------------------------------------------------------------------------------------------
# self-tests


def _plain(mapname='EARTH2_M_21M_21', level=17, keep=()):
    """a booted game over an endless plain of height byte `level` without objects, no ground fire"""
    sim = booted(mapname, STRONG)
    sim.h[:] = bytes([level]) * 65536
    sim.poly[:] = bytes(16384)
    sim.coll[:] = bytes(16384)
    sim.ground_laser_rate = sim.ground_sam_rate = sim.ground_ship_rate = 0
    sim.defence_timer = 1 << 30
    p = sim.player
    p.x_pos, p.y_pos, p.z_pos, p.speed, p.x_vel, p.y_vel, p.z_vel = 0, 0, 20 << 24, 0, 0, 0, 0
    p.shields = 100000
    return sim


def _fighter(sim, x, y, z, xr=0, speed=1000, attack=True, t=1):
    n = sim.add_ship(s32(x), s32(y), s32(z), xr, (SMALL_SHIP << 4) + t, PLEB, sim.performances[t + 1])
    sim.war_settoattack(n, PLAYER_ADDR)
    n.d.who_owns_me = addr(n)
    n.d.speed = speed
    n.d.command = COMMAND_ATTACK
    if attack:
        n.d.attacker_rating = AI_RATING
    return n


def _selftest():
    import re
    done = [0]

    def check(cond, what):
        if not cond:
            raise AssertionError(what)
        done[0] += 1

    def defines(name):
        with open(os.path.join(FINAL, name), encoding='latin1') as fh:
            return dict(re.findall(r'#define\s+(\w+)\s+(-?\d+(?:\s*<<\s*\d+)?)', fh.read()))

    # --- constants read back from the headers
    d = defines('Ship_Struct.h')
    for k, v in (('TAXI_TURN', COMMAND_TAXI_TURN), ('TAXI_TAKEOFF', COMMAND_TAXI_TAKEOFF), ('TAKEOFF_CLIMB', COMMAND_TAKEOFF_CLIMB),
                 ('BIGSHIP_LAUNCH', COMMAND_BIGSHIP_LAUNCH), ('ATTACK_FAR', COMMAND_ATTACK_FAR), ('ATTACK', COMMAND_ATTACK),
                 ('ATTACK_RUN_AWAY', COMMAND_ATTACK_RUN_AWAY)):
        check(int(d['COMMAND_' + k]) == v, 'COMMAND_' + k)
    for k, v in (('TAXI_TURN', COUNTER_TAXI_TURN), ('TAXI_TAKEOFF', COUNTER_TAXI_TAKEOFF), ('TAKEOFF_CLIMB', COUNTER_TAKEOFF_CLIMB)):
        check(int(d['COMMAND_%s_COUNTER' % k]) == v, 'COMMAND_%s_COUNTER' % k)
    d = defines('Graphic_Struct.h')
    check((int(d['SHIP_SOUTH_LAUNCH']), int(d['SHIP_RUNWAY_TAKEOFF'])) == (SHIP_SOUTH_LAUNCH, SHIP_RUNWAY_TAKEOFF), 'launch types')
    d = defines('SF_War.h')
    check(d['__WAR_SR_AREA'].replace(' ', '') == '127<<24' and WAR_SR_AREA == 127 << 24, '__WAR_SR_AREA')
    d = defines('Camera_Struct.h')
    check((d['CAMERA_NORMAL'], d['CAMERA_INTERNAL']) == ('0', '1'), 'camera types')

    # --- the gate: combat_sim still refuses fighters
    ship = type('Ship', (), {'type': SMALL_SHIP << 4})()
    node = type('Node', (), {'d': ship})()
    for name, args in (('hangar_launch', (0, 7, 0, 0)), ('small_ship_update', (node,)), ('mine_control', (node,)),
                       ('ship_v_ship', (node, ship))):
        try:
            getattr(C.Combat, name)(C.Combat.__new__(C.Combat), *args)
            check(False, name)
        except NotImplementedError:
            check(True, name)

    # --- oppo_rotate: 4096 is its smallest step, the y axis is flipped, a quarter turn moves one axis onto another
    one, q = 1 << 20, FULL // 4

    def turned(v, r, want):
        got = oppo_rotate(*v, *r)
        check(all(abs(g - w) <= 3 * 4096 for g, w in zip(got, want)), 'oppo_rotate %s by %s = %s' % (v, r, got))
    turned((one, 2 * one, 3 * one), (0, 0, 0), (one, -2 * one, 3 * one))
    turned((0, one, 0), (q, 0, 0), (-one, 0, 0))
    turned((one, 0, 0), (q, 0, 0), (0, -one, 0))
    turned((0, 0, one), (0, q, 0), (0, one, 0))
    turned((0, 0, one), (0, 0, q), (one, 0, 0))
    check(oppo_rotate(4095, 4095, 4095, 0, 0, 0) == (0, 0, 0), 'oppo_rotate drops 12 bits')

    # --- launch, taxi, take-off and climb: 32 + 16 + 32 frames, half a turn, then the attack AI for good
    sim = _plain()
    sim.poly[(64 << 7) | 64] = 7
    sim.coll[(64 << 7) | 65] = 2
    sim.hangar_launch((64 << 7) | 64, 7, 64, 64)
    n = [k for k in sim.ships.active() if (k.d.type >> 4) == SMALL_SHIP][0]
    s = n.d
    check((s.command, s.command_counter, s.x_rot, s.who_owns_me) == (1, 32, HALF, (64 << 7) | 64), 'runway launch')
    check(sim.coll[(64 << 7) | 65] == 1 and sim.hangar_counter == 64, 'capacity and cooldown')
    seen = []
    for _ in range(81):
        sim.small_ship_command_update(n)
        seen.append(s.command)
    check((seen.count(1), seen.count(2), seen.count(3)) == (31, 16, 32), 'taxi 32, take-off 16, climb 32: %s' % (
        [seen.count(k) for k in (1, 2, 3)],))
    check(s.attacker_rating == AI_RATING and s.who_owns_me == addr(n), 'after the climb the AI flies')

    # --- add_ship: an enemy of type 3 becomes 0..2 at random, two draws
    sim = _plain()
    kinds = set()
    for _ in range(24):
        n = _fighter(sim, 0, 0, 50 << 24, t=3 if len(sim.performances) > 4 else 2)
        kinds.add(n.d.type & 15)
        sim.ships.deleteitem(n)
    check(kinds <= {0, 1, 2} and len(kinds) > 1 or len(sim.performances) <= 4, 'type 3 is re-rolled: %s' % kinds)

    # --- a full ships list: the hangar still loses a ship and still waits 64 frames
    sim = _plain()
    while sim.ships.sorttolist(0, node_x) is not None:
        pass
    sim.coll[(64 << 7) | 65] = 2
    sim.hangar_launch((64 << 7) | 64, 7, 64, 64)
    check(sim.cov.get('launch_list_full') == 1 and sim.coll[(64 << 7) | 65] == 1 and sim.hangar_counter == 64, 'launch, list full')

    # --- the attack AI: breaking off, up and down, high and low
    for z, want in ((20, {'low_up'}), (-10, {'low_down'}), (50, {'high_up', 'high_down'}), (-50, {'high_up', 'high_down'})):
        got = set()
        for k in range(12):
            sim = _plain(level=17 if z > 0 else 0)
            sim.which_set = SPACE_GFX if z < 0 else sim.which_set               # no ground to avoid down there
            sim.player.z_pos = z << 24
            for _ in range(k):
                sim.rand()
            n = _fighter(sim, 2 << 24, 0, z << 24)
            sim.new_fighter_control(n)
            check(n.d.command == COMMAND_ATTACK_RUN_AWAY and 127 <= n.d.command_counter < 256, 'breaks off within 4 cells')
            got |= {q[12:] for q in sim.cov if q.startswith('ai_run_away_') and q[12:].startswith(('low', 'high'))}
        check(got == want, 'run away at height %d: %s' % (z, got))

    # --- reads in front of the cosine table: the known words, refused further out
    sim = _plain()
    check([sim.table_cos(-1024 * k) for k in (1, 2, 3, 4)] == [0, 0, 2, 0] and sim.cov['oot_aim_read'] == 4, 'table_cos')
    try:
        sim.table_cos(-1024 * 5)
        check(False, 'table_cos(-5)')
    except IndexError:
        check(True, 'table_cos refuses')

    # --- ship_setmultipletargets keeps the last three in list order, newest first, whatever their distance (quirk 33)
    sim = _plain()
    ns = [_fighter(sim, x << 24, 0, 20 << 24) for x in (1, 5, 9, 13, 17)]
    order = [addr(k) for k in sim.ships.active() if (k.d.type >> 4) == SMALL_SHIP]
    sim.ship_setmultipletargets(sim.pnode, C.WAR_SR_LOCAL, SDB_SIDE_FRIEND)
    p = sim.player
    check([p.target, p.target2, p.target3] == order[-1:-4:-1], 'the last three in list order')
    check(sim.is_friend(p) and not sim.is_friend(ns[0].d), 'sides')

    # --- ship against ship: both lose |speed| / 16, the first one flies backwards
    a, b = ns[0].d, ns[1].d
    b.x_pos, b.y_pos, b.z_pos = a.x_pos, a.y_pos, a.z_pos
    a.speed, a.shields, b.shields = 1600, 500, 500
    sim.ship_v_ship(ns[0], b)
    check((a.speed, a.shields, b.shields) == (-1600, 400, 400), 'ship_v_ship')

    # --- a mine takes over the missiles that are after the ship that drops it
    sim = _plain()
    n = _fighter(sim, 30 << 24, 0, 20 << 24)
    sim.add_air_to_air(n, PLAYER_ADDR, sim.gen[PLAYER_ADDR])
    sim.set_target(sim.player, addr(n))
    sim.add_mine(sim.pnode)
    m = [k for k in sim.ships.active() if k.d.type == MINE][0]
    w = [k for k in sim.ships.active() if k.d.type == AIR_TO_AIR][0]
    check(w.d.target == addr(m) and m.d.target == addr(n) and m.d.shields == 50, 'mine as a decoy')

    # --- the guard: a missile whose target's slot was given to somebody else is noticed
    sim.set_target(w.d, addr(n))
    sim.ships.deleteitem(n)
    before = sim.stale
    sim.deref_target(w.d)
    check(sim.stale == before and sim.cov.get('stale_target_dead_read'), 'a dead target is counted, not refused')
    _fighter(sim, 40 << 24, 0, 20 << 24)
    sim.deref_target(w.d)
    check(sim.stale == before + 1, 'a reused slot is refused')

    # --- the camera decides can_see: 32 cells, the bound itself included for a fighter
    sim = _plain()
    sim.camera.draw_frame()
    cam = sim.camera
    n = _fighter(sim, s32(cam.x + (1 << 29)), cam.y, cam.z)
    sim.camera.near_by_ships()
    check(n.d.can_see == 1, 'seen at 32 cells')
    n.d.x_pos = s32(n.d.x_pos + 1)
    sim.camera.near_by_ships()
    check(n.d.can_see == 0, 'not seen further out')

    # --- the ships of a mission file
    d = defines('SF_War.h')
    for k, v in (('__WAR_MFF', WAR_MFF), ('__WAR_TC', WAR_TC), ('__WAR_MDC_ENEMY', WAR_MDC_ENEMY)):
        if k in d:
            check(int(d[k]) == v, k)
    kept = mission_ship_bytes('T/13')
    check(len(kept) == 23 and kept[0][1][15] == 33 and all(e[15] in (16, 17) for _, e in kept[1:]), 'T/13: the mothership and 22')
    sim = booted('T/3', STRONG)
    big = next(n for n in sim.ships.active() if n.d.type == 33)
    near = type('P', (), {})()

    def at(x, y, z):
        near.x_pos, near.y_pos, near.z_pos = s32(big.d.x_pos + x), s32(big.d.y_pos + y), s32(big.d.z_pos + z)
        return sim.big_ship_collision_check(big.d, near)
    check(at(100 << 24, 0, 0) == 0, 'a miss is far from every box')
    hits = {at(x << 22, y << 22, z << 22) for x in range(-12, 13, 2) for y in range(-60, 61, 3) for z in range(-8, 9, 2)}
    check(hits == {0, 1, 2}, 'the mothership has a hull and a docking bay: %s' % hits)
    big.d.shields = 100
    big.d.can_see = 1
    before = sim.cov.get('big_ship_smokes', 0)
    sim.big_ship_control(big)
    check(sim.cov['big_ship_smokes'] - before == sim._points(33, 12) > 0, 'one damage smoke per smoke point')
    p = sim.player
    spot = next(q for q in ((x << 22, y << 22, z << 22) for x in range(-12, 13) for y in range(-60, 61) for z in range(-8, 9))
                if at(*q) == 1)
    p.x_pos, p.y_pos, p.z_pos = (s32(a + b) for a, b in zip((big.d.x_pos, big.d.y_pos, big.d.z_pos), spot))
    p.speed, p.shields, p.what_hit_me = 1600, 500, addr(big)
    sim.ship_v_ship(sim.pnode, big.d)
    check((p.speed, p.shields, big.d.shields, p.what_hit_me) == (-1600, 400, 0, 0), 'a ram costs both |speed / 16|')
    before = sim.score
    sim.control_registerdeath(big)
    check(sim.score - before == sim.ship_scores[33] and big.d.special_data.alive == 0, 'a big ship dies')

    sim = booted('E/10', STRONG)
    n = next(q for q in sim.ships.active() if isinstance(q.d.special_data, Sdb) and q.d.special_data.mode == MODE_FORMATION)
    n.d.x_pos = s32(n.d.x_pos + (60 << 24))
    n.d.command, n.d.thrust_control = COMMAND_ENTER_FORMATION, 0
    sim.new_formation_control(n)
    check(n.d.thrust_control == 1024 and sim.cov['formation_far'] == 1, 'far from its place: full thrust at once')

    # --- the battle: everybody is there, the player is not
    d = defines('Camera_Struct.h')
    check([int(d['CAMERA_' + k]) for k in ('NORMAL', 'INTERNAL', 'TRACKING', 'FLYBY')] ==
          [CAMERA_NUMBER[k] for k in (CHASE, COCKPIT, TRACKING, FLYBY)], 'the four cameras')
    d = defines('SF_War.h')
    check([int(d['SDB_FORMATION_' + k]) for k in ('NORMAL', 'AGGRESSIVE', 'DEFENSIVE')] ==
          [FORMATION_NORMAL, FORMATION_AGGRESSIVE, FORMATION_DEFENSIVE], 'the formation modes')
    check(sorted(map(laser_level, range(64))) == [i // 8 for i in range(64)], 'laser level 255: every level eight times in 64 slots')
    sim = DemoBattle('D/2')
    sim.boot()
    ships = [n for n in sim.ships.active()]
    small = [n for n in ships if (n.d.type >> 4) == SMALL_SHIP]
    check(sim.pnode not in ships and len(ships) == len(sim.sdbs) == len(mission_ship_bytes('D/2')), 'every ship of the file, no player')
    check(all(n.d.type == 19 for n in small if side_of(n.d.special_data) == SDB_SIDE_FRIEND), 'the friend flies type 19')
    check(sim.frame_no == 0 and sim.status == C.STATUS_ZOOMIN and sim.formation_mode == FORMATION_AGGRESSIVE, 'no frame before the loop')
    n = next(q for q in small if side_of(q.d.special_data) == SDB_SIDE_FRIEND)
    foe = [q for q in ships if side_of(q.d.special_data) == SDB_SIDE_ENEMY]
    for q in foe:
        q.d.x_pos, q.d.y_pos = s32(n.d.x_pos + (60 << 24)), n.d.y_pos
    sim.set_command(n.d.special_data, addr(foe[0]))
    foe[0].d.shields = 0
    sim.war_updateship_attack(n)
    check((sim.cov.get('friend_target_near', 0), sim.cov.get('friend_target_far')) == (0, 1), 'nobody within 40 cells: anywhere')
    sim.formation_mode = FORMATION_NORMAL
    sim.set_command(n.d.special_data, addr(foe[0]))
    foe[0].d.shields = 0
    draws, sd = sim.rng.draws, n.d.special_data
    sim.war_updateship_attack(n)
    check((sd.mode, sd.formation, sd.command, sim.formation[1], sd.offset) == (MODE_FORMATION, 1, PLAYER_ADDR, addr(n), (-2 * CELL, CELL // 2, 0)) and
          sim.rng.draws == draws, 'formation mode NORMAL searches 40 cells only, then it joins the player\'s formation without a draw')
    check([sim.war_addshiptoformation(q) for q in small[:7]].count(1) == 6 and 0 not in sim.formation[1:], 'seven places')
    n.d.shields, n.d.damage = -5, 99
    score, count, enemies = sim.score, len(sim.ships.active()), sim.enemy_aircount
    sim.control_registerdeath(n)
    check(len(sim.ships.active()) == count and n.d.shields == n.d.performance.shields << 5 and n.d.damage == 0 and
          50 <= n.d.z_pos >> 24 < 66 and sim.score == score + sim.ship_scores[19] and sim.enemy_aircount == enemies,
          'a fighter comes back 50 to 65 cells high, as new; nothing but the score counts')
    with open(battle_path('D/2')) as fh:
        battle = json.load(fh)
    check(battle['vec_fields'] == list(BATTLE_FIELDS) and battle['fighter_words'] == list(MISSION_WORDS) and
          battle['level_by_slot'] == [laser_level(k) for k in range(64)], 'the battle\'s fixture: layout')
    check([tuple(b['seeds']) for b in battle['battles']] == list(BATTLE_SEEDS) and battle['battles'][0]['frames'] == BATTLE_FRAMES, 'its battles')
    lost = [k for k in BATTLE_REQUIRED if not any(b['coverage'].get(k) for b in battle['battles'])]
    check(not lost, 'battle coverage: %s' % lost)
    fights = [('D/2', tuple(b['seeds'])) for b in battle['battles']]

    # --- the fixtures: layout, coverage, and every scenario again
    jobs, blocks = [], {}
    for m in MAPS:
        with open(fixture_path(m)) as fh:
            fx = json.load(fh)
        check(fx['vec_fields'] == list(MISSION_VECTOR_FIELDS if '/' in m else VECTOR_FIELDS) and
              fx['fighter_words'] == list(MISSION_WORDS if '/' in m else FIGHTER_WORDS), m + ' fixture layout')
        for q in SCENARIOS[m]:
            blocks[(m, q[0])] = fx['scenarios'][q[0]]
            jobs.append((m, q[0]))
    check(len(jobs) >= 11 and all(b['frames'] >= 300 for b in blocks.values()), 'eleven scenarios of 300 frames or more')
    lost = [k for k in REQUIRED if not any(b['coverage'].get(k) for b in blocks.values())]
    check(not lost, 'fixture coverage: %s' % lost)
    from multiprocessing import Pool
    with Pool(min(F.workers(), len(jobs) + len(fights))) as pool:
        again = pool.map_async(battle_block, fights, 1)
        for j, (b, _) in pool.imap(_job, jobs):
            check(json.loads(json.dumps(b)) == blocks[j], '%s:%s = the fixture' % j)
        for b, want in zip(again.get(), battle['battles']):
            check(json.loads(json.dumps(b)) == want, 'battle %s = the fixture' % b['seeds'])
    print('fighter_sim self-tests passed (%d checks, %d scenarios and %d battles, %d frames reproduced)' % (
        done[0], len(jobs), len(fights), sum(b['frames'] for b in list(blocks.values()) + battle['battles'])))


# ------------------------------------------------------------------------------------------------------------------


def main(argv):
    if not argv:
        return _selftest()
    if argv[0] == '--make-fixtures':
        if argv[1:] != ['battles']:
            make_fixtures(argv[1:])
        if argv[1:] in ([], ['battles']):
            make_battles()
        return None
    if argv[0] == '--trace' and len(argv) == 4:
        m, scn = argv[1].split(':')
        run_scenario(m, scn, (int(argv[2]), int(argv[3])))
        return None
    if argv[0] == '--list':
        for m in MAPS:
            with open(fixture_path(m)) as fh:
                fx = json.load(fh)
            print('%s: mission %s, capacity %d, type %d' % (m, fx['mission']['id'], fx['mission']['hangar_capacity'],
                                                            fx['mission']['ship_type']))
            for name, b in fx['scenarios'].items():
                print('  %s, %d frames: %s' % (name, b['frames'], b['doc']))
                print('    events: ' + ' '.join('%d:%s' % (e[0], e[1]) for e in b['events']))
                print('    coverage: ' + ' '.join('%s=%s' % kv for kv in b['coverage'].items()))
        return None
    print(__doc__.encode('ascii', 'replace').decode('ascii'))
    return 2


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    D.dent_sim.need_original()
    sys.exit(main(sys.argv[1:]))

# made with ❤ by idlebg.com
