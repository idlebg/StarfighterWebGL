"""Reference port of Star Fighter (3DO, 1995) flight - the oracle for the player's ship_control.

Written straight from the C / ARM sources in source/final_code/ (and the original data files), without looking at the JS
port. It puts the flight model into the whole 25 Hz frame of tools/combat_sim.py: that oracle runs the player as a fixed
turret, this one flies it. Ground fire, exploding buildings, crystals and the respawn are combat_sim's and destr_sim's.

Ported here (file:line = source/final_code/):
  Update_Frame.c   284-383 the control pad ramp (class Pad), 386-434 the pro stick, 510-523 the ship's controls
  Ship_Control.c   183-669 ship_control: turn rates, friction, gravity, the nose through rotate_node + target_finder,
                   auto turn, roller, air friction or hill rebound, velocities, ram, ceiling, thrust, the fire block
                   671-791 check_shippy_collision: the hill bounce
  Smoke_Control.c  378-418 fighter_thrusters (its draws: only while can_see is set)
  Ship_Command.c   130-294 small_ship_damaged, small_fighter_damage_wobble: combat_sim.small_ship_damaged / damage_wobble
  Maths_Stuff.s    102-150, 341-378 rotate_node_from_c with the out-of-table read below
ship_control takes any ship: tools/fighter_sim.py reuses it for the enemy fighters.

OUT-OF-TABLE READ (flagged, never hidden). small_fighter_damage_wobble moves y_rot by up to 8 * 512 without a mask
(Ship_Command.c:270). A nose less than 1.4 degrees above level then gives y_rot = -4096..-1, and rotate_node_from_c reads
cosine_table[-4..-1] (Maths_Stuff.s:110-113; the sine index stays inside the table, as does 1024..1027 on the other side).
What the 3DO finds there is known: Global_2.h defines the globals in one file, and the original's object file
(SF3000/OBJECTS/Star3000.c.o) places cosine_table straight after the explosions list. The four words are the end of its
last item: next_address, status, grid_ref, counter. armlink_initialise (SF_ARMLink.s:167-170) sets that item to next = 0,
status = 2 (end of the list, never handed out), the rest is zero-initialised memory: 0, 2, 0, 0. So for that frame the
cosine is about 0 instead of 4096 and the nose drops towards straight down. OOT_COSINE holds the values; every such read
counts in the coverage and marks its frame in the fixture (bit 8 of the key row's flags).

CHECKED AGAINST THE ORIGINAL'S MACHINE CODE. tools/arm_referee.py links the compiled object files that came with the
sources and runs them in a small ARM interpreter: all 300 fixture flights, 600,000 frames, give the same state words, random
numbers, maps, lasers, ships, score and lives in every frame.

NOT REACHABLE by the player, kept in the port: the ground branch of the ram (Ship_Control.c:428-431, dent_ground with the
impact speed). check_shippy_collision has already lifted the ship above the ground, so check_collision never returns < 0.

FIXTURES tests/fixtures/flight_<MAP>_1.json: 100 flights of 2,000 frames per map. A seeded pilot (it reads the oracle's
state) makes the inputs, which are stored; see FORMAT. tests/flight_oracle_test.js replays them.

    python tools/flight_sim.py                             # self-tests
    python tools/flight_sim.py --make-fixtures [MAP ...]   # writes tests/fixtures/flight_<MAP>_1.json (parallel)
    python tools/flight_sim.py --trace MAP:N FROM TO       # full state per frame of flight N; the same text as
                                                           # FLIGHT_TRACE=MAP:N:FROM:TO node tests/flight_oracle_test.js
    python tools/flight_sim.py --list [MAP]                # the flights: seed, family, bounces, rams, coverage

made with ❤ by idlebg.com
"""
import base64, json, os, struct, sys, zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import combat_sim as C  # noqa: E402
import destr_sim as D  # noqa: E402
from combat_sim import (Combat, Perf, addr, find_rotation, target_finder, gfx_recs, PLAYER_ADDR, WEAPON_NOTHING,  # noqa: E402
                        W_LASER, W_ATG, W_ATA, W_MEGA, W_BEAM, W_MULTI, W_MINE, W_ECM, DAMAGE_NOTHING,
                        DAMAGE_HILL_BOUNCE_BIT, WAR_SR_LOCAL, SDB_SIDE_FRIEND, MEGA_BOMB, WING_POD)
from dent_sim import XorShift32, fnv1a  # noqa: E402
from destr_sim import (s32, asr, u32le, M32, ROT_LIMIT, COS, SIN, PLAYERS_SHIP, WEAPON, SPACE_GFX, STYLE_LOADS_OF_BITS,  # noqa: E402
                       MISSILE_SMOKE, cos_table)

ROOT, FIXDIR, FINAL = D.ROOT, D.FIXDIR, D.FINAL

HALF, FULL = 512 * 1024, 1024 * 1024
SMALL_THRUSTER_SMOKE = 0        # Smoke_Control.h
DAMAGE_BOUNCE = {1: (1, 30), 2: (2, 50), 3: (3, 70)}    # Ship_Control.c:734-754; default (4, 90)
OOT_COSINE = {-4: 0, -3: 2, -2: 0, -1: 0}               # see OUT-OF-TABLE READ


def wrap_delta(v):
    """Ship_Control.c:319-320 (and 354-355, 760-761, ...): an angle difference brought into -180..180 degrees"""
    if v > HALF:
        v -= FULL
    if v < -HALF:
        v += FULL
    return v


def mission_start(mid):
    """mission_data.x_startpos, y_startpos, z_startpos, x_startrotation (SF_Mission.h) of mission 'T/1'"""
    with open(os.path.join(C.RES, 'Missions', mid.split('/')[0], 'MISS_' + mid.split('/')[1]), 'rb') as fh:
        return tuple(fh.read(4))


# ------------------------------------------------------------------------------------------------------------------
# the control pad

K_RIGHT, K_LEFT, K_UP, K_DOWN, K_THRUST = 1, 2, 4, 8, 16


