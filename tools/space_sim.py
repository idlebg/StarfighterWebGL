"""Reference port of whole missions of Star Fighter (3DO, 1995), from control_startmission to the frame that ends the main
loop - the oracle for the eleven missions in space (T/8, E/2, E/12, M/2, M/5, M/6, M/11, M/12, H/8, H/10, H/12), for the
battle D/1 and for the orders to the wingmen.

Written straight from the C / ARM sources in source/final_code/ (and the original data files), without looking at the JS
port. It stands on tools/fighter_sim.py (MissionFighters, DemoBattle), which stands on flight_sim, combat_sim, destr_sim and
dent_sim; their space branches are in those files (every `which_graphics_set == SPACE` and `space_mission` of the C):
no ground, no gravity, no ceiling, 2,000 rocks from the setup, guns at three heights. New here (file:line = source/final_code/):
  SF_Control.c     78-160  control_startmission: the flags, the zoom-in, "just docking"; 165-345 what a death does to the cameras
  SF_War.c         104-270 war_addmissionships with every ship of the file, big ships in formation included
  SF_Status.c      36-245  status_updatestatus as a whole: zoom-in, chain reactions, both timers, waiting to dock, the two ends
                   247-440 status_groundhit, status_awardmissionbonus: the mission's list of ground objects
  Star3000.c       570-660, 943 the main loop: which camera, when it ends;  Draw_Frame.c 29-391 the cameras 0 and 1
  SF_Menu.c        1402-1424, 1527-1581 menu_changeformmode, menu_formationgroup, menu_formationattack: the orders
  SF_War.c         1140-1165 war_squashformationup

THE FRAME of a mission (Star3000.c 600-662): the inputs, update_frame, status_updatestatus, draw_frame (the camera's place
decides can_see, and that decides next frame's thruster draws). The menu is drawn and used after draw_frame, and nothing
moves while it is open: an order acts between two frames. Before the first frame: control_startmission and one update_frame.

REFERENCES ARE THE C'S RAW POINTERS, as in the battles of fighter_sim: who goes on after a dead ship reads its place in the
list, whoever has it now. The rows name the entry that has the place (mission_rows with raw=True).

FIXTURES tests/fixtures/space_<level><number>.json: the pilot's inputs of whole flights and a checksum per frame and group of
things (FORMAT below). They are small because a wrong frame is looked at with --trace here and SPACE_TRACE there.

    python tools/space_sim.py                               # self-tests
    python tools/space_sim.py --make-fixtures [M/6 ...]     # writes tests/fixtures/space_*.json (parallel)
    python tools/space_sim.py --trace M/6:win FROM TO       # the state in words, as tests/space_test.js prints it
    python tools/space_sim.py --list [M/6 ...]              # how the flights end and how long they take
    python tools/space_sim.py --all                         # the self-tests with every flight again (25 s), not only the shortest of each file

made with ❤ by idlebg.com
"""
import base64, json, os, struct, sys, time, zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')

import destr_sim as D  # noqa: E402
import combat_sim as C  # noqa: E402
import flight_sim as F  # noqa: E402
import fighter_sim as S  # noqa: E402
from fighter_sim import (addr, asr, clamp, s32, side_of, target_finder, BIG_SHIP, SMALL_SHIP, SATELLITE, CAR, CELL, COS, SIN,  # noqa: E402
                         FULL, HALF, M32, ROT_LIMIT, PLEB, PLAYER_ADDR, SPACE_GFX, SDB_SIDE_ENEMY, SDB_SIDE_FRIEND, MODE_ATTACK,
                         MODE_FLIGHTPATH, MODE_FORMATION, CHASE, COCKPIT, TRACKING, DOCKING_OUT, MOTHER_SHIP, WAR_SR_AREA,
                         FORMATION_NORMAL, FORMATION_AGGRESSIVE, FORMATION_DEFENSIVE, KEY_GONE, KEY_LIST, KEY_PLAYER,
                         KILL_MUSTDIE, KILL_MUSTSTOPFLIGHT, KILL_MUSTSURVIVE, KILL_MUSTSURVIVEFLIGHT, WEAPON_NOTHING)

ROOT = S.ROOT
FIXDIR = S.FIXDIR
MISSIONS = ('T/8', 'E/2', 'E/12', 'M/2', 'M/5', 'M/6', 'M/11', 'M/12', 'H/8', 'H/10', 'H/12')

# SF_Mission.h: groundobject.type
GROUND_DESTROY, GROUND_BLOWUPPREVIOUS, GROUND_NULL, GROUND_RANDOMAWARD, GROUND_FEDNETHIT, GROUND_HIDDENDESTROY = 0, 6, 7, 9, 11, 12
GROUND_WEAPONS = {1: C.W_MEGA, 2: C.W_BEAM, 3: C.W_MULTI, 4: C.W_MINE}   # GROUND_SWEAPONBONUS1..4
GROUND_ADDTODEFENCETIME, GROUND_SETSHIPSHIELD, GROUND_TOGGLETIMER, GROUND_OBJECTJAMSCANNER = 5, 8, 10, 13
RANDOM_AWARDS = ((C.W_LASER, 1), (C.W_ATG, 5), (C.W_ATA, 5), (C.W_MEGA, 5), (C.W_BEAM, 25), (C.W_MULTI, 5), (C.W_MINE, 5),   # SF_Status.c:318
                 (C.W_ECM, 5))
WAR_MF = 8                                          # SF_War.h: __WAR_MF, the formation's places (0 is never used)
OVER = (C.STATUS_GAMEOVER, C.STATUS_MISSIONCOMPLETED)


# ------------------------------------------------------------------------------------------------------------------
# the cameras


class Cameras(S.Camera):
    """draw_frame with the two cameras a mission has: camera[1] is the player's (`view`: chase or cockpit), camera[0] zooms in at
    the start, looks at the place where the player died, or circles the place of who had to survive (Star3000.c:648-662)"""

    def __init__(self, sim):
        super().__init__(sim)
        self.current = 0                            # status.current_camera
        self.y_rot0, self.zoom0 = 0, 1100           # camera[0], SF_Control.c:117-123
        self.tracking0 = False                      # camera[0].type: CAMERA_NORMAL, CAMERA_TRACKING after the player's death
        self.dead1, self.dead1_at = 0, None         # camera[1].counter2 and its place (it watched the player)

    def draw_frame(self):
        sim, p = self.sim, self.sim.player
        if sim.status in (C.STATUS_CRASHED, C.STATUS_GAMEOVERWAIT) or self.current == 0:
            kind, y_rot, zoom, lost = TRACKING if self.tracking0 else CHASE, self.y_rot0, self.zoom0, self.lost
        else:
            kind, y_rot, zoom, lost = self.view, 0, 1100, self.dead1_at if self.dead1 > 0 else None
        docked = sim.dock_status != DOCKING_OUT     # Draw_Frame.c:53-58
        ship = sim.by_addr[sim.dock_ship].d if docked else p
        ground = sim.which_set != SPACE_GFX
        self.viewed = False
        if kind == CHASE and not docked and lost is None:
            self.follow(p, y_rot, zoom)
        if kind == TRACKING or docked or lost is not None:              # 194-335
            self.seen_last_frame = False
            if kind == TRACKING or lost is not None:
                b = 30 if (ship.type >> 4) == BIG_SHIP and lost is None else 28
                self.x, self.y, self.z = (s32((asr(q, b) << b) + (1 << (b - 1))) for q in (ship.x_pos, ship.y_pos, ship.z_pos))
                sim.count('camera_tracking')
            if kind != TRACKING and lost is None:
                self.x, self.y, self.z = self.at(ship, 0, 7 << 21, 5 << 20, ship.x_rot, ship.y_rot, ship.z_rot)
                ship = p
                sim.count('camera_docked')
            if lost is not None:                                        # 289-297
                self.lost_rot = (self.lost_rot + 16) & 1023
                self.x, self.y = s32(lost[0] + (COS(self.lost_rot) << 15)), s32(lost[1] + (SIN(self.lost_rot) << 15))
                self.z = s32(lost[2] + (8 << 24))
                sim.count('camera_lost')
            if ground:
                self.z = max(self.z, s32(s32(sim.find_ground_height(self.x & M32, self.y & M32)) + (1 << 24)))
        elif ground:                                                    # 337-361
            self.z = max(self.z, s32(s32(sim.find_ground_height(self.x & M32, self.y & M32)) + (1 << 21)))
        if kind == COCKPIT and not docked and lost is None:             # 363-383
            self.x, self.y, self.z = self.at(p, 0, 0, 1 << 20, p.x_rot, p.y_rot, p.z_rot)
            self.viewed, self.seen_last_frame = True, False
            sim.count('camera_cockpit')
        self.engine_zoom += asr(ship.thrust_control, 6)                 # 389-391
        self.engine_zoom -= asr(self.engine_zoom, 4)
        self.near_by_ships()

    def follow(self, v, y_rot, zoom):
        """Draw_Frame.c:69-192 behind the player's ship; camera.x_rot is 0"""
        cy = (v.y_rot + y_rot) & ROT_LIMIT                              # 78-85
        if cy > HALF:
            cy -= FULL
        cy = asr(s32(cy * COS(0)), 12) & ROT_LIMIT
        zr = asr(v.z_rot, 10)
        back = asr(s32(zoom * self.size), 10)
        x = asr(s32(v.y_control * SIN(zr)), 1)                          # 91-99
        y = s32(-(back + self.engine_zoom) << 12)
        z = s32(s32(asr(back, 2) * COS((y_rot & ROT_LIMIT) >> 10)) + asr(s32(v.y_control * COS(zr)), 3))
        cx = (512 + asr(v.x_rot, 10)) & 1023                            # 131-132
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
        self.x, self.y, self.z = self.at(v, x, y, z, ((cx - 512) << 10) & ROT_LIMIT, asr(cy, 10) << 10, 0)     # 166-176
        self.seen_last_frame = True                                     # 192


