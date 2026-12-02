"""Run in background Blender on the untouched ART-001 .blend. No scene geometry is rebuilt."""
from pathlib import Path
from math import tau
import bpy
import hashlib
import json


root = Path(__file__).resolve().parent
baseline = root.parent / "507-ART-001" / "model" / "eclipse-gate-art001.blend"
assert Path(bpy.data.filepath).resolve() == baseline
assert hashlib.sha256(baseline.read_bytes()).hexdigest() == "a6ba4cd75bfc84f0e0f2caa41a10a928e34e0c5aee03103609063678a9ea4519"
master = root / "gate-tower-sandstone.blend"
runtime = root / "gate-tower-sandstone.glb"
if master.exists() or runtime.exists():
    raise FileExistsError("Choose a new study directory to create a revision.")

source = root / "source" / "white_sandstone_blocks_02"
original = next(m for m in bpy.data.materials if m.name.startswith("01 | coursed honey"))
trial = original.copy()
trial.name = "PH01 | dressed white sandstone · tower drums"
trial["source"] = "https://polyhaven.com/a/white_sandstone_blocks_02"
trial["author"] = "Rob Tuytel"
trial["license"] = "CC0-1.0"
trial["normal_strength"] = .55
channels = {"color": ("diff", "sRGB"), "normal": ("nor_gl", "Non-Color"), "roughness": ("rough", "Non-Color")}
for node in trial.node_tree.nodes:
    if node.type == 'TEX_IMAGE':
        key = Path(node.image.name).stem.split("-")[1]
        suffix, space = channels[key]
        img = bpy.data.images.load(str(source / f"white_sandstone_blocks_02_{suffix}_1k.png"))
        img.colorspace_settings.name = space
        img.pack()
        node.image = img
    if node.type == 'NORMAL_MAP':
        node.inputs["Strength"].default_value = .55

edited = []
for ob in bpy.context.scene.objects:
    if not (ob.type == 'MESH' and ob.name.startswith("07_") and "tower" in ob.name):
        continue
    mesh = ob.data
    slot = list(mesh.materials).index(original)
    mesh.materials[slot] = trial
    uv = mesh.uv_layers.active.data
    # The existing chart is sampled once per 4 m in both axes. Match a 2 m photo tile.
    # At the circular facade close the seam at 20 whole repeats per circumference.
    wrap_scale = 4 * 20 / (tau * 6.32)
    offset = .33 if "East" in ob.name else 0
    count = 0
    for face in mesh.polygons:
        if face.material_index != slot:
            continue
        count += 1
        for index in face.loop_indices:
            sx, sy = uv[index].uv
            uv[index].uv = (sx * (wrap_scale if abs(face.normal.z) < .5 else 2) + offset, sy * 2)
    edited.append({"object": ob.name, "polygons": count})
assert len(edited) == 2 and all(row["polygons"] > 100 for row in edited)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(master), compress=True)
# Preserve original saved day view in Blender and export both sets to Three.js.
for ob in bpy.context.scene.objects:
    if ob.get('season') in ('day', 'night'):
        ob.hide_set(False)
        ob.hide_render = False
for mat in bpy.data.materials:
    if mat.get('night_glow'):
        bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        bsdf.inputs['Emission Strength'].default_value = 1
assert bpy.ops.export_scene.gltf(filepath=str(runtime), export_format='GLB',
    export_extras=True, export_cameras=False, export_lights=False) == {'FINISHED'}
print("Modified wall faces:", edited)
