#!/usr/bin/env python3
"""export_missions.py - SF_Resources/Missions/<T|E|M|H|D>/MISS_n -> demo/data/missions.js

Each mission file is the raw `mission_data` struct (SF_Mission.h, big-endian, 4,924 bytes; SF_Access.c loads it
straight into `mission`). The demo loads no mission, but ground fire (Setup_Tables.c: difficulty, ground_lasertype,
hangar_capacity, shiplaunchtype_ground), the defence timer (SF_Status.c) and the map selector (titles) read the
values of the mission that uses a map. Offsets:

  x/y/z_startpos, x_startrotation @0..3 (chars) . starting_docked @12 . dock_to_finish @13 . special_setup @14
  scanner_bust @15 . demo_mission @16 . mission_timer @20 . defence_timer @24 . difficulty @28 (int32)
  hangar_capacity @32 . ground_lasertype @33 . hits_allowed @34 . shiplaunchtype_ground @35 . _air @36 (chars)
  ship_flying @40 . performances[10] @44 (19 int32 each: engine, control, shields, weapons[13], laser_rate,
  missile_rate, launch_rate) . mission_number @804 . mission_level @805 . planettype @808 (16) . skyfile @824 (16)
  groundcount @840 . groundlist[128] @844 (xpos, ypos, type, var) . title / location / variation = the last 72 bytes
  flightpath_count @1356 . flight_paths[8] @1360 (260 bytes each: flight_points, then 64 x {x_pos, y_pos, z_pos,
  command}) . special_ships @3440 . ship_special[32] @3444 (ship_sdb, 44 bytes: 24 chars, ship_address,
  command_address, x / y / z_offset int32)

`ships` (phase 2, T-037) are the mission's scripted ships in file order, as war_addmissionships (SF_War.c) reads them:
  mode (control_mode: 0 attack, 1 flight path, 2 formation) . side (0 enemy, 1 friend) . kill (killstatus: 0 none,
  1 must die, 2 must survive, 3 must survive its flight, 4 must not finish its flight) . point (flightpath_point)
  override (command_override: big ships 0 normal, 1 rotate z, 2 rotate x, 3 static, 4 static until fired on)
  fire (fire_instruction: 0 respond, 1 ignore, 2 keep the flight path) . dist (distance_check) . pilot . cloak
  dir (start_direction, 1/8 turns) . bombs / bombTimer . type (ship_type: class << 4 | instance; classes 1 small ship,
  2 big ship (33 = the mothership), 5 satellite, 7 vehicle) . init (init_ref: the flight path, or the ship to attack /
  follow, 255 = the player) . start [x, y, z] cells . sdbType (0 normal) . targetCounter (frames to the first
  target search of a big ship) . offset [x, y, z] (formation offsets, 1 << 24 per cell)
`paths` are the flight paths: lists of [x, y, z (cells), command (bombs to drop from this point on)].

Maps: a mission's map folder is <location>_<variation> (upper case), e.g. Earth1 + E_11E_11 -> EARTH1_E_11E_11.
`byMap` lists every mission per map in set order T, E, M, H, D; the first is the one the demo uses.

usage: python tools/export_missions.py            (no dependencies)
       python tools/export_missions.py --doc      also rewrites the "what each mission needs" table of docs/missions.md
made with ❤ by idlebg.com
"""
import json
import os
import struct
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'source', '3do-star-fighter', 'SF_Resources', 'Missions')
OUT = os.path.join(ROOT, 'demo', 'data', 'missions.js')
SETS = ['T', 'E', 'M', 'H', 'D']
LEVEL = {'T': 'Training', 'E': 'Easy', 'M': 'Medium', 'H': 'Hard', 'D': 'Demo'}
SIZE = 4924


def cstr(b):
    return b.split(b'\0', 1)[0].decode('latin-1').strip()


def s8(v):
    return v - 256 if v > 127 else v


def flight_path(data, off):
    """flight_path (SF_Mission.h): long flight_points, then flight_point {x_pos, y_pos, z_pos, command} x 64"""
    n = max(0, min(64, struct.unpack_from('>i', data, off)[0]))
    return [list(data[off + 4 + 4 * k:off + 8 + 4 * k]) for k in range(n)]


