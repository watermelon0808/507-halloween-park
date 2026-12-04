"""Batch-convert Fab/asset-pack meshes to game-ready GLB.

Usage (Blender headless):
  blender.exe -b -P fab_convert.py -- <input_dir> <output_dir> [--max-tris N]

Accepts .fbx .obj .glb .gltf; for each file:
  - imports, joins meshes per file
  - applies rotation/scale
  - moves origin to the base centre (feet on ground, pivot at origin)
  - optionally decimates above --max-tris
  - exports <name>.glb (Y-up, +Z forward) and appends a manifest entry
Writes <output_dir>/manifest.json with source path, triangle count, bbox and a
placeholder licence field that must be filled in by hand before shipping.
"""
import bpy, sys, os, json, math

argv = sys.argv
argv = argv[argv.index("--") + 1:] if "--" in argv else []
if len(argv) < 2:
    raise SystemExit("need <input_dir> <output_dir> [--max-tris N]")
src_dir, out_dir = argv[0], argv[1]
max_tris = 0
if "--max-tris" in argv:
    max_tris = int(argv[argv.index("--max-tris") + 1])

os.makedirs(out_dir, exist_ok=True)
manifest_path = os.path.join(out_dir, "manifest.json")
manifest = json.load(open(manifest_path, encoding="utf-8")) if os.path.exists(manifest_path) else {"items": []}

EXTS = (".fbx", ".obj", ".glb", ".gltf")


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def tri_count(obj):
    me = obj.data
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def convert(path):
    clear()
    name = os.path.splitext(os.path.basename(path))[0]
    if path.lower().endswith((".glb", ".gltf")):
        bpy.ops.import_scene.gltf(filepath=path)
    elif path.lower().endswith(".fbx"):
        bpy.ops.import_scene.fbx(filepath=path)
    else:
        bpy.ops.wm.obj_import(filepath=path)

    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        return None
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name

    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    tris = tri_count(obj)

    if max_tris and tris > max_tris:
        mod = obj.modifiers.new("decimate", "DECIMATE")
        mod.ratio = max_tris / float(tris)
        bpy.ops.object.modifier_apply(modifier=mod.name)
        tris = tri_count(obj)

    bpy.context.view_layer.update()
    bb = [obj.matrix_world @ v.co for v in obj.data.vertices]
    lo = [min(v[i] for v in bb) for i in range(3)]
    hi = [max(v[i] for v in bb) for i in range(3)]
    size = [round(hi[i] - lo[i], 3) for i in range(3)]

    # pivot to base centre
    bpy.context.scene.cursor.location = ((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2])
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    obj.location = (0, 0, 0)

    out = os.path.join(out_dir, name + ".glb")
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB",
                              use_selection=True, export_apply=True, export_yup=True)

    return {
        "name": name,
        "source": os.path.abspath(path),
        "file": os.path.basename(out),
        "triangles": tris,
        "sizeM": size,
        "licence": "FILL IN (Fab item + author + licence)",
    }


done = []
for f in sorted(os.listdir(src_dir)):
    if not f.lower().endswith(EXTS):
        continue
    try:
        rec = convert(os.path.join(src_dir, f))
        if rec:
            manifest["items"].append(rec)
            done.append(rec)
            print("CONVERTED", rec["name"], rec["triangles"], rec["sizeM"])
    except Exception as exc:  # noqa: BLE001
        print("FAILED", f, exc)

json.dump(manifest, open(manifest_path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print("FAB_CONVERT_DONE", len(done))