# ------------------------------------------------------------------------------------------------------------------
# the mission


class Mission(S.MissionFighters):
    """a mission file with everything in it, from control_startmission to its end"""

    def __init__(self, mid):
        super().__init__(mid, whole=True)
        b = S.mission_bytes(mid)
        self.dock_to_finish, self.special_setup, self.scanner_bust, self.hits_allowed = b[13], b[14], b[15], b[34]
        n = clamp(struct.unpack_from('>i', b, 840)[0], 0, 128)
        self.ground = [list(b[844 + 4 * k:848 + 4 * k]) for k in range(n)]                        # mission.groundlist
        self.mission_timer = self.mission['mission_timer_file']
        self.flag_allgrounddead = self.flag_waitingtodock = 0
        self.enemy_groundcount = 0
        self.chain_next = self.chain_timer = 0
        self.mega_perf = self.performances[0]                           # one block: the mega setup is written into it
        self.camera = Cameras(self)
        planet = b[808:824].split(b'\0')[0].decode('latin1')            # mission.planettype -> its .info file: planet_data.comet_rate
        with open(os.path.join(D.RES, 'Info', planet.capitalize() + '.info'), 'rb') as fh:
            self.comet_rate = struct.unpack_from('>i', fh.read(), 20)[0]

    # ---------------------------------------------------------------- SF_Control.c control_startmission
    def add_ship(self, x_pos, y_pos, z_pos, x_rot, type_, sdb, perf):
        if (type_ >> 4) == S.PLAYERS_SHIP and self.special_setup != 0:  # 109-112
            perf = self.performances[0]
        return super().add_ship(x_pos, y_pos, z_pos, x_rot, type_, sdb, perf)

    def setup(self, relocate=True):
        self.status, self.status_count, self.status_dec = C.STATUS_ZOOMIN, 256, 8                 # 139
        super().setup(relocate)                                         # war_addmissionships, setup_tables
        self.flag_allgrounddead = sum(1 for g in self.ground if g[2] in (GROUND_DESTROY, GROUND_HIDDENDESTROY))   # 143-146
        if self.flag_allgrounddead == 0 and self.flag_allshipdead == 0 and self.flag_defendland == 0:             # 150-151
            self.flag_waitingtodock = 1

    # ---------------------------------------------------------------- SF_Control.c control_registerdeath
    def control_registerdeath(self, n):
        lost = self.camera.lost
        super().control_registerdeath(n)
        if self.camera.lost is not lost:                                # 290-311: somebody who had to survive
            self.camera.current = 0
        if n is self.pnode:                                             # 214-221, 333-336
            c = self.camera
            c.tracking0, c.current = True, 0
            c.dead1, c.dead1_at = 37, (n.d.x_pos, n.d.y_pos, n.d.z_pos)

    # ---------------------------------------------------------------- Update_Frame.c 694-717
    def comet(self):
        """the roll has said yes (Ice 800 of 1024 frames, Plastic 200, Warrior 128, elsewhere never): a comet falls if the camera of the
        last picture is above 64 cells, with Darkworld's graphics (Plastic) at any height"""
        c = self.camera
        if c.z <= (0 if self.which_set == D.DEATH_STAR else 64 << 24):
            return
        z = min(s32(c.z + (20 << 24)), 120 << 24)
        yv = (self.rand() & ((1 << 24) - 1)) - (1 << 23)                # add_bit's arguments, right to left
        xv = (self.rand() & ((1 << 24) - 1)) - (1 << 23)
        y = s32(c.y + (self.rand() & ((64 << 24) - 1)) - (32 << 24))
        x = s32(c.x + (self.rand() & ((64 << 24) - 1)) - (32 << 24))
        self.add_bit(x, y, z, xv, yv, -(1 << 18), 2, 2, 1, 0, 0, D.STYLE_COMET)
        self.count('comets')

    # ---------------------------------------------------------------- SF_Status.c
    def status_updatestatus(self, score_before):
        if self.display_lives > 0:
            self.display_lives -= 1
        if self.camera.dead1 > 0:                                       # 58-61
            self.camera.dead1 -= 1
        if self.status_count >= 0:
            self.status_count -= self.status_dec
        if self.pickup_count > 0:
            self.pickup_count -= 4
        if self.chain_timer > 0:                                        # 75-77
            self.chain_timer -= 1
            if self.chain_timer == 0:
                g = self.ground[self.chain_next]
                self.count('chain_reactions')
                self.static_explode((g[0] >> 1) + ((g[1] >> 1) << 7), 256)
        self.clock1 = (self.clock1 + 1) & 3
        self.clock2 = (self.clock2 + 1) & 31
        if self.clock3 < 1023:
            self.clock3 += 1
        if self.clock1 == 0 and self.fast_crystals > 0:                 # 87-94
            self.fast_crystals -= 1
            self.bonus_addpickup(1 + (self.rand() & 7))
        if self.clock2 == 0:
            if self.mission_timer > 0:                                  # 101-110
                self.mission_timer -= 1
                if self.mission_timer <= 0:
                    self.count('mission_timer_out')
                    self.control_gameover()
            if self.mega_ship > 0:                                      # 112-114
                self.mega_ship = (self.mega_ship - 1) & 255
                if self.mega_ship <= 0:
                    self.bonus_megasetup_cancel()
        if (self.rand() & 2047) == 2047 and self.space_mission == 0:    # 119-129: rolled in space as well
            y = self.rand()                                             # right to left
            x = self.rand()
            self.add_ship(x, y, 90 << 24, 0, C.PARACHUTE << 4, None, None)
        st, c = self.status, self.camera
        if st == C.STATUS_ZOOMIN:                                       # 138-153
            if self.status_count < 0:
                self.status_register(C.STATUS_CONTINUE, 32, 1)
                self.display_lives = 32
                if c.current == 0:
                    c.current = 1
            elif c.current == 0:
                c.y_rot0, c.zoom0 = -(self.status_count << 10), 1100 + (self.status_count << 6)
        elif st == C.STATUS_CONTINUE:                                   # 158-197
            if self.defence_timer > 0:
                self.defence_timer -= 1
            if self.flag_waitingtodock == 1 and self.docked != 0:
                self.status_register(C.STATUS_MISSIONCOMPLETEDWAIT, 64, 1)
                self.count('completed_by_docking')
            if self.flag_allgrounddead == 0 and self.flag_allshipdead == 0 and self.flag_defendland == 0 and \
                    self.flag_waitingtodock == 0:
                if self.dock_to_finish == 1:
                    self.flag_waitingtodock = 1
                    self.count('all_done_now_dock')
                else:
                    self.status_register(C.STATUS_MISSIONCOMPLETEDWAIT, 64, 1)
                    self.count('completed')
            if self.docked != 0:
                sd = self.by_addr[self.docked].d.special_data
                if sd.side != SDB_SIDE_FRIEND:
                    self.count('mothership_forgives')
                sd.side = SDB_SIDE_FRIEND
        elif st == C.STATUS_MISSIONCOMPLETEDWAIT:
            if self.status_count < 0:
                self.status_register(C.STATUS_MISSIONCOMPLETED, 0, 0)
        elif st == C.STATUS_CRASHED:                                    # 211-250
            if self.status_count < 0:
                c.current = 1
                C.Combat.respawn(self)
                self.count('respawns')
        elif st == C.STATUS_GAMEOVERWAIT:
            if self.status_count < 0:
                c.current = 1
                self.status_register(C.STATUS_GAMEOVER, 0, 0)

    def status_groundhit(self, x, y):
        self.enemy_groundcount += 1
        for k, g in enumerate(self.ground):
            if g[2] != GROUND_NULL and g[0] == x and g[1] == y:
                kind, g[2] = g[2], GROUND_NULL
                self.count('ground_award_%d' % kind)
                self.status_awardmissionbonus(kind, g[3], k, x, y)

    def status_awardmissionbonus(self, kind, var, k, x, y):
        """check_type 0: from a ground object (nothing calls it for a ship)"""
        if kind in GROUND_WEAPONS:
            self.player_perf.weapons[GROUND_WEAPONS[kind]] += var
        elif kind == GROUND_ADDTODEFENCETIME:
            self.defence_timer = 0 if var == 255 else self.defence_timer + var * 10
        elif kind in (GROUND_SETSHIPSHIELD, GROUND_TOGGLETIMER):
            if kind == GROUND_SETSHIPSHIELD:                            # and it goes on into the timer's case
                n = self.ships.start
                while n.status == 1:
                    if n.d.type == var:
                        n.d.shields = 256
                    n = n.next
            self.mission_timer = var if self.mission_timer == 0 else 0
        elif kind in (GROUND_DESTROY, GROUND_HIDDENDESTROY):
            self.flag_allgrounddead -= 1
        elif kind == GROUND_BLOWUPPREVIOUS:
            if k > 0:
                self.chain_next, self.chain_timer = k - 1, (var << 1) & 255     # chars of the status block
        elif kind == GROUND_OBJECTJAMSCANNER:
            self.scanner_bust = 0
        elif kind == GROUND_RANDOMAWARD:
            at = (x + y) >> 1
            if at & 1:
                self.bonus_weapon(*RANDOM_AWARDS[at & 7])
                self.count('random_award_weapon')
            else:                                                       # Bonus_Control.c:199 start_bonus_crystal_adder
                xg, yg = x >> 1, y >> 1
                self.adder = [s32(xg << 25), s32(yg << 25), (self.h[((yg << 1) << 8) | (xg << 1)] << 21) + (1 << 24), 1024]
                self.poly[(yg << 7) | xg] = D.OBJECT_BONUS_CRYSTAL_ADDER
                self.count('random_award_fountain')
        elif kind == GROUND_FEDNETHIT:
            if self.hits_allowed > 0:
                self.hits_allowed -= 1
            else:
                self.status_register(C.STATUS_GAMEOVERWAIT, 32, 1)

    def respawn(self):
        raise RuntimeError('status_updatestatus does it here')

    # ---------------------------------------------------------------- SF_Menu.c, SF_War.c: the orders
    def menu_changeformmode(self, mode):
        self.formation_mode = mode
        if mode == FORMATION_DEFENSIVE:
            self.menu_formationgroup()
        elif mode == FORMATION_AGGRESSIVE:
            self.menu_formationattack()

    def menu_formationgroup(self):
        """1527-1553: REGROUP. Every friend that attacks, in list order, as long as there are places"""
        self.war_squashformationup()
        k = self.ships.start
        while k.status == 1:
            sd = k.d.special_data
            if isinstance(sd, S.Sdb) and sd.alive == 1 and sd.side == SDB_SIDE_FRIEND and sd.mode == MODE_ATTACK:
                self.count('order_recalled' if self.war_addshiptoformation(k) else 'order_no_place')
            k = k.next

    def menu_formationattack(self):
        """1557-1581: ATTACK. Everybody in the formation who finds a target within 127 cells"""
        for k in range(WAR_MF):
            n = self.by_addr.get(self.formation[k]) if self.formation[k] else None
            if n is None:
                continue
            sd = n.d.special_data
            if self.ship_setmultipletargets(n, WAR_SR_AREA, sd.side) == 1:
                if self.war_settoattack(n, n.d.target) == 1:
                    sd.formation = self.formation[k] = 0
                    self.count('order_sent')
            else:
                self.count('order_no_target')

    def war_squashformationup(self):
        """1140-1165: the gaps are closed, everybody keeps the order"""
        place = 1
        for k in range(1, WAR_MF):
            a = self.formation[k]
            if a:
                n = self.by_addr[a]
                self.formation[k] = n.d.special_data.formation = 0
                self.war_setformationposition(n, place)
                if place != k:
                    self.count('order_moves_up')
                place += 1

    def war_setformationposition(self, n, k):
        """1085-1117; the place is free"""
        sd = n.d.special_data
        sd.offset = tuple(v << 22 for v in S.PLACES[k])
        self.formation[k], sd.formation = addr(n), k
        self.set_command(sd, PLAYER_ADDR)
        sd.mode, sd.dist = MODE_FORMATION, 0

    ORDERS = {'normal': lambda s: s.menu_changeformmode(FORMATION_NORMAL),
              'aggressive': lambda s: s.menu_changeformmode(FORMATION_AGGRESSIVE),
              'defensive': lambda s: s.menu_changeformmode(FORMATION_DEFENSIVE),
              'regroup': lambda s: s.menu_formationgroup(), 'attack': lambda s: s.menu_formationattack()}

    # ---------------------------------------------------------------- the test frame
    def apply_flight(self, ops):
        for op in ops:
            if op[0] == 'order':
                self.ORDERS[op[1]](self)
                self.count('order_%s' % op[1])
            elif op[0] == 'lock':                                       # a ground object: its grid ref
                self.set_target(self.player, op[1])
            else:
                super().apply_flight([op])

    @property
    def over(self):
        return self.status in OVER