class Pad:
    """players_x/y/z_control, players_thrust_control and the two ways to move them (Update_Frame.c)"""
    __slots__ = ('x', 'y', 'z', 'thrust', 'flip', 'cov')

    def __init__(self):
        self.x = self.y = self.z = self.thrust = 0      # Global_2.h:37-40; Setup_Tables.c:63-65 resets x, y, thrust
        self.flip = 0                                   # configuration.flight_controls[FLIGHT_FLIP]
        self.cov = {}

    def _c(self, k):
        self.cov[k] = self.cov.get(k, 0) + 1

    def ramp(self, keys):
        """Update_Frame.c:297-383, control_method 0"""
        if keys & K_THRUST:                             # 297-302
            self.thrust += 256
            if self.thrust > 1024:
                self.thrust = 1024
                self._c('pad_thrust_max')
        else:                                           # 303-309
            self.thrust -= asr(self.thrust, 2)
            self.thrust -= 128
            if self.thrust < 0:
                self.thrust = 0
        if keys & K_RIGHT:                              # 311-325
            if self.x > 0:
                self.x -= 64
                self.x -= asr(self.x, 1)
                self._c('pad_right_against')
            else:
                self.x -= 64
                self.x += asr(self.x, 2)
                self._c('pad_right')
        if keys & K_LEFT:                               # 327-339
            if self.x < 0:
                self.x += 64
                self.x -= asr(self.x, 1)
                self._c('pad_left_against')
            else:
                self.x += 64
                self.x += asr(self.x, 2)
                self._c('pad_left')
        if keys & K_UP:                                 # 341-353
            if self.y > 0:
                self.y -= 64
                self.y -= asr(self.y, 1)
                self._c('pad_up_against')
            else:
                self.y -= 64
                self.y += asr(self.y, 2)
                self._c('pad_up')
        if keys & K_DOWN:                               # 356-368
            if self.y < 0:
                self.y += 64
                self.y -= asr(self.y, 1)
                self._c('pad_down_against')
            else:
                self.y += 64
                self.y += asr(self.y, 2)
                self._c('pad_down')
        self.x -= asr(self.x, 3)                        # 370-374 auto centre
        self.y -= asr(self.y, 3)
        self.z -= asr(self.z, 3)
        for k in ('x', 'y', 'z'):                       # 376-383
            v = getattr(self, k)
            if v > 1024 or v < -1024:
                setattr(self, k, 1024 if v > 0 else -1024)
                self._c('pad_limit_' + k)

    def pro_stick(self, sx, sy, sz):
        """Update_Frame.c:386-424, control_method 1: x 0 left / 160 centre / 320 right, y 0 dive / 120 / 240 climb,
        z 97 no thrust / 0 full"""
        t = 11 * (97 - sz) - self.thrust
        self.thrust += max(-128, min(256, t))
        self.thrust = max(0, min(1024, self.thrust))
        self.x += max(-128, min(128, 7 * (160 - sx) - self.x))
        self.y += max(-128, min(128, 9 * (sy - 120) - self.y))
        self.x = max(-1024, min(1024, self.x))
        self.y = max(-1024, min(1024, self.y))


# ------------------------------------------------------------------------------------------------------------------
# the simulation


