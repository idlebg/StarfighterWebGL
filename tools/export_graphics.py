"""Export the object data of the original planet graphics files to JS for the demo (M2.5).

    python tools/export_graphics.py            # all sets -> demo/data/graphics_<SET>.js
    python tools/export_graphics.py --dump EARTH 22   # print one static object record

Source: source/3do-star-fighter/SF_Resources/Graphics/<PLANET> (read-only), big-endian 32-bit words.
Layout (Setup_Tables.c ~148-300, Graphic_Struct.h, Collision.s):
  header word 0 = byte offset of the static object table, 1 = ships table, 2 = explosion bits table,
  3 = graphics set id (0 Earth land, 1 Earth sea, 2 chemical, 3 Thorg, 4 space, 5 Darkworld).
  Each table is an array of 64-byte graphics_details records (statics 64, ships 128, bits 16); every *_adr field
  (graphic, explosion, collision, laser, missile, ship, smoke, thruster, extra) is a byte offset from the start
  of ITS table (0 = none). extra_data -> section_groups (7 offsets, same base) -> section lists.
  List headers hold counter = entries - 1 (-1 = empty):
    explosion_details_header {counter, type, free} + 9-word nodes {x,y,z, x2,y2,z2, colour1, colour2, bonus}
    collision_details_header {counter, free, free2} + 28-byte boxes {type, colour, group, nowt (bytes), x,y,z, x2,y2,z2}
    laser / missile / smoke / thruster: {counter} + {x, y, z}
    section list: {counter} + {type, x,y,z, x2,y2,z2, x_vel,y_vel,z_vel}
    ship_data: one ship_details {type, x, y, z}
  Scores <= 0 are fixed at load to 25 * (arm_random() & 255) (Setup_Tables.c), so they are exported raw and the
  demo fills them with SF.rng. missile_aim below 1 << 22 is raised to 1 << 22 at load (exported raw too).
Model geometry (graphic_adr) is not exported in this run, only its offset and the size of its block
(see docs/dev/TASKS.md, "original 3DO models" toggle).

Output: classic script (file:// safe) registering window.SF_GFXDATA[SET] = { set, setId, file, aliases, statics:
{id: record}, ships: {...}, bits: {...} }. Positions stay in the original units (1 << 24 = one height cell,
z up, model-local x = left, y = forward).

made with ❤ by idlebg.com
"""
import hashlib
import json
import os
import struct
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'source', '3do-star-fighter', 'SF_Resources', 'Graphics')
OUT = os.path.join(ROOT, 'demo', 'data')
SET_NAMES = {0: 'EARTH_LAND', 1: 'EARTH_SEA', 2: 'CHEMICAL', 3: 'THORG', 4: 'SPACE', 5: 'DEATH_STAR'}
FIELDS = ['clip_size', 'score', 'graphic_adr', 'explosion_adr', 'collision_adr', 'hits_counter', 'x_size',
          'y_size', 'z_size', 'laser_data', 'missile_data', 'ship_data', 'smoke_data', 'thruster_data',
          'missile_aim', 'extra_data']
TABLES = (('statics', 0, 64), ('ships', 1, 128), ('bits', 2, 16))


class Reader:
    def __init__(self, data):
        self.d = data

    def L(self, off):
        return struct.unpack_from('>i', self.d, off)[0]

    def B(self, off):
        return self.d[off]

    def ok(self, off, n=4):
        return 0 <= off and off + n <= len(self.d)


def points(r, base, adr):
    """{counter} + {x, y, z} list"""
    if not adr:
        return None
    a = base + adr
    n = r.L(a)
    return [[r.L(a + 4 + 12 * k), r.L(a + 8 + 12 * k), r.L(a + 12 + 12 * k)] for k in range(n + 1)]


