"""Build source/final_code: the shipped 3DO Star Fighter code, merged and LF-normalised.

Layers (later wins): SF3000/SFlib -> StarUpdates/NEWLIBS (26 Oct 1995) -> StarUpdates2/NEWLIBS (27 Oct 1995).
Usage: python3 tools/mkfinal.py source/3do-star-fighter source/final_code
"""
import os, sys
import tool_help
tool_help.start(__doc__)
if len(sys.argv) != 3: sys.exit(__doc__.strip())
src = sys.argv[1]; dst = sys.argv[2]
os.makedirs(dst, exist_ok=True); os.makedirs(os.path.join(dst, '_notes'), exist_ok=True)
layers = [
  ('base (SF3000/SFlib)', 'SF3000/SFlib', 'SF3000/Star3000.c'),
  ('update 1 (StarUpdates, 26 Oct 1995)', 'StarUpdates/NEWLIBS/SFLib', 'StarUpdates/NEWLIBS/Star3000.c'),
  ('update 2 (StarUpdates2, 27 Oct 1995)', 'StarUpdates2/NEWLIBS/SFLib', 'StarUpdates2/NEWLIBS/Star3000.c'),
]
origin = {}
def norm(b): return b.replace(b'\r\n', b'\n').replace(b'\r', b'\n')
for label, libdir, main in layers:
    files = [os.path.join(libdir, f) for f in sorted(os.listdir(os.path.join(src, libdir)))] + [main]
    for rel in files:
        name = os.path.basename(rel)
        if not name.endswith(('.c', '.h', '.s')): continue
        data = norm(open(os.path.join(src, rel), 'rb').read())
        open(os.path.join(dst, name), 'wb').write(data)
        origin[name] = (label, rel)
for rel, out in [('Notes On Final', 'NotesOnFinal.txt'), ('StarUpdates/README', 'StarUpdates_README.txt'),
                 ('StarUpdates2/README2', 'StarUpdates2_README2.txt'), ('StarUpdates/SIZES', 'StarUpdates_SIZES.txt'),
                 ('StarUpdates2/SIZES2', 'StarUpdates2_SIZES2.txt')]:
    p = os.path.join(src, rel)
    if os.path.exists(p): open(os.path.join(dst, '_notes', out), 'wb').write(norm(open(p, 'rb').read()))
with open(os.path.join(dst, 'MANIFEST.md'), 'w') as m:
    m.write('# final_code manifest\n\nMerged, LF-normalised copy of the code as shipped: base library, then update 1, then update 2 overlaid (later layers win).\nGenerated from source/3do-star-fighter by tools/mkfinal.py. Do not edit; regenerate instead.\n\n| File | Final version from | Original path |\n|---|---|---|\n')
    for n in sorted(origin): m.write(f'| {n} | {origin[n][0]} | `{origin[n][1]}` |\n')
print(len(origin), 'files')