class Flight(Combat):
    """combat_sim's frame with the player flying: pad -> controls -> ship_control"""

    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.pad = Pad()
        self.keys = 0                   # digital pad, or
        self.stick = None               # fixed control values (x, y, z, thrust): no ramp that frame
        self.fire = None                # weapon id while the fire key is held (status.weapon)
        self.player_can_see = 0
        self.flags = 0                  # this frame: 2 bounce, 4 ram, 8 out-of-table read
        self._thr = {}

    # ---------------------------------------------------------------- SF_War.c
    def spawn(self):
        """SF_War.c:135-141: the player starts where the mission file says (SF_Mission.h: the first four bytes are x, y, z
        in height cells and the start direction << 17), standing still. combat_sim's turret has an invented place instead.
        A mission that starts docked is flown from the same place without the mothership (free flight)."""
        x, y, z, rot = mission_start(self.mission['id'])
        p = self.player
        p.x_pos, p.y_pos, p.z_pos = s32(x << 24), s32(y << 24), s32(z << 24)
        p.x_rot = p.x_dir = p.aim_x_rot = (rot << 17) & ROT_LIMIT      # aim_x_rot: add_ship's, never read for the player

    # ---------------------------------------------------------------- Update_Frame.c
    def read_controls(self):
        """Update_Frame.c:284-523, the player's half: ramp (alive only), fire request, copies onto the ship"""
        p, pad = self.player, self.pad
        if p.shields > 0:
            if self.stick is not None:
                pad.x, pad.y, pad.z, pad.thrust = self.stick
            else:
                pad.ramp(self.keys)
            if self.fire is not None:                   # 436-441
                p.fire_request = self.fire
                p.last_fire_request = self.fire
        else:                                           # 490-506 (players_z_control is not reset)
            p.fire_request = WEAPON_NOTHING
            pad.x = pad.y = 0
            pad.thrust = 0

    def update_frame(self):
        self.read_controls()
        pad = self.pad
        c = self.ctrl                                   # the parent's frame copies ctrl onto the ship (510-523)
        c.x, c.z, c.thrust = pad.x, pad.z, pad.thrust
        c.y = pad.y if pad.flip == 0 else -pad.y
        c.fire = None
        self.pzc = pad.z                                # dead: the parent keeps the last z control
        self.player.can_see = self.player_can_see       # Draw_Land.c:215-284 sets it in the draw pass
        super().update_frame()

    # ---------------------------------------------------------------- Maths_Stuff.s
    def _cos_y(self, r):
        """cosine_table[r] as rotate_coords_y reads it, with the words in front of the table"""
        if r < 0:
            v = OOT_COSINE.get(r)
            if v is None:
                raise IndexError('cosine_table[%d]: further out than the wobble can reach' % r)
            self.count('oot_cosine_read')
            self.count('oot_cosine_%d' % r)
            self.flags |= 8
            return v
        return COS(r)

    def rotate_node(self, x, y, z, x_rot, y_rot, z_rot):
        """Maths_Stuff.s:341-378 rotate_node_from_c, y_rot possibly outside 0..ROT_LIMIT"""
        r = asr(y_rot, 10)
        if 0 <= r < 1024:
            return D.rotate_node_from_c(x, y, z, x_rot, y_rot, z_rot)
        x, y, z = asr(x, 12), asr(y, 12), asr(z, 12)
        x, z = D._rot_pair(x, z, s32(1024 - asr(z_rot, 10)))
        c, s = self._cos_y(r), SIN(r)
        y, z = s32(asr(s32(y * c), 12) - asr(s32(z * s), 12)), s32(asr(s32(y * s), 12) + asr(s32(z * c), 12))
        x, y = D._rot_pair(x, y, asr(x_rot, 10))
        return s32(x << 12), s32(-s32(y << 12)), s32(z << 12)

    # ---------------------------------------------------------------- Ship_Control.c
    def set_velocity(self, s):
        """Ship_Control.c:390-402 and 777-789"""
        xi, yi = asr(s.x_dir, 10), asr(s.y_dir, 10)
        s.x_vel = s32(-(asr(SIN(xi) * COS(yi), 12) * s.speed))
        s.y_vel = s32(-(asr(COS(xi) * COS(yi), 12) * s.speed))
        s.z_vel = s32(SIN(yi) * s.speed)

    def small_ship_command_update(self, n):
        raise NotImplementedError('small_ship_command_update: tools/fighter_sim.py')

    def add_mine(self, n):
        raise NotImplementedError('add_mine: tools/fighter_sim.py')

    def docking_blocks(self, n):
        """Ship_Control.c:217-224; no mothership here: docked.status is always DOCKING_OUT"""
        return False

    def player_ship_control(self):
        self.ship_control(self.pnode)

    def ship_control(self, n):
        s = n.d
        player = (s.type >> 4) == PLAYERS_SHIP
        if s.what_hit_me != 0:                                              # 214
            self.small_ship_collision(n)
        if player and self.docking_blocks(n):                               # 217-224
            s.fire_request = s.last_fire_request = WEAPON_NOTHING
            return
        if s.damage != DAMAGE_NOTHING:                                      # 230
            self.small_ship_damaged(n)
        if not player:                                                      # 234
            self.small_ship_command_update(n)

        # turn rates: slower the faster it flies                              237-243
        t = 1024 - asr(s.speed, 2)
        if t < 320:
            t = 320
            self.count('turn_rate_floor')
        control = s.performance.control
        xc, yc, zc = (asr(s32(s32(c + asr(s32(c * control), 3)) * t), 11) for c in (s.x_control, s.y_control, s.z_control))

        # friction from steering, gravity, the minimum speed                  248-291
        t = abs(s.x_control) + abs(s.y_control) + abs(s.z_control)
        s.speed = s32(s.speed - (asr(s.speed, 7) + asr(s32(s.speed * t), 16)))
        space = self.which_set == SPACE_GFX
        if not space:
            s.speed = s32(s.speed - asr(SIN(asr(s.y_dir, 10)), 8))
        if s.speed < 256:
            self.count('min_speed_negative' if s.speed < 0 else 'min_speed')
            s.speed -= asr(s.speed, 3)
            s.speed += 64
            if s.speed > 256:
                s.speed = 256

        # the nose: a node ahead of the ship, moved by the controls            296-311
        x, y, z = self.rotate_node(s32(zc << 10), 1 << 22, s32(yc << 10), s.x_rot, s.y_rot, s.z_rot)
        tx, ty, _ = target_finder(0, 0, 0, x, y, z)
        d = asr(wrap_delta(s.x_rot - tx), 2)                                # 318-323
        s.z_rot = s32(s.z_rot + asr(s32(SIN(asr(s.y_rot, 10)) * d), 10)) & ROT_LIMIT      # 326 (the old y_rot)
        s.x_rot, s.y_rot = tx, ty                                           # 328-329
        s.x_rot = s32(s.x_rot - asr(SIN(asr(s.z_rot, 10)) * COS(asr(s.y_rot, 10)), 12)) & ROT_LIMIT   # 333-339
        s.z_rot = s32(s.z_roller + s.z_rot + (xc << 6)) & ROT_LIMIT         # 343
        s.z_roller -= asr(s.z_roller, 2)                                    # 347

        if (s.damage & DAMAGE_HILL_BOUNCE_BIT) != DAMAGE_HILL_BOUNCE_BIT:   # 350-364
            s.x_dir = s32(s.x_dir - asr(wrap_delta(s.x_dir - s.x_rot), 1)) & ROT_LIMIT
            s.y_dir = s32(s.y_dir - asr(wrap_delta(s.y_dir - s.y_rot), 1)) & ROT_LIMIT
        else:                                                               # 365-386
            self.count('rebound_frames')
            d = wrap_delta(s.x_dir - s.x_rot)
            s.x_dir = s32(s.x_dir - asr(d, 6)) & ROT_LIMIT
            s.x_rot = s32(s.x_rot + asr(d, 4)) & ROT_LIMIT
            d = wrap_delta(s.y_dir - s.y_rot)
            s.y_dir = s32(s.y_dir - asr(d, 6)) & ROT_LIMIT
            s.y_rot = s32(s.y_rot + asr(d, 4)) & ROT_LIMIT

        self.set_velocity(s)                                                # 390-402
        s.x_pos = s32(s.x_pos + s.x_vel)                                    # 405-407
        s.y_pos = s32(s.y_pos + s.y_vel)
        s.z_pos = s32(s.z_pos + s.z_vel)

        if not space:
            self.check_shippy_collision(n)                                  # 409
        self.ram(n)                                                         # 413-456

        if s.z_pos > (100 << 24) and not space:                             # 461-466
            self.count('ceiling_push')
            if s.z_pos > (124 << 24):
                s.z_pos = 124 << 24
                self.count('ceiling_clamp')
            s.y_rot = s32(s.y_rot - 8192) & ROT_LIMIT

        if s.thrust_control > 0:                                            # 470-483
            s.speed = s32(s.speed + asr(s32((20 + (s.performance.engine << 2)) * s.thrust_control), 10))
            if s.can_see:
                self.fighter_thrusters(n)
        elif s.misc_counter > 0:
            s.misc_counter -= 1
        if s.counter > 0:                                                   # 489
            s.counter -= 1
        self.fire_block(n)                                                  # 491-666

    def ram(self, n):
        """Ship_Control.c:412-456"""
        s = n.d
        hit = self.check_collision(s.x_pos & M32, s.y_pos & M32, s.z_pos)
        if hit == 0 or hit == s.who_owns_me:
            return
        player = (s.type >> 4) == PLAYERS_SHIP
        t = abs(asr(s.speed, 3))
        if player:
            self.flags |= 4
        self.count('ram_static' if hit > 0 else 'ram_ground')
        if hit > 0:
            self.static_explode(hit, t)
        else:
            self.terrain.dent_ground(s.x_pos & M32, s.y_pos & M32, t)
        s.shields = s32(s.shields - t)
        if player and t > 16 and (self.rand() & 3) == 0:                    # 436-442
            self.count('ram_downgrade')
            self.bonus_downgrade_ship(asr(t - 16, 4))
        s.speed = s32(-s.speed)                                             # 445-453
        s.x_vel, s.y_vel, s.z_vel = s32(-s.x_vel), s32(-s.y_vel), s32(-s.z_vel)
        s.x_pos = s32(s.x_pos + s32(s.x_vel << 1))
        s.y_pos = s32(s.y_pos + s32(s.y_vel << 1))
        s.z_pos = s32(s.z_pos + s32(s.z_vel << 1))

    def check_shippy_collision(self, n):
        """Ship_Control.c:671-791, the hill bounce"""
        s = n.d
        ground = s32(self.find_ground_height(s.x_pos & M32, s.y_pos & M32))
        if ground < s.z_pos:                                                # 684: equal is a hit
            return
        player = (s.type >> 4) == PLAYERS_SHIP
        if player:
            self.flags |= 2
        self.count('bounce')
        s.z_pos = s32(ground + (1 << 18))                                   # 691
        i = asr(s.x_rot, 10)                                                # 694-695
        ahead = s32(self.find_ground_height(s32(s.x_pos - (SIN(i) << 11)) & M32, s32(s.y_pos - (COS(i) << 11)) & M32))
        h = asr(s32(ahead - ground), 10)                                    # 700
        self.count('bounce_uphill' if h > 0 else 'bounce_downhill' if h < 0 else 'bounce_flat')
        new_rot = s32((find_rotation(-h, 1 << 13) << 1) - s.y_dir) & ROT_LIMIT    # 703
        rel = s32(new_rot - s.y_dir) & ROT_LIMIT                            # 706
        s.y_dir = new_rot
        damage = abs(asr(s32(-(COS(asr(rel, 10)) - 4096) * s.speed), 14))   # 712-713
        s.shields = s32(s.shields - damage)
        if player and damage > 16 and (self.rand() & 3) == 0:               # 719-725
            self.count('bounce_downgrade')
            self.bonus_downgrade_ship(asr(damage - 16, 4))
        self.terrain.dent_ground(s.x_pos & M32, s.y_pos & M32, 1 + asr(damage, 6))       # 728
        state, counter = DAMAGE_BOUNCE.get(1 + asr(damage, 7), (4, 90))     # 730-754
        self.count('bounce_damage_%d' % state)
        s.damage, s.damage_counter = DAMAGE_HILL_BOUNCE_BIT + state, counter
        s.x_rot = s32(s.x_rot + asr(wrap_delta(s.x_dir - s.x_rot), 2)) & ROT_LIMIT       # 759-771
        s.y_rot = s32(s.y_rot + asr(wrap_delta(s.y_dir - s.y_rot), 2)) & ROT_LIMIT
        s.speed = s32(s.speed - asr(s.speed, 3))                            # 774
        self.set_velocity(s)                                                # 777-789

    # ---------------------------------------------------------------- Smoke_Control.c
    def thruster_nodes(self, type_):
        """thruster_details_header.counter of a ship type (Graphic_Struct.h; graphics_details word 13)"""
        if type_ not in self._thr:
            rec = self.gr.ships[type_]
            self._thr[type_] = struct.unpack_from('>i', self.gr.data, self.gr.shbase + rec.raw[13])[0] if rec.raw[13] else None
        return self._thr[type_]

    def fighter_thrusters(self, n):
        """Smoke_Control.c:378-418"""
        s = n.d
        last = self.thruster_nodes(s.type)
        if last is None:
            raise RuntimeError('fighter_thrusters: ship type %d has no thruster data' % s.type)
        for _ in range(last + 1):                                           # 392: loop <= counter
            if s.thrust_control > (self.rand() & 1023):                     # 395
                self.rotate_node(0, 0, 0, s.x_rot, s.y_rot, s.z_rot)
                self.add_smoke(SMALL_THRUSTER_SMOKE)
                self.count('thruster_smoke')
        if s.misc_counter < 31:                                             # 416
            s.misc_counter += 1

    # ---------------------------------------------------------------- Ship_Control.c 491-666
    def fire_block(self, n):
        s = n.d
        player = (s.type >> 4) == PLAYERS_SHIP
        if s.fire_request != WEAPON_NOTHING and s.counter == 0:             # 491
            perf = s.performance
            if s.fire_request != W_LASER and player:                        # 494-536
                fr = s.fire_request
                if perf.weapons[fr] <= 0:
                    s.fire_request = WEAPON_NOTHING
                    self.count('fire_refused_no_ammo')
                elif fr in (W_ATA, W_ATG) and s.target == 0:
                    s.fire_request = WEAPON_NOTHING
                    self.count('fire_refused_no_lock')
                elif fr in (W_MINE, W_MULTI):
                    if self.ship_setmultipletargets(n, WAR_SR_LOCAL, SDB_SIDE_FRIEND) != 0:
                        perf.weapons[fr] -= 1
                    else:
                        s.fire_request = WEAPON_NOTHING
                        self.count('fire_refused_no_targets')
                else:
                    perf.weapons[fr] -= 1
            fr = s.fire_request                                             # 538
            if fr == W_LASER:
                self.small_fighter_lasers(n)
            elif fr in (W_ATG, W_ATA):                                      # 545-583
                self.count('fired_%s' % ('atg' if fr == W_ATG else 'ata'))
                if s32(s.target) < 16384:
                    self.add_air_to_ground(n)
                else:
                    self.add_air_to_air(n, s.target, s.target_gen)
            elif fr == W_MINE:                                              # 585-587
                self.add_mine(n)
            elif fr == W_MEGA:                                              # 589-591
                self.count('fired_mega')
                self.add_mega_bomb(n)
            elif fr == W_BEAM:                                              # 594-598
                if self.beam_on == 0:
                    self.start_beam_lasers()
                s.counter = 0
                self.update_beam_lasers()
            elif fr == W_MULTI:                                             # 600-626
                self.count('fired_multi')
                self.add_air_to_air(n, s.target, s.target_gen)
                for t in (s.target2, s.target3):
                    if t != 0:
                        self.add_air_to_air(n, t, self.gen[t])
                    else:
                        self.add_air_to_air(n, s.target, s.target_gen)
            elif fr == W_ECM:                                               # 628-658
                self.count('fired_ecm')
                k = self.ships.start
                while k.status == 1:
                    o = k.d
                    if (o.type >> 4) == WEAPON and o.type != MEGA_BOMB and o.type != WING_POD:
                        o.shields = 0
                        self.count('ecm_kills')
                    k = k.next
                for _ in range(64):
                    self.rand()
                    self.rand()
                    self.rand()
                    self.add_smoke(MISSILE_SMOKE)
                s.counter = 8
        if player and s.fire_request != W_BEAM and self.beam_on == 1:       # 664-666
            self.stop_beam_lasers()

    # ---------------------------------------------------------------- the test frame
    def apply_flight(self, ops):
        """the fixture's inputs (INPUT_DOC), before the frame"""
        p = self.player
        for op in ops:
            k = op[0]
            if k == 'pose':
                (p.x_pos, p.y_pos, p.z_pos, p.x_rot, p.y_rot, p.z_rot, p.x_dir, p.y_dir, p.speed) = [s32(v) for v in op[1:10]]
            elif k == 'keys':
                self.keys, self.stick = op[1], None
            elif k == 'stick':
                self.stick = tuple(op[1:5])
            elif k == 'fire':
                self.fire = op[1]
            elif k == 'shields':
                p.shields = op[1]
            else:
                raise KeyError(k)

    def tick(self, ops=()):
        self.flags = 0
        self.apply_flight(ops)
        d0 = self.rng.draws
        score = self.score
        self.update_frame()
        self.status_updatestatus(score)
        self.frame_no += 1
        return self.rng.draws - d0

    def alive(self):
        return self.player.shields > 0 and not self.suspended()