# ------------------------------------------------------------------------------------------------------------------
# what is compared: one checksum per frame and group of things

GROUPS = ('state', 'ships', 'shots', 'player', 'maps')
FLAGS = ('allgrounddead', 'allshipdead', 'defendland', 'waitingtodock')


def key_of(place, v):
    v = s32(v)
    return v if v < 16384 else place.get(v, KEY_GONE)


def words(sim, draws):
    """{group: int32 words}, the fixture's `words` text says what they are"""
    live = sim.ships.active()
    place = {addr(n): KEY_LIST + i for i, n in enumerate(live)}
    place[PLAYER_ADDR] = KEY_PLAYER
    c, p, battle = sim.camera, sim.player, isinstance(sim, S.DemoBattle)
    state = [sim.rng.s1, sim.rng.s2, draws, sim.status, sim.status_count, sim.status_dec, sim.score, sim.lives, sim.defence_timer,
             sim.mission_timer, sim.destroyed, sim.enemy_aircount, sim.enemy_groundcount] + [getattr(sim, 'flag_' + k) for k in FLAGS] + \
        [sim.friendly_fire, sim.formation_mode] + [place.get(a, KEY_GONE) if a else 0 for a in sim.formation[1:]] + \
        [sim.dock_status, sim.dock_counter, place.get(sim.docked, KEY_GONE) if sim.docked else 0, sim.scanner_bust, sim.hits_allowed,
         sim.laser_counter, sim.missile_counter, sim.pod_counter] + sim.bonus_words()
    ships = []
    for r in sim.ship_rows():
        ships += r
    for r in S.mission_rows(sim, raw=True, sparse=True):
        ships += r
    shots = [sim.beam_on, sim.beam_xb, sim.beam_yb]
    for r in sim.laser_rows() + sim.smoke_rows() + sim.bit_rows() + sim.expl_rows():
        shots += r
    if battle:                                                          # nobody flies: the camera
        player = F.state_words(sim) + [c.x, c.y, c.z, S.CAMERA_NUMBER[c.type], place.get(addr(c.ship), KEY_GONE), c.side, c.instance]
    else:
        player = sim.player_words() + F.state_words(sim) + [key_of(place, a) for a in (p.target, p.target2, p.target3)] + \
            [p.can_see, c.x, c.y, c.z, int(c.viewed)]
    return {'state': state, 'ships': ships, 'shots': shots, 'player': player}


def crc(ws):
    return zlib.crc32(struct.pack('<%dI' % len(ws), *[v & M32 for v in ws]))


def checks(sim, draws):
    w = words(sim, draws)
    m = zlib.crc32(bytes(sim.coll), zlib.crc32(bytes(sim.poly), zlib.crc32(bytes(sim.h))))
    return [crc(w[g]) & 65535 for g in GROUPS[:4]] + [m & 65535]


FORMAT = {
    'purpose': 'Whole missions, from the start to their end, as the original flies them (tools/space_sim.py --make-fixtures). Written '
               'from the C/asm and the original data, checked against the original\'s machine code (tools/arm_referee.py missions), not '
               'against any JS. Replayed by tests/space_test.js.',
    'how to replay': '1. a new game of the mission, every option off, with the player\'s performance block `perf` (engine, control, '
                     'shields, 13 weapons); a mission with a special setup brings its own. References to dead entries of the ships '
                     'list read whoever has the place now (game.raw). 2. row 0 = after control_startmission and the update_frame '
                     'before the loop. 3. per frame: the inputs of the frame, update_frame, status_updatestatus, draw_frame (the camera '
                     'sets can_see), compare. The last frame is the one that ends the main loop.',
    'inputs': 'zlib + base64 of JSON: rows [frame, op, ...], applied in order before that frame. ["pose", x_pos, y_pos, z_pos, x_rot, '
              'y_rot, z_rot, x_dir, y_dir, speed]; ["stick", x, y, z, thrust] = these control values, persists; ["keys", mask] = the '
              'digital pad (1 right, 2 left, 4 up, 8 down, 16 thrust), persists; ["fire", weapon id or null], persists; ["shields", n]; '
              '["ammo", i, n] = weapons[i] of the block flown; ["pods", n]; ["target", i or null] = the lock on entry i of the ships '
              'list; ["lock", grid ref] = the lock on a ground object; ["view", "chase" or "cockpit"]; ["hit", i, n] = the shields of '
              'entry i become n; ["move", i, x, y, z] = entry i is there; ["order", "normal", "aggressive", "defensive", "regroup" or '
              '"attack"] = the menu\'s order.',
    'checks': 'base64 of u16 (little endian): for every frame 0..frames the low half of a CRC-32 for each of `groups`. The CRC runs over '
              'the group\'s int32 words, little endian: state = [s1, s2, draws, status, status_count, status_decrement, score, lives, '
              'defence_timer, mission_timer, destroyed, enemy_aircount, enemy_groundcount, flags allgrounddead, allshipdead, '
              'defendland, waitingtodock, friendly_fire, formation_mode, formation[1..7] (keys), docked.status, docked.counter, '
              'status.docked (key), scanner_bust, hits_allowed, laser_counter, missile_counter, pod_counter, then bonus_fnv\'s 16 words of '
              'combat_*.json]; ships = ships_fnv\'s rows of combat_*.json (all entries), then the rows of the mission\'s fighters_*.json '
              'files (`fighter_words`: one per small ship, big ship, satellite, vehicle; the words that nothing reads for the last three are 0, '
              'as in its sparse files); shots = [beam_on, beam_xb, beam_yb], the rows '
              'of lasers, smokes, pieces, explosions; player = player_fnv\'s words of combat_*.json, flight_*.json\'s words, the '
              'keys of target, target2, target3, can_see, the camera\'s x, y, z, viewed (in the battle D/1: flight_*.json\'s words, '
              'the camera\'s x, y, z, type 0 chase, 1 cockpit, 2 tracking, 3 flyby, the key of its ship, side, instance); maps = CRC-32 over the height, poly and '
              'collision map. Keys: 0 none, a grid ref below 16384, 1048576 the player, 1048577 + i entry i of the ships list, '
              '1048831 a place that is free.',
    'status': '0 zoom-in, 1 continue, 2 mission completed, 3 crashed, 4 game over wait, 5 game over, 6 mission completed wait '
              '(SF_Status.h).',
}