def ship_sdb(data, off):
    """ship_sdb (SF_Mission.h, 44 bytes). alive, sdb_type, target_type, target_counter, max_canlaunch and the two
    pointers are written by war_addmissionships at the start of the mission and are not exported; sdb_type and
    target_counter are read as the file has them"""
    b = data[off:off + 24]
    ox, oy, oz = struct.unpack_from('>3i', data, off + 32)
    return {'mode': b[0], 'side': b[2], 'kill': b[3], 'point': b[4], 'override': b[5], 'fire': b[7], 'dist': b[8],
            'pilot': b[9], 'cloak': b[10], 'dir': b[11], 'bombs': b[13], 'bombTimer': b[14], 'type': b[15],
            'init': b[16], 'start': [b[17], b[18], b[19]], 'sdbType': b[20], 'targetCounter': b[22],
            'offset': [ox, oy, oz]}


def parse(data):
    if len(data) != SIZE:
        raise ValueError('mission file is %d bytes, expected %d' % (len(data), SIZE))
    be = lambda off: struct.unpack_from('>i', data, off)[0]
    perfs = []
    for k in range(10):
        w = struct.unpack_from('>19i', data, 44 + 76 * k)
        perfs.append({'engine': w[0], 'control': w[1], 'shields': w[2], 'weapons': list(w[3:16]),
                      'laserRate': w[16], 'missileRate': w[17], 'launchRate': w[18]})
    tail = data[-72:]
    return {
        'start': [data[0], data[1], data[2], data[3]],
        'startingDocked': data[12], 'dockToFinish': data[13], 'specialSetup': data[14], 'scannerBust': data[15],
        'demoMission': data[16],
        'missionTimer': be(20), 'defenceTimer': be(24), 'difficulty': be(28),
        'hangarCapacity': data[32], 'groundLaserType': data[33], 'hitsAllowed': data[34],   # plain char: unsigned on ARM
        'shipLaunchGround': data[35], 'shipLaunchAir': data[36], 'shipFlying': be(40),
        'performances': perfs,
        'number': data[804], 'level': data[805],
        'planet': cstr(data[808:824]), 'sky': cstr(data[824:840]), 'groundCount': be(840),
        # groundlist[128] @844: groundobject {xpos, ypos (height cells), type (GROUND_*), var} (SF_Mission.h)
        'ground': [list(data[844 + 4 * k:848 + 4 * k]) for k in range(max(0, min(128, be(840))))],
        'title': cstr(tail[0:32]), 'location': cstr(tail[32:52]), 'variation': cstr(tail[52:72]),
        'paths': [flight_path(data, 1360 + 260 * k) for k in range(max(0, min(8, be(1356))))],
        'ships': [ship_sdb(data, 3444 + 44 * k) for k in range(max(0, min(32, be(3440))))],
    }


# crafted and tested in mission mode (the same list as READY in demo/js/sf_briefs.js; tests/page_test.js compares)
READY = ('T/1', 'T/2', 'T/3', 'T/4', 'T/5', 'T/6', 'T/7', 'T/8', 'T/9', 'T/10', 'T/11', 'T/12', 'T/13', 'T/14',
         'T/15', 'E/1', 'E/2', 'E/3', 'E/4', 'E/5', 'E/6', 'E/7', 'E/8', 'E/9', 'E/10', 'E/11', 'E/12', 'E/13',
         'E/14', 'E/15', 'M/1', 'M/2', 'M/3', 'M/4', 'M/5', 'M/6', 'M/7', 'M/8', 'M/9', 'M/10', 'M/11', 'M/12',
         'M/13', 'M/14', 'M/15', 'H/1', 'H/2', 'H/3', 'H/4', 'H/5', 'H/6', 'H/7', 'H/8', 'H/9', 'H/10', 'H/11',
         'H/12', 'H/13', 'H/14', 'H/15')


def kept(m, s):
    """the ships that the demo flies (SF.missionShipKept): all of them; one on a path the file does not have is left out
    (no mission has one)"""
    if s['mode'] == 1 and not (s['init'] < len(m['paths']) and m['paths'][s['init']]):
        return False
    return s['type'] >> 4 in (1, 2, 5, 7)