# ------------------------------------------------------------------------------------------------------------------
# state vector, hash, fixture format

WORDS = ('x_pos', 'y_pos', 'z_pos', 'x_rot', 'y_rot', 'z_rot', 'x_dir', 'y_dir', 'x_vel', 'y_vel', 'z_vel', 'speed',
         'x_control', 'y_control', 'z_control', 'thrust_control', 'z_roller', 'damage', 'damage_counter', 'shields',
         'counter', 'fire_request', 'dead', 'levels', 's1', 's2')
FLAG_DOC = ('1 = periodic (every 50th frame), 2 = hill bounce, 4 = ram, 8 = a read outside the cosine table '
            '(Ship_Control.c:302 through Maths_Stuff.s:112), 16 = last frame')
FORMAT = {
    'words': 'the state after a frame, int32: x_pos y_pos z_pos (1<<24 = a height cell, x and y wrap at 2^32), x_rot '
             'y_rot z_rot x_dir y_dir (2^20 = 360 degrees), x_vel y_vel z_vel, speed, x_control y_control z_control '
             'thrust_control (the ship\'s copies, after the wobble), z_roller, damage (+256 = hill rebound), '
             'damage_counter, shields, counter, fire_request (255 = none), dead = deadPlayerCounter, levels = '
             'performance.engine + 256 * control + 65536 * shields, s1 s2 = arm_random\'s seeds',
    'hash': 'FNV-1a 32 over the words as little-endian uint32. Chained: h[f] = fnv(words[f]) seeded with h[f-1]; after a '
            'key row h is fnv(words) from the plain FNV basis. Stored per frame 1..frames: (h >> 16) ^ (h & 65535), u16.',
    'keys': 'zlib + base64 of int32 rows [frame, flags, words...], written as 4 byte planes per column (all low bytes of '
            'column 0, then the next byte plane, ...). flags: ' + FLAG_DOC,
    'inputs': 'zlib + base64 of JSON: rows [frame, op, ...], applied before that frame, each op persists. ["pose", x_pos, '
              'y_pos, z_pos, x_rot, y_rot, z_rot, x_dir, y_dir, speed]; ["keys", mask] = digital pad through the ramp of '
              'Update_Frame.c:297-383 (1 right, 2 left, 4 up, 8 down, 16 thrust); ["stick", x, y, z, thrust] = these '
              'control values, no ramp; ["fire", weapon id or null]; ["shields", n]',
    'flight': '[seed, family, engine, control, shields level, laser level, can_see, inputs, keys, hashes, crc32 of '
              'height + poly + collision map after the last frame, rng draws, lives]',
}