# ------------------------------------------------------------------------------------------------------------------
# a flight


class Run:
    """flies a mission with a script and records what the fixture stores"""

    def __init__(self, mid, perf, trace=None, salt=0):
        self.mid, self.perf, self.trace = mid, perf, trace
        sim = self.sim = Mission(mid)
        sim.player_perf = C.Perf(perf, 'normal')
        sim.boot()
        self.inputs, self.checks, self.story = [], [checks(sim, sim.boot_draws)], []
        self.r = D.XorShift32(0x5ACE0000 + salt * 65536 + zlib.crc32(mid.encode()) % 65536)
        if trace and trace[0] <= 0:
            print(trace_text(sim, [], sim.boot_draws))
        self.start = {sd.i: sd for sd in sim.sdbs}

    def frame(self, ops=()):
        sim = self.sim
        if sim.over:
            raise RuntimeError('%s is over' % self.mid)
        f, ops = sim.frame_no + 1, [list(o) for o in ops]
        if ops:
            self.inputs.append([f] + ops)
        was = [sim.status, sim.lives, sim.flag_allshipdead, sim.flag_waitingtodock, sim.dock_status, sim.formation_mode]
        draws = sim.tick(ops)
        self.checks.append(checks(sim, draws))
        now = [sim.status, sim.lives, sim.flag_allshipdead, sim.flag_waitingtodock, sim.dock_status, sim.formation_mode]
        if now != was:
            self.story.append([f] + now)
        if self.trace and self.trace[0] <= f <= self.trace[1]:
            print(trace_text(sim, ops, draws))

    # ---- helpers for the scripts
    @property
    def p(self):
        return self.sim.player

    def node(self, i):
        """the living ship of the file's place i, or None"""
        sd = self.sim.sdbs[i]
        n = self.sim.by_addr[sd.ship]
        return n if sd.alive == 1 and n.d.special_data is sd and n.d.shields > 0 else None

    def nodes(self, cond=lambda s, sd: True):
        return [n for n in self.sim.ships.active() if n.d.shields > 0 and isinstance(n.d.special_data, S.Sdb) and
                n.d.special_data.alive == 1 and cond(n.d, n.d.special_data)]

    def prey(self):
        """who still has to die"""
        return self.nodes(lambda s, sd: sd.kill in (KILL_MUSTDIE, KILL_MUSTSTOPFLIGHT))

    def wards(self):
        """who has to survive"""
        return self.nodes(lambda s, sd: sd.kill in (KILL_MUSTSURVIVE, KILL_MUSTSURVIVEFLIGHT))

    def friends(self):
        return self.nodes(lambda s, sd: sd.side == SDB_SIDE_FRIEND and (s.type >> 4) == SMALL_SHIP)

    def foes(self):
        """every enemy fighter, the ones that ships launched included"""
        return [n for n in self.sim.ships.active() if (n.d.type >> 4) == SMALL_SHIP and n.d.shields > 0 and
                side_of(n.d.special_data) == SDB_SIDE_ENEMY]

    def place(self, n):
        return self.sim.ships.active().index(n)

    def dist(self, s, p=None):
        p = p or self.p
        return max(abs(s32(getattr(s, k) - getattr(p, k))) for k in ('x_pos', 'y_pos', 'z_pos'))

    def free(self, a, b):
        """no rock, no gun on the straight line from a to b (the last cells before b do not count)"""
        n = max(1, max(abs(s32(q - w)) for q, w in zip(a, b)) // (CELL // 2))
        for k in range(n):
            x, y, z = (s32(q + s32(w - q) * k // n) for q, w in zip(a, b))
            if self.sim.check_collision(x & M32, y & M32, z) != 0:
                return False
        return True

    def look(self, s, cells, lead=0, speed=0, side=None, up=0):
        """a pose `cells` from the ship s with the nose on the spot where it is in `lead` frames, and nothing in between. side: 0..1023
        the direction it stands in (None: any)"""
        t = [s32(s.x_pos + s.x_vel * lead), s32(s.y_pos + s.y_vel * lead), s32(s.z_pos + s.z_vel * lead)]
        first = self.r.below(16) if side is None else side // 64
        for k in range(48):
            a = ((first + k) & 15) * 64
            z = up + (0, 4, -4)[k // 16]
            q = [s32(t[0] + (SIN(a) * cells << 12)), s32(t[1] + (COS(a) * cells << 12)), s32(t[2] + z * CELL)]
            if self.free(q, t):
                break
        xr, yr, _ = target_finder(q[0], q[1], q[2], t[0], t[1], t[2])
        return ['pose'] + q + [xr, yr, 0, xr, yr, speed]

    def behind(self, s, cells, lead=0, speed=None):
        """a pose `cells` behind the ship s on its course, nose on where it will be"""
        x, y, z = D.rotate_node_from_c(0, -int(cells * CELL), CELL >> 2, s.x_rot, s.y_rot, 0)
        q = [s32(s.x_pos + x), s32(s.y_pos + y), s32(s.z_pos + z)]
        t = [s32(s.x_pos + s.x_vel * lead), s32(s.y_pos + s.y_vel * lead), s32(s.z_pos + s.z_vel * lead)]
        xr, yr, _ = target_finder(q[0], q[1], q[2], t[0], t[1], t[2])
        return ['pose'] + q + [xr, yr, 0, xr, yr, s.speed if speed is None else speed]

    def over_rock(self, ref, cells, speed=300):
        """a pose `cells` from the ground object at the grid ref, nose on its middle"""
        x, y = (ref & 127) << 1, ref >> 7 << 1
        t = [s32(x << 24), s32(y << 24), ((self.sim.h[(y << 8) | x] - 17) << 21) + (1 << 22)]
        a = self.r.below(16) * 64
        q = [s32(t[0] + (SIN(a) * cells << 12)), s32(t[1] + (COS(a) * cells << 12)), s32(t[2] + CELL * (self.r.below(5) - 1))]
        xr, yr, _ = target_finder(q[0], q[1], q[2], t[0], t[1], t[2])
        return ['pose'] + q + [xr, yr, 0, xr, yr, speed]

    def over_house(self, ref, cells, speed=300):
        """a pose `cells` from the ground object at the grid ref and well above the land, nose on its foot"""
        x, y = (ref & 127) << 1, ref >> 7 << 1
        t = [s32(x << 24), s32(y << 24), ((self.sim.h[(y << 8) | x] - 17) << 21) + (1 << 22)]
        a = self.r.below(16) * 64
        q = [s32(t[0] + (SIN(a) * cells << 12)), s32(t[1] + (COS(a) * cells << 12)), 0]
        land = max(self.sim.h[(((q[1] >> 24) + dy & 255) << 8) | ((q[0] >> 24) + dx & 255)] for dy in (-1, 0, 1, 2) for dx in (-1, 0, 1, 2)) - 17
        q[2] = max(t[2], land << 21) + CELL * (3 + self.r.below(3))
        xr, yr, _ = target_finder(q[0], q[1], q[2], t[0], t[1], t[2])
        return ['pose'] + q + [xr, yr, 0, xr, yr, speed]

    def mothers(self):
        return self.nodes(lambda s, sd: s.type == MOTHER_SHIP and sd.side == SDB_SIDE_FRIEND)

    def at(self, s, x, y, z, speed):
        """a pose at the place (x, y ahead, z, in cells) of the ship s, on its course"""
        dx, dy, dz = D.rotate_node_from_c(int(x * CELL), int(y * CELL), int(z * CELL), s.x_rot, s.y_rot, s.z_rot)
        return ['pose', s32(s.x_pos + dx), s32(s.y_pos + dy), s32(s.z_pos + dz), s.x_rot, s.y_rot, s.z_rot, s.x_rot, s.y_rot, speed]

    def care(self, floor=100):
        """fresh shields before they run out (the god mode of the scripts)"""
        return [['shields', self.p.performance.shields << 5]] if self.sim.alive() and self.p.shields < floor else []

    def trigger(self, ops, fire):
        """the fire key, only when it changes"""
        if fire != self.sim.fire:
            ops.append(['fire', fire])
        return ops


def trace_text(sim, ops, draws):
    """the state in words; tests/space_test.js prints the same lines"""
    w = words(sim, draws)
    out = ['F%d in=%s' % (sim.frame_no, json.dumps(ops, separators=(',', ':')))]
    for g in ('state', 'player'):
        out.append('  %s %s' % (g, ' '.join(str(s32(v)) for v in w[g])))
    for k, r in enumerate(sim.ship_rows()):
        out.append('  entry %d %s' % (k, ' '.join(str(s32(v)) for v in r)))
    for r in S.mission_rows(sim, raw=True, sparse=True):
        out.append('  ship %s' % ' '.join(str(s32(v)) for v in r))
    for name, rows in (('laser', sim.laser_rows()), ('smoke', sim.smoke_rows()), ('bit', sim.bit_rows()), ('boom', sim.expl_rows())):
        for k, r in enumerate(rows):
            out.append('  %s %d %s' % (name, k, ' '.join(str(s32(v)) for v in r)))
    return '\n'.join(out)


# ------------------------------------------------------------------------------------------------------------------
# the pilots: scripts that read the oracle's state and yield each frame's inputs, which the fixture stores

STOCK, STRONG = S.STOCK, S.STRONG
LASER, ATG, ATA, MEGA, BEAM, MULTI, MINE, ECM = C.W_LASER, C.W_ATG, C.W_ATA, C.W_MEGA, C.W_BEAM, C.W_MULTI, C.W_MINE, C.W_ECM


def flown(run, script):
    """to the end of the script or of the mission"""
    for ops in script(run):
        run.frame(ops)
        if run.sim.over:
            break


def wait(run, frames, fire=None, floor=100):
    for _ in range(frames):
        yield run.trigger(run.care(floor) if floor else [], fire)


def begin(run):
    """the zoom-in, and out of the bay when the mission starts in it"""
    yield from wait(run, 36)
    if run.sim.dock_status != DOCKING_OUT:
        yield from launch(run)


def strike(run, n, arms=(LASER,), cells=9, lead=6, every=8, speed=300, limit=400, turn=16, stock=True, up=0):
    """shoots at the ship n until it is gone: a fresh place every `every` frames, the next weapon every `turn` frames"""
    s, sim = n.d, run.sim
    gen = sim.gen[addr(n)]
    big = (s.type >> 4) == BIG_SHIP
    for k in range(limit):
        if s.shields <= 0 or sim.gen[addr(n)] != gen or n.status != 1:
            break
        ops, fire = run.care(), None
        if sim.alive():
            if k % every == 0:
                ops.append(run.look(s, cells, lead, speed, None, up) if big or run.r.below(2) else run.behind(s, cells * 0.6, lead))
            fire = arms[k // turn % len(arms)]
            if fire in (ATA, MULTI) and sim.player.target != addr(n):
                ops.append(['target', run.place(n)])
            if stock and fire != LASER and run.p.performance.weapons[fire] < 2:
                ops.append(['ammo', fire, 20])
        yield run.trigger(ops, fire)
    yield run.trigger([['target', None]], None)


def sweep(run, arms=(LASER,), limit=6000, **how):
    """everybody who has to die, the nearest first. Who has to survive gets fresh shields as well"""
    end = run.sim.frame_no + limit
    while run.prey() and not run.sim.over and run.sim.frame_no < end:
        yield from strike(run, min(run.prey(), key=lambda n: run.dist(n.d)), arms, **how)
        yield [['hit', run.place(n), n.d.performance.shields << 5] for n in run.wards() if n.d.shields < n.d.performance.shields << 4]


def dock(run, limit=700, pick=0):
    """into the bay of a mothership, from behind, on her course"""
    sim = run.sim
    for k in range(limit):
        ops = run.care()
        m = run.mothers()
        if m and sim.alive() and sim.dock_status == DOCKING_OUT and k % 40 == 0:
            ops += [['stick', 0, 0, 0, 300], run.at(m[pick % len(m)].d, 0, -4, 0.2, 1700)]
        yield run.trigger(ops, None)


def launch(run, frames=40):
    """out of the bay: the fire key, then away"""
    for k in range(frames):
        yield run.trigger(run.care(), LASER if 3 <= k < 6 else None)


def guns(run, limit=400, arms=(LASER, ATG, MULTI)):
    """the ground objects of the mission's list, then a few rocks: by laser, missile, bomb"""
    sim = run.sim
    refs = [(g[1] >> 1 << 7) | (g[0] >> 1) for g in sim.ground if g[2] != GROUND_NULL]
    refs += [i for i in range(run.r.below(500), 16384, 1543) if 0 < sim.poly[i] < 64][:6]
    for ref in refs:
        for k in range(limit):
            if not 0 < sim.poly[ref] < 60 or sim.over:
                break
            ops, fire = run.care(), None
            if sim.alive():
                if k % 12 == 0:
                    ops.append(run.over_rock(ref, 7))
                fire = arms[k // 12 % len(arms)]
                if fire != LASER and run.p.performance.weapons[fire] < 2:
                    ops.append(['ammo', fire, 20])
                if fire in (ATA, ATG, MULTI) and s32(sim.player.target) != ref:
                    ops.append(['lock', ref])
            yield run.trigger(ops, fire)
        yield run.trigger([['target', None]], None)


def bases(run, limit=240, arms=(MEGA, LASER, ATG), spare=(), only=None):
    """a planet's ground list, object by object in the file's order: by bomb, laser and missile, from above"""
    sim = run.sim
    for k, g in enumerate(sim.ground):
        kind, ref = g[2], (g[1] >> 1 << 7) | (g[0] >> 1)
        if kind in spare or (only is not None and kind not in only):
            continue
        for j in range(limit):
            if sim.ground[k][2] == GROUND_NULL or sim.over:
                break
            ops, fire = run.care(), None
            if sim.alive() and sim.dock_status == DOCKING_OUT:
                if j % 12 == 0:
                    ops.append(run.over_house(ref, 8))
                fire = arms[j // 12 % len(arms)]
                if fire != LASER and run.p.performance.weapons[fire] < 2:
                    ops.append(['ammo', fire, 20])
                if fire == ATG and s32(sim.player.target) != ref:
                    ops.append(['lock', ref])
            yield run.trigger(ops, fire)
        yield run.trigger([['target', None]], None)


# ---- the flights

def win(*arms, **how):
    """everything that has to die dies, then home"""
    first = how.pop('first', None)

    def script(run):
        yield from begin(run)
        if first:
            yield from first(run)
        yield from sweep(run, arms or (LASER,), **how)
        if run.sim.dock_to_finish or run.sim.flag_waitingtodock:
            yield from dock(run)
        yield from wait(run, 100)
    script.__doc__ = win.__doc__
    return script


def loss(kill, shields=0):
    """who has to survive dies, after a while in the fight"""

    def script(run):
        yield from begin(run)
        yield from hunt(run, 160)
        n = run.wards()
        n = n[kill % len(n)]
        yield [run.look(n.d, 14, 0, 0, None, 1), ['hit', run.place(n), shields]]
        yield from wait(run, 200)
    script.__doc__ = loss.__doc__
    return script


def late(run):
    """nobody does anything: the mission's clock runs out"""
    yield from begin(run)
    yield from wait(run, (run.sim.mission_timer + 2) * 32 + 200)


def hunt(run, frames, arms=(LASER,)):
    """whoever is near"""
    end = run.sim.frame_no + frames
    while run.sim.frame_no < end and not run.sim.over:
        foe = [n for n in run.foes()]
        if not foe or not run.sim.alive():
            yield run.trigger(run.care(), None)
            continue
        yield from strike(run, min(foe, key=lambda n: run.dist(n.d)), arms, 5, limit=min(60, end - run.sim.frame_no))


def three_lives(run):
    """no god mode: among the enemies until the last ship is gone; each time a new one appears where the last one died"""
    yield from begin(run)
    for k in range(1500):
        ops = []
        foe = run.foes() + run.nodes(lambda s, sd: sd.side == SDB_SIDE_ENEMY and (s.type >> 4) == BIG_SHIP)
        if run.sim.alive() and run.sim.status == C.STATUS_CONTINUE and foe:
            if run.p.shields > 24:
                ops.append(['shields', 24])
            if k % 40 == 0:
                n = min(foe, key=lambda n: run.dist(n.d))
                ops.append(run.behind(n.d, 3, 0) if k % 80 else run.at(n.d, 0.4, 3, 0.2, 300))
        yield run.trigger(ops, LASER if k % 9 < 4 else None)


def rough(run):
    """three lives lost to the rocks: full thrust, straight on, no hand on the stick"""
    yield from begin(run)
    for k in range(1600):
        ops = []
        if run.sim.alive():
            if run.p.shields > 20 or k % 200 == 0:
                ops.append(['shields', 20])
            if k % 45 == 0:
                rock = [i for i in range(run.r.below(300), 16384, 311) if 9 <= run.sim.poly[i] < 25]
                ops += [run.over_rock(rock[run.r.below(len(rock))], 6, 1500), ['keys', 16]]
        yield run.trigger(ops, None)


def stick(run):
    """by the stick alone, through the rocks, every weapon in turn, both views"""
    yield from begin(run)
    r, keys = run.r, 16
    arms = (LASER, ATA, LASER, MEGA, MINE, MULTI, LASER, ATG, BEAM, ECM)
    for k in range(900):
        ops = run.care(60)
        if k % 16 == 0:
            keys = (0, 16)[r.below(3) > 0] | (0, 1, 2)[r.below(3)] | (0, 4, 8)[r.below(3)]
            ops.append(['keys', keys])
        if k % 150 == 60:
            ops.append(['view', 'cockpit' if (k // 150) & 1 else 'chase'])
        if k % 90 == 0 and run.sim.alive():                             # in front of the next rock
            rock = [i for i in range(r.below(300), 16384, 173) if 0 < run.sim.poly[i] < 25]
            ref = rock[r.below(len(rock))]
            ops += [run.over_rock(ref, 8, 900), ['lock', ref] if k % 180 else ['target', None]]
        fire = arms[k // 40 % len(arms)] if k % 40 < 24 else None
        if fire not in (None, LASER, BEAM) and run.p.performance.weapons[fire] < 2:
            ops.append(['ammo', fire, 10])
        yield run.trigger(ops, fire)


def orders(*names):
    """the wingmen get one order after the other, near them, in the fight and out of it"""

    def script(run):
        yield from begin(run)
        r = run.r
        for k in range(1000):
            ops = run.care()
            if run.sim.alive():
                if k % 50 == 20:
                    ops.append(['order', names[k // 50 % len(names)]])
                foe, own = run.foes(), run.friends()
                if k % 100 == 0 and own:                                # beside one's own: who waits for the leader joins
                    ops.append(run.at(own[k // 100 % len(own)].d, 1.5, 1, 1, 400))
                if k % 200 == 15 and sum(map(bool, run.sim.formation)) > 2:      # the first in line is lost: the next order closes the gap
                    lead = next(a for a in run.sim.formation if a)
                    ops.append(['hit', run.place(run.sim.by_addr[lead]), 0])
                elif k % 100 == 60 and foe:                             # and into the enemy
                    ops.append(run.behind(foe[r.below(len(foe))].d, 5, 4))
                elif k % 100 == 75 and foe and own:                     # an enemy comes close
                    p, n = run.p, foe[r.below(len(foe))]
                    ops.append(['move', run.place(n), s32(p.x_pos + 5 * CELL), s32(p.y_pos - 3 * CELL), s32(p.z_pos + CELL)])
            yield run.trigger(ops, LASER if k % 30 < 12 else None)
    script.__doc__ = orders.__doc__
    return script


def mutiny(run):
    """the pilot fires on his own people until they turn on him; then the mothership, which has turned as well, shoots back. Docked, she is a friend again"""
    yield from begin(run)
    for k in range(700):
        ops, fire = run.care(), None
        own = run.friends() + run.mothers()
        if own and run.sim.alive() and k < 460:
            n = own[k // 60 % len(own)]
            if k % 10 == 0:
                ops.append(run.behind(n.d, 6, 3))
            if n.d.shields < 60:
                ops.append(['hit', run.place(n), n.d.performance.shields << 5])
            fire = LASER
        elif k % 40 == 0 and run.sim.dock_status == DOCKING_OUT and run.sim.alive():
            m = [n for n in run.nodes(lambda s, sd: s.type == MOTHER_SHIP)]
            if m:
                ops += [['stick', 0, 0, 0, 300], run.at(m[0].d, 0, -4, 0.2, 1700)]
        yield run.trigger(ops, fire)


def deep(run):
    """below zero, where the mothership comes from: the enemies come close at every height from -60 to 5 cells"""
    yield from begin(run)
    r = run.r
    for k in range(600):
        ops = run.care()
        if run.sim.alive():
            p, foe = run.p, run.foes()
            if k % 120 == 0:
                ops.append(['pose', s32(r.below(256) * CELL), s32(r.below(256) * CELL), -(4 + 14 * (k // 120)) * CELL, 0, 0, 0, 0, 0, 800])
            elif k % 24 == 5 and foe:
                n = foe[r.below(len(foe))]
                ops.append(['move', run.place(n)] + [s32(q + (r.below(5) - 2) * CELL) for q in (p.x_pos, p.y_pos, p.z_pos)])
            elif k % 24 == 12 and foe:
                n = min(foe, key=lambda n: run.dist(n.d))
                ops.append(run.behind(n.d, 3, 3))
        yield run.trigger(ops, (LASER, ATA)[k // 60 & 1] if k % 20 < 9 else None)


ALL = ('attack', 'regroup', 'defensive', 'attack', 'aggressive', 'regroup', 'normal', 'attack', 'defensive', 'aggressive', 'defensive',
       'normal')
SCRIPTS = {
    'T/8': (('win', win(LASER, ATA), STOCK), ('fail', loss(0), STOCK), ('orders', orders(*ALL), STRONG), ('stick', stick, STRONG)),
    'E/2': (('win', win(LASER, ATA, MULTI), STOCK), ('fail', loss(1), STOCK), ('orders', orders(*ALL[3:], *ALL[:3]), STRONG), ('stick', stick, STRONG)),
    'E/12': (('win', win(MEGA, LASER, BEAM, first=guns), STRONG), ('fail', three_lives, STOCK), ('orders', orders(*ALL), STRONG), ('stick', stick, STRONG)),
    'M/2': (('win', win(LASER, ATA, first=guns), STOCK), ('fail', loss(2), STOCK), ('stick', stick, STRONG)),
    'M/5': (('win', win(LASER, first=lambda run: hunt(run, 500, (LASER, ATA))), STOCK), ('fail', loss(0), STOCK), ('stick', stick, STRONG),
            ('deep', deep, STRONG)),
    'M/6': (('win', win(LASER, MULTI, ATA), STRONG), ('fail', three_lives, STOCK), ('orders', orders(*ALL[5:], *ALL[:5]), STRONG), ('stick', stick, STRONG)),
    'M/11': (('win', win(MEGA, LASER, first=lambda run: hunt(run, 300)), STRONG), ('fail', loss(0), STOCK), ('orders', orders(*ALL), STRONG),
             ('mutiny', mutiny, STRONG)),
    'M/12': (('win', win(LASER, MEGA), STOCK), ('fail', rough, STOCK), ('orders', orders(*ALL[2:], *ALL[:2]), STRONG)),
    'H/8': (('win', win(LASER, MULTI, cells=5), STRONG), ('fail', loss(1), STOCK), ('orders', orders(*ALL[7:], *ALL[:7]), STRONG)),
    'H/10': (('win', win(BEAM, LASER, MEGA), STRONG), ('fail', three_lives, STOCK), ('stick', stick, STRONG)),
    'H/12': (('win', win(LASER, MULTI), STRONG), ('fail', loss(2), STOCK), ('orders', orders(*ALL), STRONG), ('mutiny', mutiny, STRONG)),
    # three on planets, for the orders over the ground
    'T/7': (('orders', orders(*ALL), STRONG),),
    'H/7': (('orders', orders(*ALL[4:], *ALL[:4]), STRONG),),
    'H/14': (('orders', orders(*ALL[1:], *ALL[:1]), STRONG),),
    # planets with a list of ground objects: what each kind of entry does, the timers, the two ends. Comets fall in T/13 and M/13 (Warrior, high
    # up) and in T/4 (Plastic, always)
    'T/2': (('base', win(LASER, ATA, first=bases), STRONG),),
    'T/3': (('base', win(LASER, ATA, first=bases), STRONG),),
    'T/4': (('base', win(LASER, MULTI, first=bases), STRONG),),
    'T/5': (('late', late, STRONG),),
    'T/13': (('base', win(LASER, MULTI, first=bases), STRONG),),
    'T/15': (('base', win(LASER, ATA, first=bases), STRONG),),
    'E/1': (('base', win(LASER, ATA, first=bases), STRONG),),
    'E/4': (('base', win(LASER, ATA, first=bases), STRONG),),
    'E/15': (('mutiny', mutiny, STRONG),),
    'M/1': (('base', win(LASER, MEGA, first=bases), STRONG),),
    'M/3': (('spare', win(LASER, first=lambda run: bases(run, only=(GROUND_FEDNETHIT,))), STRONG),),
    'M/7': (('base', win(LASER, ATA, first=bases), STRONG),),
    'M/13': (('base', win(LASER, ATA, first=bases), STRONG),),
    'M/14': (('base', win(LASER, ATA, first=bases), STRONG),),
}


def fly(mid, name, trace=None):
    k, (_, script, perf) = next((k, q) for k, q in enumerate(SCRIPTS[mid]) if q[0] == name)
    run = Run(mid, perf, trace, k + 1)
    flown(run, script)
    return run


BATTLE = 'D/1'
BATTLE_SEEDS = S.BATTLE_SEEDS[:2]


class SpaceBattle(S.DemoBattle):
    """D/1 has no ground objects of its own, but rocks that shots destroy"""
    enemy_groundcount = 0

    def status_groundhit(self, x, y):
        self.enemy_groundcount += 1


def battle(seeds, trace=None):
    """D/1, which the original plays by itself (Star3000.c game_demo): 240 x 32 frames and the wait"""
    sim = SpaceBattle(BATTLE, seeds)
    sim.boot()
    sim.score_ = 0
    sim.flag_allgrounddead = sim.scanner_bust = sim.hits_allowed = 0
    sim.flag_waitingtodock = int(sim.flag_allshipdead == 0 and sim.flag_defendland == 0)        # SF_Control.c:152 (nothing has to die in D/1)
    out = [checks(sim, sim.rng.draws)]
    if trace and trace[0] <= 0:
        print(trace_text(sim, [], sim.rng.draws))
    while sim.status != C.STATUS_GAMEOVER:
        d = sim.tick()
        out.append(checks(sim, d))
        if trace and trace[0] <= sim.frame_no <= trace[1]:
            print(trace_text(sim, [], d))
    return sim, out


def packed(rows):
    return base64.b64encode(struct.pack('<%dH' % (len(rows) * len(GROUPS)), *[v for r in rows for v in r])).decode('ascii')


def ending(sim):
    return {'status': sim.status, 'score': sim.score, 'lives': sim.lives, 'enemies_shot': sim.enemy_aircount, 'ground_objects': sim.destroyed}


def block(j):
    """-> what the fixture stores for one flight, or for one battle"""
    t0 = time.time()
    mid, name = j
    if mid == BATTLE:
        sim, rows = battle(BATTLE_SEEDS[int(name)])
        b = {'seeds': list(BATTLE_SEEDS[int(name)])}
    else:
        run = fly(mid, name)
        sim, rows = run.sim, run.checks
        _, script, perf = next(q for q in SCRIPTS[mid] if q[0] == name)
        b = {'doc': ' '.join(script.__doc__.split()), 'perf': list(perf[:3]) + list(perf[3]),
             'inputs': F.b64z(json.dumps(run.inputs, separators=(',', ':')).encode()), 'story': run.story}
    b.update({'frames': sim.frame_no, 'checks': packed(rows), 'ending': ending(sim), 'most_ships': sim.cov['max_ships'],
              'coverage': {k: sim.cov[k] for k in sorted(sim.cov) if k in KEEP}})
    return j, b, time.time() - t0


def fixture_path(mid, outdir=None):
    return os.path.join(outdir or FIXDIR, 'space_%s.json' % mid.replace('/', ''))


NAMES = tuple(SCRIPTS) + (BATTLE,)
def flights(mid):  # noqa: E302
    return [str(k) for k in range(len(BATTLE_SEEDS))] if mid == BATTLE else [q[0] for q in SCRIPTS[mid]]


# reached at least once over all flights, else --make-fixtures refuses
REQUIRED = tuple('''
completed completed_by_docking all_done_now_dock gameovers respawns player_deaths random_award_fountain ground_award_9 mission_timer_out comets
ground_award_0 ground_award_1 ground_award_2 ground_award_3 ground_award_4 ground_award_5 ground_award_6 ground_award_10 ground_award_11 ground_award_13
order_normal order_aggressive order_defensive order_regroup order_attack order_recalled order_sent order_moves_up order_no_target
joins_place_1 joins_place_2 joins_place_3 joins_place_4 joins_place_5 joins_place_6 joins_place_7 wingman_fires wingman_leaves wingman_dies
defends_player defends_leader friend_joins_after_attack distance_check_attacks mutiny friendly_fire formation_docked formation_far
friend_target_near docking_state_1 docking_state_2 docking_state_3 docking_no_ram in_the_bay_of_type_33
camera_docked camera_lost camera_tracking camera_cockpit camera_turn_limited
big_ship_deaths big_ship_limbo big_ship_missiles big_ship_shots big_ship_rams_player big_ship_rams_fighter big_ship_smokes big_ship_new_target
ship_launch_ahead ship_launch_behind ships_list_full satellite_deaths satellite_y_quirk
explode_type_32 explode_type_33 explode_type_34 explode_type_80 ship_section_static_hits ship_sections
crystals_static crystals_adder crystals_ship crystals_section ram_static player_laser_static_hits gun_laser_static_hits gun_lasers sam_launches
fighter_laser_static_hits missile_static_hits mega_static_hits mega_blasts beam_starts beam_frames_ground beam_stopped_by_death mines mine_decoys
ecm_kills atg_launched ata_launched player_targets_3 enemy_answers_mode_0 enemy_answers_mode_1 enemy_answers_mode_2 enemy_hit_by_enemy
stale_command stale_target_dead_read stale_target_reuse_read stale_big_ship_target flight_path_ends ai_run_away_low_down
'''.split())
KEEP = frozenset(REQUIRED) | {'max_ships', 'fighter_deaths', 'targets_destroyed', 'returned_friend', 'returned_enemy', 'random_award_weapon', 'chain_reactions'}


def make_fixtures(only=None, outdir=FIXDIR, log=print):
    from multiprocessing import Pool
    names = [m for m in NAMES if not only or m in only]
    jobs = [(m, q) for m in names for q in flights(m)]
    jobs.sort(key=lambda j: j[0] != BATTLE)
    with Pool(min(F.workers(), len(jobs))) as pool:
        res = {j: (b, t) for j, b, t in pool.imap_unordered(block, jobs)}
    lost = [k for k in REQUIRED if not any(b['coverage'].get(k) for b, _ in res.values())]
    if lost and len(names) == len(NAMES):
        raise RuntimeError('coverage lost: %s' % lost)
    total = 0
    for m in names:
        fx = {'format': dict(FORMAT, **({'battle': 'nobody flies; the original plays it by itself (Star3000.c game_demo). `seeds` = the random '
                                                   'generator after control_startmission (its own: 1023, 1023)'} if m == BATTLE else {})),
              'mission': m, 'map': (S.DemoBattle(m) if m == BATTLE else Mission(m)).mapname, 'groups': list(GROUPS),
              **({'level_by_slot': [S.laser_level(k) for k in range(64)]} if m == BATTLE else {}),
              'flights': {q: res[(m, q)][0] for q in flights(m)}}
        path = fixture_path(m, outdir)
        os.makedirs(outdir, exist_ok=True)
        with open(path, 'w', newline='\n') as fh:
            json.dump(fx, fh, indent=1)
            fh.write('\n')
        total += os.path.getsize(path)
        for q in flights(m):
            b, t = res[(m, q)]
            log('%-5s %-7s %5d frames, %2d ships at most, status %d, %d lives, score %d  (%.1f s)' % (
                m, q, b['frames'], b['most_ships'], b['ending']['status'], b['ending']['lives'], b['ending']['score'], t))
    log('total %d bytes' % total)


# ------------------------------------------------------------------------------------------------------------------
# self-tests


def _still(mid='M/12', perf=STRONG):
    """a mission after the zoom-in, everybody but the player and the wingmen far away and silent"""
    sim = Mission(mid)
    sim.player_perf = C.Perf(perf, 'normal')
    sim.boot()
    while sim.status == C.STATUS_ZOOMIN:
        sim.tick([['shields', 1000]])
    return sim


def _selftest(everything=False):
    import re
    done = [0]

    def check(cond, what):
        if not cond:
            raise AssertionError(what)
        done[0] += 1

    # --- the constants and the table of random awards, read back from the sources
    with open(os.path.join(ROOT, 'source', 'final_code', 'SF_Mission.h'), encoding='latin1') as fh:
        d = {k: int(v) for k, v in re.findall(r'#define\s+(GROUND_\w+)\s+(\d+)', fh.read())}
    check([d['GROUND_' + k] for k in ('DESTROY', 'BLOWUPPREVIOUS', 'NULL', 'RANDOMAWARD', 'FEDNETHIT', 'HIDDENDESTROY', 'ADDTODEFENCETIME',
                                      'SETSHIPSHIELD', 'TOGGLETIMER', 'OBJECTJAMSCANNER')] ==
          [GROUND_DESTROY, GROUND_BLOWUPPREVIOUS, GROUND_NULL, GROUND_RANDOMAWARD, GROUND_FEDNETHIT, GROUND_HIDDENDESTROY,
           GROUND_ADDTODEFENCETIME, GROUND_SETSHIPSHIELD, GROUND_TOGGLETIMER, GROUND_OBJECTJAMSCANNER] and
          [d['GROUND_SWEAPONBONUS%d' % k] for k in (1, 2, 3, 4)] == list(GROUND_WEAPONS), 'SF_Mission.h')
    with open(os.path.join(ROOT, 'source', 'final_code', 'SF_Status.c'), encoding='latin1') as fh:
        table = re.search(r'random_awards \[8\] \[3\] = \{(.*?)\} ?;', fh.read(), re.S).group(1)
    names = {'LASER': C.W_LASER, 'ATG': C.W_ATG, 'ATA': C.W_ATA, 'MEGA_BOMB': C.W_MEGA, 'BEAM_LASER': C.W_BEAM,
             'MULTI_MISSILE': C.W_MULTI, 'MINE': C.W_MINE, 'ECM': C.W_ECM}
    rows = re.findall(r'WEAPON_(\w+)\s*,[^,]*,\s*(\d+)', table)
    check([(names.get(a, a), int(n)) for a, n in rows] == list(RANDOM_AWARDS), 'random_awards %s' % rows)

    # --- the start: every ship of the file, the flags, who waits to dock
    want = {'T/8': (9, 0), 'E/2': (10, 0), 'E/12': (6, 0), 'M/2': (8, 0), 'M/5': (0, 1), 'M/6': (10, 0), 'M/11': (2, 0), 'M/12': (25, 0),
            'H/8': (18, 0), 'H/10': (21, 0), 'H/12': (21, 0)}
    for mid in MISSIONS:
        sim = Mission(mid)
        sim.boot()
        check((sim.flag_allshipdead, sim.flag_waitingtodock) == want[mid] and sim.status == C.STATUS_ZOOMIN and sim.status_count == 256,
              mid + ': who has to die')
        check(len(sim.sdbs) == struct.unpack_from('>i', S.mission_bytes(mid), 3440)[0], mid + ': every ship of the file')
        docked = sim.dock_status != DOCKING_OUT
        check(docked == (S.mission_bytes(mid)[12] != 0) and (not docked or sim.by_addr[sim.docked].d.type == MOTHER_SHIP), mid + ': the bay')
        for k in range(1, 34):
            check(sim.status == C.STATUS_ZOOMIN and sim.camera.current == 0, mid + ': 32 frames of zoom')
            sim.tick()
        check(sim.status == C.STATUS_CONTINUE and sim.camera.current == 1 and sim.display_lives == 32, mid + ': then it goes on')
    sim = Mission('H/12')
    sim.boot()
    check([sd.i for sd in sim.sdbs if sim.by_addr[sd.ship].d.type == MOTHER_SHIP] == [1, 2, 3, 4] and
          sim.docked == next(sd.ship for sd in sim.sdbs if sd.i == 4),
          'H/12 starts in the last of its four motherships')

    # --- the two cruisers of M/6 "in formation": the machine code steers them to 0, 0, 0
    sim = Mission('M/6')
    sim.boot()
    pair = [sd for sd in sim.sdbs if sd.mode == MODE_FORMATION and sim.by_addr[sd.ship].d.type >> 4 == BIG_SHIP]
    far0 = [max(abs(getattr(sim.by_addr[sd.ship].d, k)) for k in ('x_pos', 'y_pos', 'z_pos')) for sd in pair]
    check(len(pair) == 2 and all((sim.by_addr[sd.ship].d.goto_x, sim.by_addr[sd.ship].d.goto_y, sim.by_addr[sd.ship].d.goto_z) == (0, 0, 0)
                                 for sd in pair), 'nothing gives them a place to go')
    for _ in range(300):
        sim.tick([['shields', 1000]] + [['hit', sim.ships.active().index(sim.by_addr[sd.ship]), 1000] for sd in pair])
    far1 = [max(abs(getattr(sim.by_addr[sd.ship].d, k)) for k in ('x_pos', 'y_pos', 'z_pos')) for sd in pair]
    check(all(b < a for a, b in zip(far0, far1)), 'so they fly to the corner of the map, not beside their leader')

    # --- the ground list (kinds that no mission in space uses, but planets do)
    sim = _still('M/2')
    P = sim.player_perf
    was = list(P.weapons)
    for kind, w in GROUND_WEAPONS.items():
        sim.status_awardmissionbonus(kind, 3, 0, 0, 0)
        check(P.weapons[w] == was[w] + 3, 'ground award %d' % kind)
    sim.defence_timer = 5
    sim.status_awardmissionbonus(GROUND_ADDTODEFENCETIME, 4, 0, 0, 0)
    a = sim.defence_timer
    sim.status_awardmissionbonus(GROUND_ADDTODEFENCETIME, 255, 0, 0, 0)
    check((a, sim.defence_timer) == (45, 0), 'the defence timer')
    sim.mission_timer = 0
    sim.status_awardmissionbonus(GROUND_SETSHIPSHIELD, 80, 0, 0, 0)
    check(sim.mission_timer == 80 and all(n.d.shields == 256 for n in sim.ships.active() if n.d.type == 80), 'shields, and on into the timer')
    sim.status_awardmissionbonus(GROUND_TOGGLETIMER, 9, 0, 0, 0)
    check(sim.mission_timer == 0, 'a running timer is stopped')
    sim.mission_timer = 1
    sim.clock2 = 31
    sim.tick()
    check(sim.mission_timer == 0 and sim.status == C.STATUS_GAMEOVERWAIT, 'out of time')
    sim = _still('M/2')
    rock = [i for i in range(16384) if 9 <= sim.poly[i] < 25 and i & 127 and i >> 7][:2]
    sim.ground = [[(rock[0] & 127) << 1, rock[0] >> 7 << 1, GROUND_DESTROY, 0], [(rock[1] & 127) << 1, rock[1] >> 7 << 1, GROUND_BLOWUPPREVIOUS, 3]]
    sim.flag_allgrounddead = 1
    sim.static_explode(rock[1], 255)
    left = []
    while sim.flag_allgrounddead and len(left) < 30:
        sim.tick()
        left.append(sim.chain_timer)
    check(left[:3] == [5, 4, 3] and sim.flag_allgrounddead == 0 and sim.ground[0][2] == GROUND_NULL and len(left) == 6, 'a chain: %s' % left)
    sim.hits_allowed = 1
    sim.status_awardmissionbonus(GROUND_FEDNETHIT, 0, 0, 0, 0)
    a = sim.status
    sim.status_awardmissionbonus(GROUND_FEDNETHIT, 0, 0, 0, 0)
    check((a, sim.hits_allowed, sim.status, sim.status_count) == (C.STATUS_CONTINUE, 0, C.STATUS_GAMEOVERWAIT, 32), 'the second forbidden hit')
    sim = _still('M/2')
    was = list(sim.player_perf.weapons)
    sim.status_awardmissionbonus(GROUND_RANDOMAWARD, 0, 0, 4, 0)        # grid 2: even
    check(sim.adder == [2 << 25, 0, (sim.h[4] << 21) + (1 << 24), 1024] and sim.poly[2] == 61, 'a random award: the fountain')
    sim.status_awardmissionbonus(GROUND_RANDOMAWARD, 0, 0, 100, 106)    # grid 103: 7
    was[C.W_ECM] += 5
    check(sim.player_perf.weapons == was, 'a random award: a weapon, for the pilot\'s own block, not for the one the mission lends him')

    # --- the orders
    sim = _still()
    own = [sim.by_addr[sd.ship] for sd in sim.sdbs if sd.side == SDB_SIDE_FRIEND]
    check(len(own) == 7 and [n.d.special_data.formation for n in own] == [1, 2, 3, 4, 5, 6, 7], 'M/12: seven wingmen, all in formation')
    draws = sim.rng.draws
    sim.menu_changeformmode(FORMATION_AGGRESSIVE)
    check(sim.formation_mode == FORMATION_AGGRESSIVE and all(n.d.special_data.mode == MODE_ATTACK for n in own) and not any(sim.formation), 'AGGRESSIVE: all go')
    sim.menu_changeformmode(FORMATION_NORMAL)
    check(sim.formation_mode == FORMATION_NORMAL and not any(sim.formation), 'NORMAL calls nobody back')
    order = [n.d.special_data.i for n in sim.ships.active() if n in own]
    sim.menu_changeformmode(FORMATION_DEFENSIVE)
    check([n.d.special_data.formation for n in sorted(own, key=lambda n: order.index(n.d.special_data.i))] == [1, 2, 3, 4, 5, 6, 7], 'DEFENSIVE: all back, in list order')
    a = next(n for n in own if n.d.special_data.formation == 3)
    sim.war_settoattack(a, next(sd.ship for sd in sim.sdbs if sd.side != SDB_SIDE_FRIEND))
    a.d.special_data.formation = sim.formation[3] = 0
    late = [next(n for n in own if n.d.special_data.formation == k) for k in (4, 5, 6, 7)]
    sim.menu_formationgroup()
    check([n.d.special_data.formation for n in late] == [3, 4, 5, 6] and a.d.special_data.formation == 7, 'REGROUP: the gap is closed, who was away goes last')
    sim.menu_formationattack()
    check(sim.rng.draws == draws and all(n.d.special_data.mode == MODE_ATTACK for n in own), 'orders draw nothing')
    eighth = sim.add_ship(0, 0, 0, 0, 16, S.Sdb(99, S.mission_ship_bytes('M/12', True)[own[0].d.special_data.i][1]), sim.performances[1])
    eighth.d.special_data.mode, eighth.d.special_data.alive, eighth.d.special_data.ship = MODE_ATTACK, 1, addr(eighth)
    sim.menu_formationgroup()
    check(sim.cov['order_no_place'] == 1 and sum(1 for n in own + [eighth] if n.d.special_data.mode == MODE_ATTACK) == 1, 'an eighth finds no place')
    for sd in sim.sdbs:
        sd.side = SDB_SIDE_FRIEND                                       # peace
    where = list(sim.formation)
    sim.menu_formationattack()
    check(sim.formation == where and sim.cov['order_no_target'] == 7, 'ATTACK with nobody left: they stay')

    # --- docked in a ship that has turned on the pilot: she is a friend again
    sim = Mission('M/11')
    sim.boot()
    sd = sim.by_addr[sim.docked].d.special_data
    sd.side = SDB_SIDE_ENEMY
    for _ in range(40):
        sim.tick()
    check(sd.side == SDB_SIDE_FRIEND and sim.cov['mothership_forgives'] == 1, 'docked: she is a friend')

    # --- the fixtures: layout, coverage, and flights again
    jobs, kept = [], {}
    for m in NAMES:
        with open(fixture_path(m)) as fh:
            fx = json.load(fh)
        check(fx['mission'] == m and fx['groups'] == list(GROUPS) and list(fx['flights']) == flights(m), m + ': its fixture')
        kept.update({(m, q): b for q, b in fx['flights'].items()})
        jobs += [(m, q) for q in fx['flights']] if everything else [(m, min(fx['flights'], key=lambda q: fx['flights'][q]['frames']))]
    lost = [k for k in REQUIRED if not any(b['coverage'].get(k) for b in kept.values())]
    check(not lost, 'fixture coverage: %s' % lost)
    check(all(kept[(m, 'win')]['ending']['status'] == C.STATUS_MISSIONCOMPLETED and kept[(m, 'fail')]['ending']['status'] == C.STATUS_GAMEOVER
              for m in MISSIONS), 'every mission in space is won once and lost once')
    if not everything:
        jobs = [j for j in jobs if j[0] != BATTLE]
    from multiprocessing import Pool
    with Pool(min(F.workers(), len(jobs))) as pool:
        for j, b, _ in pool.imap_unordered(block, jobs):
            check(json.loads(json.dumps(b)) == kept[j], '%s %s = the fixture' % j)
    print('space_sim self-tests passed (%d checks, %d of %d flights and battles again, %d frames)' % (
        done[0], len(jobs), len(kept), sum(kept[j]['frames'] for j in jobs)))


def main(argv):
    if '--make-fixtures' in argv:
        return make_fixtures([a for a in argv if not a.startswith('--')] or None)
    if '--trace' in argv:
        i = argv.index('--trace')
        mid, name = argv[i + 1].split(':')
        span = (int(argv[i + 2]), int(argv[i + 3]))
        return battle(BATTLE_SEEDS[int(name)], span) and None if mid == BATTLE else fly(mid, name, span) and None
    if '--list' in argv:
        from multiprocessing import Pool
        only = [a for a in argv if not a.startswith('--')]
        with Pool(F.workers()) as pool:
            for j, b, t in pool.imap(block, [(m, q) for m in NAMES if not only or m in only for q in flights(m)]):
                print('%-5s %-7s %5d frames, %2d ships at most, %s  (%.1f s)' % (*j, b['frames'], b['most_ships'], b['ending'], t))
        return None
    return _selftest('--all' in argv)


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    D.dent_sim.need_original()
    main(sys.argv[1:])