def needs(m):
    """what a mission needs that the demo cannot fly (the same rule as SF.missionNeeds in demo/js/sf_mission.js): nothing"""
    ok = lambda i: i < len(m['ships']) and kept(m, m['ships'][i])  # noqa: E731
    return ['ships'] if any(not kept(m, s) or (s['mode'] != 1 and s['init'] != 255 and not ok(s['init'])) for s in m['ships']) else []


def doc_table(missions):
    rows = ['| Mission | Title | Starts docked | Dock to finish | Timer | Hangars | Scripted ships (file) | Still needs | Mission mode |',
            '|---|---|---|---|---|---|---|---|---|']
    for m in missions:
        kinds = {}
        for s in m['ships']:
            c, friend = s['type'] >> 4, s['side'] == 1
            name = ('mothership' if s['type'] == 33 else {1: 'fighter', 2: 'big ship', 5: 'satellite', 7: 'vehicle'}.get(c, 'class %d' % c))
            key = name + (' (friend)' if friend and s['type'] != 33 else '' if s['type'] == 33 else ' (enemy)')
            kinds[key] = kinds.get(key, 0) + 1
        ships = ', '.join('%d %s' % (n, k) for k, n in kinds.items()) or '-'
        nd = needs(m)
        state = '**crafted**' if m['id'] in READY else ('flies with what is built, not crafted' if not nd else 'not yet')
        rows.append('| %s | %s | %s | %s | %s | %s | %s | %s | %s |' % (
            m['id'], m['title'], 'yes' if m['startingDocked'] else '-', 'yes' if m['dockToFinish'] else '-',
            m['missionTimer'] or '-', m['hangarCapacity'] or '-', ships, ', '.join(nd) or '-', state))
    return '\n'.join(rows)


def write_doc(missions):
    path = os.path.join(ROOT, 'docs', 'missions.md')
    a, b = '<!-- needs:begin (python tools/export_missions.py --doc) -->', '<!-- needs:end -->'
    text = open(path, encoding='utf-8', newline='').read()
    block = a + '\n' + doc_table(missions) + '\n' + b
    if a in text and b in text:
        text = text[:text.index(a)] + block + text[text.index(b) + len(b):]
    else:
        text = text.rstrip('\n') + '\n\n' + block + '\n'
    with open(path, 'w', encoding='utf-8', newline='\n') as fh:
        fh.write(text)
    print('docs/missions.md: the needs table (%d missions)' % len(missions))


def main():
    if not os.path.isdir(SRC):
        print('missing ' + SRC, file=sys.stderr)
        return 1
    missions, by_map = [], {}
    for s in SETS:
        d = os.path.join(SRC, s)
        if not os.path.isdir(d):
            continue
        names = sorted((f for f in os.listdir(d) if f.upper().startswith('MISS_')), key=lambda f: int(f.split('_')[1]))
        for f in names:
            with open(os.path.join(d, f), 'rb') as fh:
                m = parse(fh.read())
            m['id'] = s + '/' + str(int(f.split('_')[1]))
            m['set'] = s
            m['levelName'] = LEVEL[s]
            m['map'] = (m['location'] + '_' + m['variation']).upper()
            missions.append(m)
            by_map.setdefault(m['map'], []).append(m['id'])
    body = json.dumps({'missions': missions, 'byMap': by_map}, separators=(',', ':'))
    head = ('// GENERATED by tools/export_missions.py from SF_Resources/Missions/<set>/MISS_n (mission_data, SF_Mission.h).\n'
            '// Do not edit by hand. byMap: missions per map folder, set order T, E, M, H, D (the demo uses the first).\n')
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8', newline='\n') as fh:
        fh.write(head + 'window.SF_MISSIONS = ' + body + ';\n')
    print('%d missions, %d maps -> %s (%d bytes)' % (len(missions), len(by_map), os.path.relpath(OUT, ROOT), len(head) + len(body)))
    if '--doc' in sys.argv:
        write_doc(missions)
    return 0


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    sys.exit(main())