def state_words(sim):
    p = sim.player
    f = p.performance
    return [s32(p.x_pos), s32(p.y_pos), s32(p.z_pos), p.x_rot, p.y_rot, p.z_rot, p.x_dir, p.y_dir, p.x_vel, p.y_vel,
            p.z_vel, p.speed, p.x_control, p.y_control, p.z_control, p.thrust_control, p.z_roller, p.damage,
            p.damage_counter, p.shields, p.counter, p.fire_request, sim.dead_player_counter,
            f.engine + (f.control << 8) + (f.shields << 16), s32(sim.rng.s1), s32(sim.rng.s2)]


PACK = struct.Struct('<%dI' % len(WORDS))
FNV_BASIS = 0x811C9DC5


def words_hash(words, h=FNV_BASIS):
    return fnv1a(PACK.pack(*[w & M32 for w in words]), h)


def planes(rows):
    """int32 rows -> 4 byte planes per column (compresses about twice as well as rows)"""
    out = bytearray()
    for col in zip(*rows):
        b = struct.pack('<%dI' % len(col), *[v & M32 for v in col])
        for k in range(4):
            out += b[k::4]
    return bytes(out)


def b64z(b):
    return base64.b64encode(zlib.compress(b, 9)).decode('ascii')


def maps_crc(sim):
    return zlib.crc32(bytes(sim.coll), zlib.crc32(bytes(sim.poly), zlib.crc32(bytes(sim.h))))


def trace_line(f, ops, flags, words, draws):
    return 'F%d in=%s flags=%d draws=%d\n  %s' % (f, json.dumps(ops, separators=(',', ':')), flags, draws,
                                                   ' '.join('%s=%d' % kv for kv in zip(WORDS, words)))


# ------------------------------------------------------------------------------------------------------------------
# the pilots (they read the oracle's state; the resulting inputs are stored in the fixture)

MAPS = ('ACADEMY1_M_09M_09', 'ACADEMY2_TRNING', 'EARTH1_H_08H_08')
FLIGHTS, FRAMES = 100, 2000
FAMILIES = ('skim', 'climb', 'ram', 'free')


def family_of(i):
    """40 skim, 15 climb, 25 ram, 20 free out of every 100"""
    k = i % 20
    return 'skim' if k < 8 else 'climb' if k < 11 else 'ram' if k < 16 else 'free'


def flight_seed(mapname, i, attempt=0):
    return (0xF1160000 + MAPS.index(mapname) * 0x1000 + i + attempt * 0x100000) & M32