def decode_record(r, base, idx):
    off = base + idx * 64
    rec = {f: r.L(off + 4 * i) for i, f in enumerate(FIELDS)}
    if not any(rec.values()):
        return None
    out = {
        'clip': rec['clip_size'], 'score': rec['score'], 'hits': rec['hits_counter'],
        'size': [rec['x_size'], rec['y_size'], rec['z_size']], 'missileAim': rec['missile_aim'],
        'graphicAdr': rec['graphic_adr'],
    }
    if rec['graphic_adr'] and r.ok(base + rec['graphic_adr'] + 32, 1):
        out['graphicStyle'] = r.B(base + rec['graphic_adr'] + 32)   # plot style byte (Plot_Graphic.s plot_style_list)
    if rec['collision_adr']:
        a = base + rec['collision_adr']
        n = r.L(a)
        boxes = []
        for k in range(n + 1):
            b = a + 12 + 28 * k
            boxes.append([r.B(b), r.B(b + 1), r.B(b + 2), r.B(b + 3)] + [r.L(b + 4 + 4 * j) for j in range(6)])
        out['boxes'] = boxes            # [type(ref), colour, group, nowt, x, y, z, x2, y2, z2]
    if rec['explosion_adr']:
        a = base + rec['explosion_adr']
        n = r.L(a)
        out['explosionType'] = r.L(a + 4)
        out['nodes'] = [[r.L(a + 12 + 36 * k + 4 * j) for j in range(9)] for k in range(n + 1)]
        # node = [x, y, z, x2, y2, z2, colour1, colour2, bonus]
    for key, field in (('lasers', 'laser_data'), ('missiles', 'missile_data'), ('smoke', 'smoke_data'),
                       ('thrusters', 'thruster_data')):
        p = points(r, base, rec[field])
        if p is not None:
            out[key] = p
    if rec['ship_data']:
        a = base + rec['ship_data']
        out['shipData'] = [r.L(a + 4 * j) for j in range(4)]   # {type, x, y, z}
    if rec['extra_data']:
        a = base + rec['extra_data']
        groups = []
        for g in range(7):
            go = r.L(a + 4 * g)
            if not go:
                groups.append(None)
                continue
            s = base + go
            n = r.L(s)
            groups.append([[r.L(s + 4 + 40 * k + 4 * j) for j in range(10)] for k in range(n + 1)])
        out['sections'] = groups        # 7 groups of [type, x,y,z, x2,y2,z2, x_vel,y_vel,z_vel]
    return out


def decode_file(path):
    data = open(path, 'rb').read()
    r = Reader(data)
    hdr = [r.L(4 * i) for i in range(4)]
    res = {'setId': hdr[3], 'set': SET_NAMES.get(hdr[3], str(hdr[3])), 'header': hdr, 'bytes': len(data),
           'sha1': hashlib.sha1(data).hexdigest()}
    for name, w, count in TABLES:
        base = hdr[w]
        recs = {}
        for i in range(count):
            if not r.ok(base + i * 64, 64):
                break
            rec = decode_record(r, base, i)
            if rec is not None:
                recs[str(i)] = rec
        # model blocks: size = distance to the next block start (an upper bound; geometry itself not decoded)
        starts = sorted(set(v['graphicAdr'] for v in recs.values() if v['graphicAdr'] > 0))
        for v in recs.values():
            a = v['graphicAdr']
            if a > 0:
                nxt = [x for x in starts if x > a]
                v['graphicBytes'] = (nxt[0] if nxt else -1) - a if nxt else None
        res[name] = recs
    return res


def main():
    args = sys.argv[1:]
    files = sorted(f for f in os.listdir(SRC) if os.path.isfile(os.path.join(SRC, f)))
    if args and args[0] == '--dump':
        res = decode_file(os.path.join(SRC, args[1]))
        print(json.dumps(res['statics'].get(args[2]) if len(args) > 2 else
                         {k: v for k, v in res.items() if k not in ('statics', 'ships', 'bits')}, indent=1))
        return
    os.makedirs(OUT, exist_ok=True)
    decoded = {f: decode_file(os.path.join(SRC, f)) for f in files}
    by_hash = {}
    for f in files:
        by_hash.setdefault(decoded[f]['sha1'], []).append(f)
    written = []
    for f in files:
        same = by_hash[decoded[f]['sha1']]
        if same[0] != f:
            continue                       # byte copy of an earlier file (ICE = EARTH, PLASTIC = DEATH)
        res = decoded[f]
        res['file'] = f
        res['aliases'] = same[1:]
        body = json.dumps(res, separators=(',', ':'))
        js = ('// generated by tools/export_graphics.py from SF_Resources/Graphics/' + f +
              (' (= ' + ', '.join(same[1:]) + ')' if len(same) > 1 else '') + ' - do not edit\n'
              'window.SF_GFXDATA = window.SF_GFXDATA || {};\n')
        for name in same:
            js += 'window.SF_GFXDATA[' + json.dumps(name) + '] = '
        js += body + ';\n'
        out = os.path.join(OUT, 'graphics_' + f + '.js')
        with open(out, 'w', encoding='utf-8', newline='\n') as fh:
            fh.write(js)
        written.append((out, len(js), len(res['statics']), len(res['ships']), len(res['bits']), same))
    for out, n, s, sh, b, same in written:
        print('%-40s %7d bytes  statics %2d  ships %3d  bits %2d  %s' % (os.path.relpath(out, ROOT), n, s, sh, b,
                                                                       '= ' + ' '.join(same)))


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    main()
