"""Export the original Star Fighter maps for the browser demo.

The demo runs from file:// (no server), where fetch() of binary files is blocked.
This script turns each map folder into a small classic <script> file that
registers itself on window.SF_MAPS, so index.html can load it with <script src>.

Input  : source/3do-star-fighter/SF_Resources/Missions/Maps/<PLANET>/<VARIANT>/{H_MAP,P_MAP,S_MAP}
Output : demo/maps/<PLANET>_<VARIANT>.js  and  demo/maps/index.js: window.SF_MAP_INDEX, the maps with a ground, and
         window.SF_SPACE_MAPS, the four maps of space (BLANK/BLNKBLNK, BLANK/H_09BLNK, BLANK/M_04BLNK, SPACE/BLANK). Space
         has a list of its own because battles choose their map by a seed from the first one: a longer list would
         change every battle that exists.

Formats (raw bytes, row-major, row = y):
  H_MAP  256 x 256  uint8 heights. 17 = floor (sea surface or flat base pads). 0..16 = sea bed.
  P_MAP  128 x 128  uint8 object type per 2x2 height cells (0 = nothing). Ids depend on the
                    planet's graphics set - see Graphics_Set.h (EL_*, ES_*, CM_* ...).
  S_MAP  256 x 256  uint8 ground texture / sprite tile index (needs the planet sprite sheet).
A map of space has only its P_MAP (SF_Access.c load_maps with planet_info.space_mission): no ground, and the setup
writes the rocks and their heights (Setup_Tables.c), so a missing H_MAP is 17 everywhere.

    python3 tools/export_maps.py                 # all maps
    python3 tools/export_maps.py EARTH1 CHEM1    # only these planets (the list stays whole)

A file that would only change its line ends stays as it is.

made with ❤ by idlebg.com
"""
import base64, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'source', '3do-star-fighter', 'SF_Resources', 'Missions', 'Maps')
DST = os.path.join(ROOT, 'demo', 'maps')

# planet folder -> graphics set used by the game (Graphics_Set.h *_GRAPHICS)
GRAPHICS_SET = {
    'EARTH1': 'EARTH', 'EARTH2': 'EARTH2', 'EARTH3': 'EARTH', 'SEA': 'EARTH2',
    'BASIC': 'EARTH', 'ACADEMY1': 'EARTH', 'ACADEMY2': 'EARTH',
    'CHEM1': 'CHEMICAL', 'ICE': 'ICE', 'PLASTIC': 'PLASTIC',
    'WARRIOR1': 'WARRIOR', 'WARRIOR2': 'WARRIOR', 'DEATH1': 'DEATH', 'SPACE': 'SPACE', 'BLANK': 'SPACE',
}  # matches word 3 of SF_Resources/Graphics/<set> (which_graphics_set, Setup_Tables.c): EARTH and ICE = 0 (EL_*,
   # ICE is a byte copy of EARTH), EARTH2 = 1 (ES_*), CHEMICAL 2, WARRIOR 3, SPACE 4, DEATH and PLASTIC = 5.
   # Only a fallback since T-026: a map is flown with the set its mission names (mission_data.planettype @808,
   # SF_Access.c load_missionfiles loads Graphics/<planettype>), so every EARTH1 / EARTH3 map gets EARTH2 (the sea set)
   # and the BASIC maps WARRIOR, ICE or CHEMICAL. Every map's missions agree; `folderGraphics` keeps the folder's.
MISSIONS = os.path.join(ROOT, 'source', '3do-star-fighter', 'SF_Resources', 'Missions')


def mission_planettypes():
    """map name (upper) -> planettype of the first mission (sets T, E, M, H, D, file order) that flies it"""
    out = {}
    for s in 'TEMHD':
        d = os.path.join(MISSIONS, s)
        if not os.path.isdir(d):
            continue
        for f in sorted((f for f in os.listdir(d) if f.startswith('MISS_')), key=lambda f: int(f[5:])):
            b = open(os.path.join(d, f), 'rb').read()
            t = b[-72:]
            name = (t[32:52].split(b'\0')[0] + b'_' + t[52:72].split(b'\0')[0]).decode('latin1').upper()
            out.setdefault(name, b[808:824].split(b'\0')[0].decode('latin1').upper())
    return out


def write(name, text):
    """LF, and only when more than the line ends would change"""
    path = os.path.join(DST, name)
    if os.path.exists(path):
        with open(path, encoding='utf-8', newline='') as f:
            if f.read().replace('\r\n', '\n') == text:
                return 0
    with open(path, 'w', encoding='utf-8', newline='') as f:
        f.write(text)
    return 1


def main(only):
    os.makedirs(DST, exist_ok=True)
    index, space, written = [], [], 0
    planettype = mission_planettypes()
    for planet in sorted(os.listdir(SRC)):
        for variant in sorted(os.listdir(os.path.join(SRC, planet))):
            d = os.path.join(SRC, planet, variant)
            if not os.path.exists(os.path.join(d, 'P_MAP')):
                continue
            ground = os.path.exists(os.path.join(d, 'H_MAP'))
            name = f'{planet}_{variant}'
            folder = GRAPHICS_SET.get(planet, '?')
            rec = {'name': name, 'planet': planet, 'variant': variant,
                   'graphics': planettype.get(name.upper(), folder), 'folderGraphics': folder}
            if not ground and rec['graphics'] != 'SPACE':
                sys.exit(f'{name} has no H_MAP and is not space')
            (index if ground else space).append(dict(rec))
            if only and planet not in only:
                continue
            for key in ('H_MAP', 'P_MAP', 'S_MAP'):
                p = os.path.join(d, key)
                if os.path.exists(p):
                    rec[key] = base64.b64encode(open(p, 'rb').read()).decode('ascii')
            written += write(name + '.js', 'window.SF_MAPS = window.SF_MAPS || {};\n'
                             f'window.SF_MAPS[{json.dumps(name)}] = {json.dumps(rec)};\n')
    written += write('index.js', 'window.SF_MAP_INDEX = ' + json.dumps(index, indent=1) + ';\n'
                     'window.SF_SPACE_MAPS = ' + json.dumps(space, indent=1) + ';\n')
    print(f'{len(index)} maps and {len(space)} of space, {written} files written -> {DST}')


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    main(set(sys.argv[1:]))