class Pilot:
    def __init__(self, sim, family, r):
        self.sim, self.family, self.r = sim, family, r
        self.hold = 0
        self.next_pose = 0
        self.cells = [g for g in range(16384) if 0 < sim.poly[g] < 60 and sim.g.statics[sim.poly[g]].boxes]
        self.mortal = r.below(5) == 0           # one in five may die (twice); a steep hit costs more than full shields,
        self.armour = 100000                    # so the others fly with this many
        self.fire = None

    def pose(self, x, y, z, xr, yr, zr, speed):
        xr, yr, zr = xr & ROT_LIMIT, yr & ROT_LIMIT, zr & ROT_LIMIT
        return ['pose', s32(x), s32(y), s32(z), xr, yr, zr, xr, yr, speed]

    def start(self):
        r, sim = self.r, self.sim
        x, y = r.next(), r.next()
        ground = s32(sim.find_height(x, y))
        xr = r.below(FULL)
        if self.family == 'climb':
            return self.pose(x, y, max(ground, (70 + r.below(54)) << 24), xr, 20000 + r.below(220000), 0, 1000 + r.below(5000))
        if self.family == 'free':
            return self.pose(x, y, ground + ((1 + r.below(40)) << 24), xr, r.below(FULL), r.below(FULL), r.below(6000))
        return self.pose(x, y, ground + (1 << 23) + r.below(3 << 24), xr, -r.below(40000), 0, 800 + r.below(4000))

    def ram_pose(self):
        """5..14 cells from a building, nose on it"""
        r, sim = self.r, self.sim
        for _ in range(8):
            g = self.cells[r.below(len(self.cells))]
            if 0 < sim.poly[g] < 60:
                break
        else:
            return None
        ox, oy = (g & 127) << 25, (g >> 7) << 25
        oz = max(0, (sim.h[((g >> 7) << 9) | ((g & 127) << 1)] - 17) << 21) + (1 << 22) + r.below(1 << 24)
        a, d = r.below(1024), 5 + r.below(10)
        x, y = (ox + SIN(a) * (d << 12)) & M32, (oy + COS(a) * (d << 12)) & M32
        z = max(s32(sim.find_height(x, y)) + (1 << 23), oz + r.below(2 << 24))
        xr, yr, _ = target_finder(s32(x), s32(y), z, s32(ox), s32(oy), oz)
        return self.pose(x, y, z, xr, yr, 0, 1000 + r.below(4500))

    def ops(self, f):
        r, sim, p = self.r, self.sim, self.sim.player
        out = []
        if f == 1:
            out.append(self.start())
        if not sim.alive():
            self.next_pose = f + 1 + r.below(8)
            return out
        if self.family == 'ram' and f >= self.next_pose:
            q = self.ram_pose()
            if q:
                out.append(q)
            self.next_pose = f + 100 + r.below(200)
        elif self.family != 'ram' and f > 1 and r.below(900) == 0:
            out.append(self.start())
        if p.shields < self.armour // 2 and not (self.mortal and sim.lives > 1):
            out.append(['shields', self.armour])
        if self.hold > 0:
            self.hold -= 1
            return out
        self.hold = 4 + r.below(36)
        want = 0 if r.below(6) == 0 else None
        if want != self.fire:
            self.fire = want
            out.append(['fire', want])
        analog = {'skim': 6, 'climb': 5, 'ram': 6, 'free': 2}[self.family]
        if r.below(analog) == 0:
            span = 33 if r.below(4) == 0 else 1025
            out.append(['stick', r.below(2 * span - 1) - span + 1, r.below(2 * span - 1) - span + 1,
                        r.below(1025) - 512 if r.below(3) == 0 else 0, r.below(1025) if r.below(5) else 0])
            return out
        keys = K_THRUST if r.below(8) else 0
        roll = r.below(8)
        keys |= K_RIGHT if roll in (0, 1) else K_LEFT if roll in (2, 3) else (K_RIGHT | K_LEFT) if roll == 4 and r.below(6) == 0 else 0
        pitch = r.below(8)
        if self.family == 'climb':
            keys |= K_DOWN if pitch < 5 else K_UP if pitch == 5 else 0
        elif self.family in ('skim', 'ram'):
            agl = p.z_pos - s32(sim.find_height(p.x_pos, p.y_pos))
            if agl > (3 << 24):
                keys |= K_UP if pitch < 5 else 0
            else:
                keys |= K_UP if pitch < 2 else K_DOWN if pitch < 4 else 0
            if self.family == 'ram' and self.next_pose - f > 80:
                keys &= ~(K_RIGHT | K_LEFT | K_UP | K_DOWN)
        else:
            keys |= K_UP if pitch < 2 else K_DOWN if pitch < 4 else (K_UP | K_DOWN) if pitch == 4 and r.below(4) == 0 else 0
        out.append(['keys', keys])
        return out


def new_flight(mapname, perf, can_see):
    sim = Flight(mapname)
    sim.player_perf = Perf(perf, 'normal')
    sim.player_can_see = can_see
    sim.boot()                          # with the pre-loop frame (Star3000.c:593), flown without a key
    return sim


class Record:
    """one flight: what the fixture stores"""

    def __init__(self, mapname, i, attempt=0, trace=None, inputs=None):
        self.seed = flight_seed(mapname, i, attempt)
        r = XorShift32(self.seed)
        self.family = family_of(i)
        self.perf = (r.below(8), r.below(8), 1 + r.below(7), (1 + r.below(7), 10, 10, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0))
        self.can_see = 1 if r.below(4) == 0 else 0
        sim = self.sim = new_flight(mapname, self.perf, self.can_see)
        pilot = Pilot(sim, self.family, r)
        self.inputs, self.keys, self.hashes = [], [], bytearray()
        self.spin = 0
        words = state_words(sim)
        self.keys.append([0, 1] + words)
        h = words_hash(words)
        for f in range(1, FRAMES + 1):
            ops = pilot.ops(f)
            if ops:
                self.inputs.append([f] + ops)
            d = sim.tick(ops)
            words = state_words(sim)
            h = words_hash(words, h)
            self.hashes += struct.pack('<H', (h >> 16) ^ (h & 0xFFFF))
            flags = sim.flags | (1 if f % 50 == 0 else 0) | (16 if f == FRAMES else 0)
            if flags:
                self.keys.append([f, flags] + words)
                h = words_hash(words)
            if trace and trace[0] <= f <= trace[1]:
                print(trace_line(f, ops, sim.flags, words, d))
        self.game_over = bool(sim.cov.get('invented_restarts')) or sim.status not in (C.STATUS_CONTINUE, C.STATUS_CRASHED)

    def row(self):
        s = self.sim
        return [self.seed, self.family, self.perf[0], self.perf[1], self.perf[2], self.perf[3][0], self.can_see,
                b64z(json.dumps(self.inputs, separators=(',', ':')).encode()), b64z(planes(self.keys)),
                base64.b64encode(bytes(self.hashes)).decode('ascii'), maps_crc(s), s.rng.draws, s.lives]


def fly(mapname, i, trace=None):
    """flight i; a flight that ends in a game over (an invented restart) is flown again with another seed"""
    for attempt in range(20):
        rec = Record(mapname, i, attempt, None)
        if not rec.game_over:
            if trace:
                Record(mapname, i, attempt, trace)
            return rec
    raise RuntimeError('%s flight %d: 20 game overs' % (mapname, i))


def _job(a):
    rec = fly(*a)
    cov = dict(rec.sim.cov)
    for k, v in rec.sim.pad.cov.items():
        cov[k] = cov.get(k, 0) + v
    return a, rec.row(), cov, sum(1 for k in rec.keys if k[1] & 2), sum(1 for k in rec.keys if k[1] & 4), \
        sum(1 for k in rec.keys if k[1] & 8), len(rec.keys)


# each counter must be reached in every map's fixture (a branch nobody flies through is a branch nobody checks)
REQUIRED = ('bounce_uphill', 'bounce_downhill', 'bounce_flat', 'bounce_damage_1', 'bounce_damage_2', 'bounce_damage_3',
            'bounce_damage_4', 'bounce_downgrade', 'ram_static', 'ram_downgrade', 'ceiling_push', 'ceiling_clamp',
            'min_speed', 'min_speed_negative', 'turn_rate_floor', 'rebound_frames', 'damage_frames_1', 'damage_frames_2',
            'damage_frames_3', 'damage_frames_4', 'oot_cosine_-1', 'oot_cosine_-2', 'oot_cosine_-3', 'thruster_smoke',
            'downgrade_effective', 'respawns', 'dead_player_blasts', 'pad_thrust_max', 'pad_right', 'pad_right_against',
            'pad_left', 'pad_left_against', 'pad_up', 'pad_up_against', 'pad_down', 'pad_down_against', 'pad_limit_x',
            'pad_limit_y')


def workers():
    """leave a third of the machine free"""
    return max(1, min(20, (os.cpu_count() or 2) * 2 // 3))


def make_fixtures(only=None, flights=FLIGHTS, outdir=FIXDIR, log=print):
    from multiprocessing import Pool
    names = [m for m in MAPS if not only or m in only]
    jobs = [(m, i) for m in names for i in range(flights)]
    res = {}
    with Pool(workers()) as pool:
        for r in pool.imap_unordered(_job, jobs, chunksize=2):
            res[r[0]] = r[1:]
    total = 0
    for m in names:
        cov, b, w, o, k = {}, 0, 0, 0, 0
        rows = []
        for i in range(flights):
            row, c, nb, nr, no, nk = res[(m, i)]
            rows.append(row)
            b, w, o, k = b + nb, w + nr, o + no, k + nk
            for key, v in c.items():
                cov[key] = max(cov.get(key, 0), v) if key.startswith('max_') else cov.get(key, 0) + v
        missing = [q for q in REQUIRED if not cov.get(q)]
        if missing and flights == FLIGHTS:
            raise RuntimeError('%s: coverage lost: %s' % (m, missing))
        fx = {'what': 'Oracle flights of the player (tools/flight_sim.py --make-fixtures), checked by '
                      'tests/flight_oracle_test.js. Written from the C/asm and the original data, not from the JS.',
              'map': m, 'graphics': D.graphics_for(m), 'frames': FRAMES, 'words': list(WORDS), 'format': FORMAT,
              'bounces': b, 'rams': w, 'oot_frames': o, 'key_rows': k,
              'coverage': {q: cov[q] for q in sorted(cov)}, 'flights': rows}
        path = os.path.join(outdir, 'flight_%s_1.json' % m)
        os.makedirs(outdir, exist_ok=True)
        with open(path, 'w', newline='\n') as fh:
            fh.write('{\n' + ',\n'.join('%s: %s' % (json.dumps(q), json.dumps(v, separators=(',', ':')) if q != 'flights' else
                     '[\n' + ',\n'.join(json.dumps(x, separators=(',', ':')) for x in v) + '\n]') for q, v in fx.items()) + '\n}\n')
        total += os.path.getsize(path)
        log('%-18s %d flights, %d frames: %d bounces, %d rams, %d frames with an out-of-table read, %d key rows -> %s  '
            '%d bytes' % (m, flights, flights * FRAMES, b, w, o, k, os.path.relpath(path, ROOT) if outdir == FIXDIR else path,
                          os.path.getsize(path)))
    log('total %d bytes' % total)
    return total


# ------------------------------------------------------------------------------------------------------------------
# self-tests


def _bare(mapname='ACADEMY2_TRNING', perf=(0, 0, 7, (2, 10, 10, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0)), level=None):
    """a booted flight, optionally over an endless plain of height byte 'level' without objects"""
    sim = new_flight(mapname, perf, 0)
    if level is not None:
        sim.h[:] = bytes([level]) * 65536
        sim.poly[:] = bytes(16384)
        sim.coll[:] = bytes(16384)
    sim.defence_timer = 1 << 30                 # no ground fire
    return sim


def _set(sim, **kw):
    for k, v in kw.items():
        setattr(sim.player, k, v)


def _selftest():
    import re
    done = [0]

    def check(cond, what):
        if not cond:
            raise AssertionError(what)
        done[0] += 1

    # ---- constants against the sources
    src = open(os.path.join(FINAL, 'Ship_Struct.h'), encoding='latin1').read()
    val = lambda n: int(re.search(r'#define\s+%s\s+(\d+)' % n, src).group(1))      # noqa: E731
    for k, n in ((1, 'SLIGHT'), (2, 'MEDIUM'), (3, 'BAD')):
        check(DAMAGE_BOUNCE[k] == (val('DAMAGE_' + n), val('DAMAGE_%s_COUNTER' % n)), 'damage state ' + n)
    check((4, 90) == (val('DAMAGE_VERY_BAD'), val('DAMAGE_VERY_BAD_COUNTER')), 'very bad')
    smoke = open(os.path.join(FINAL, 'Smoke_Control.h'), encoding='latin1').read() + \
        open(os.path.join(FINAL, 'Smoke_Struct.h'), encoding='latin1').read()
    check(re.search(r'#define\s+SMALL_THRUSTER_SMOKE\s+%d\b' % SMALL_THRUSTER_SMOKE, smoke), 'SMALL_THRUSTER_SMOKE')
    g2 = open(os.path.join(FINAL, 'Global_2.h'), encoding='latin1').read()
    check('long cosine_table [ 2048 ]' in g2 and 'cosine_table [ 256*3 ]' in g2, 'cosine / sine tables in Global_2.h')

    # ---- the pad, by hand (Update_Frame.c)
    p = Pad()
    p.ramp(K_THRUST)
    check(p.thrust == 256, 'thrust +256')
    for _ in range(4):
        p.ramp(K_THRUST)
    check(p.thrust == 1024, 'thrust limit')
    p.ramp(0)
    check(p.thrust == 1024 - 256 - 128, 'thrust falls by a quarter and 128')
    p = Pad()
    p.ramp(K_RIGHT)                     # -64, + (-64>>2 = -16) = -80; - (-80>>3 = -10) = -70
    check(p.x == -70, 'first frame of right: -70')
    p.ramp(K_LEFT)                      # -70 + 64 = -6, - (-6>>1 = -3) = -3; - (-3>>3 = -1) = -2
    check(p.x == -2, 'left against a right roll')
    p.x = -1
    p.ramp(0)
    check(p.x == 0, 'an arithmetic shift centres -1 to 0')
    p.x = 7
    p.ramp(0)
    check(p.x == 7, 'but leaves +7 (7 >> 3 = 0)')
    p = Pad()
    for _ in range(60):
        p.ramp(K_DOWN | K_LEFT)
    check(p.y == 1024 and p.x == 1024, 'held keys saturate at 1024')
    p = Pad()
    for _ in range(3):
        p.pro_stick(0, 240, 0)
    check((p.x, p.y, p.thrust) == (384, 384, 768), 'pro stick: 128 a frame, thrust 256')
    for _ in range(10):
        p.pro_stick(160, 120, 97)
    check((p.x, p.y, p.thrust) == (0, 0, 0), 'pro stick centres')

    # ---- straight flight: speeds and the minimum speed
    for engine in (0, 3, 7):
        sim = _bare(perf=(engine, 3, 7, (2,) + (0,) * 12), level=17)
        _set(sim, z_pos=40 << 24, y_rot=0, y_dir=0, x_rot=0, x_dir=0, speed=2000)
        sim.keys = K_THRUST
        for _ in range(1500):
            sim.tick()
        v = sim.player.speed
        check(abs(v - (20 + 4 * engine) * 128) <= 128, 'terminal speed with engine %d: %d' % (engine, v))
    sim = _bare(level=17)
    _set(sim, z_pos=40 << 24, y_rot=0, y_dir=0, speed=300)
    sim.keys = 0
    for _ in range(40):
        sim.tick()
    check(sim.player.speed == 256, 'without thrust: 256')
    _set(sim, speed=-800)
    sim.tick()                          # -800 - (-800>>7 = -7) = -793; - (-793>>3 = -100) = -693; + 64 = -629
    check(sim.player.speed == -629, 'a rammed ship climbs back from a negative speed: %d' % sim.player.speed)

    # ---- the ceiling
    sim = _bare(level=17)
    _set(sim, z_pos=(124 << 24) - 5, y_rot=200000, y_dir=200000, speed=4096)
    sim.tick()
    check(sim.player.z_pos == 124 << 24, 'clamped at 124 cells')

    # ---- the bounce on flat ground, by hand: new_rot = -y_dir, damage from cos(2 * angle)
    sim = _bare(level=17)
    a = FULL - 64 * 1024                # 22.5 degrees down
    _set(sim, x_pos=100 << 24, y_pos=100 << 24, z_pos=1 << 20, x_rot=0, x_dir=0, y_rot=a, y_dir=a, z_rot=0, speed=4096,
         x_control=0, y_control=0, z_control=0, thrust_control=0, z_roller=0, damage=0)
    sim.shields0 = sim.player.shields
    sim.tick()
    q = sim.player
    check(sim.flags & 2 and q.z_pos == 1 << 18, 'on the ground: z = 1/64 cell')
    check(abs(q.y_dir - 64 * 1024) < 2048, 'the direction is mirrored: %d' % q.y_dir)
    want = asr(-(COS(q.y_dir * 2 >> 10) - 4096) * 4070, 14)
    check(abs((sim.shields0 - q.shields) - want) <= 8 and q.damage == 256 + 1 + (sim.shields0 - q.shields >> 7),
          'damage %d, expected about %d' % (sim.shields0 - q.shields, want))
    check(q.speed < 4096 - 512, 'an eighth of the speed is gone')
    check(sim.h[100 << 8 | 100] <= 17, 'the ground is dented or at sea level')

    # ---- the out-of-table read: a level nose pushed below 0 by the wobble
    sim = _bare(level=17)
    _set(sim, z_pos=40 << 24, x_rot=0, y_rot=-1500, z_rot=0, speed=2000)
    x, y, z = sim.rotate_node(0, 1 << 22, 0, 0, -1500, 0)
    check(sim.flags == 8 and sim.cov['oot_cosine_-2'] == 1, 'flagged')
    check((x, y) == (0, 0) and z == asr(1024 * SIN(-2), 12) << 12, 'cosine 0: only sin(-2) is left')
    check(sim.rotate_node(0, 1 << 22, 0, 0, FULL + 1500, 0) == D.rotate_node_from_c(0, 1 << 22, 0, 0, FULL + 1500, 0),
          'past the top the table goes on: 1024..1027 = 0..3')
    check(COS(1025) == COS(1) and SIN(1027) == SIN(3), 'cosine_table has two turns')
    try:
        sim.rotate_node(0, 1 << 22, 0, 0, -5000, 0)
        check(False, 'an index the wobble cannot reach must raise')
    except IndexError:
        check(True, 'raises')

    # ---- the ram: speed / 8 off the shields, back two steps, negative speed
    sim = _bare()
    cell = next(g for g in range(16384) if sim.poly[g] in (2, 3, 4) and sim.g.statics[sim.poly[g]].boxes)
    ox, oy = s32((cell & 127) << 25), s32((cell >> 7) << 25)
    hit = None
    for lift in range(1, 40):
        for sp in (1200,):
            sim2 = _bare()
            z = s32(sim2.find_height(ox & M32, oy & M32)) + (lift << 20)
            _set(sim2, x_pos=ox, y_pos=s32(oy + (3 << 23)), z_pos=z, x_rot=0, x_dir=0, y_rot=0, y_dir=0, z_rot=0, speed=sp)
            for _ in range(8):
                before = sim2.player.shields
                sim2.tick()
                if sim2.flags & 4:
                    hit = (before - sim2.player.shields, sim2.player.speed)
                    break
            if hit:
                break
        if hit:
            break
    check(hit and hit[1] < 0 and hit[0] == asr(-hit[1], 3), 'ram: %s' % (hit,))

    # ---- one flight of each family: deterministic, equal to the committed fixture
    for fam_i in (0, 8, 11, 16):
        rec = Record(MAPS[1], fam_i)
        check(len(rec.hashes) == 2 * FRAMES, 'flight %d' % fam_i)
        again = Record(MAPS[1], fam_i)
        check(rec.row() == again.row(), 'flight %d is deterministic' % fam_i)
    n = 0
    for m in MAPS:
        path = os.path.join(FIXDIR, 'flight_%s_1.json' % m)
        if not os.path.exists(path):
            continue
        with open(path) as fh:
            fx = json.load(fh)
        check(fx['words'] == list(WORDS) and len(fx['flights']) == FLIGHTS, m + ' fixture layout')
        check(not [q for q in REQUIRED if not fx['coverage'].get(q)], m + ' fixture coverage')
        for i in (3, 47, 95):
            check(json.loads(json.dumps(fly(m, i).row())) == fx['flights'][i], '%s flight %d = the fixture' % (m, i))
            n += 1
    print('flight_sim self-tests passed (%d checks, %d fixture flights reproduced)' % (done[0], n))


# ------------------------------------------------------------------------------------------------------------------


def main(argv):
    if not argv:
        return _selftest()
    if argv[0] == '--make-fixtures':
        make_fixtures(argv[1:])
        return None
    if argv[0] == '--trace' and len(argv) == 4:
        m, i = argv[1].rsplit(':', 1)
        fly(m, int(i), (int(argv[2]), int(argv[3])))
        return None
    if argv[0] == '--list':
        for m in (argv[1:] or MAPS):
            path = os.path.join(FIXDIR, 'flight_%s_1.json' % m)
            with open(path) as fh:
                fx = json.load(fh)
            print('%s: %d bounces, %d rams, %d out-of-table frames, %d key rows' % (m, fx['bounces'], fx['rams'], fx['oot_frames'],
                                                                                    fx['key_rows']))
            for i, w in enumerate(fx['flights']):
                print('  %3d seed %08X %-5s engine %d control %d shields %d laser %d can_see %d  draws %d lives %d' % (
                    (i, w[0], w[1]) + tuple(w[2:7]) + (w[11], w[12])))
            print('  coverage: ' + ' '.join('%s=%s' % kv for kv in sorted(fx['coverage'].items())))
        return None
    print(__doc__)
    return 2


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    D.dent_sim.need_original()
    sys.exit(main(sys.argv[1:]))
