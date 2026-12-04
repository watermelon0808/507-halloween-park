"""Export the approved v5 street, flowerbed and shop fittings as independent assets.

Run in a background Blender with the v5 architectural study open. No previous
game scene, roadway, gate shell, wardrobe shell or population is exported.
"""
import hashlib
import json
from pathlib import Path

import bpy


root = Path(__file__).resolve().parents[1]
source = root / "assets/production/main-park-construction/entrance/entrance-editable.blend"
if Path(bpy.data.filepath).resolve() != source:
    raise ValueError("Open the named v5 architecture study before exporting")
out = root / "assets/world-v1/main-park-v5/architecture"
out.mkdir(parents=True, exist_ok=True)
records = {}
fittings = ("Brass garment rack", "Brass hanging rail", "Rack wooden feet",
            "Three featured costume stands", "Two-metre carpeted", "Dais chamfered",
            "U mirror leaf", "Visible textiles")
groups = {"boulevard": [], "flowerbed": [], "atelier-fittings": []}
for obj in bpy.context.scene.objects:
    if obj.type != "MESH":
        continue
    zone = obj.get("construction_zone", "")
    parent = obj.parent
    if parent:
        zone = zone or parent.get("construction_zone", "")
    if zone.endswith("Main Street") or zone == "Street overhead sweeps":
        groups["boulevard"].append(obj)
    elif zone == "Planter":
        groups["flowerbed"].append(obj)
    elif zone == "Wardrobe" and any(part in obj.name for part in fittings):
        groups["atelier-fittings"].append(obj)

for key, parts in groups.items():
    if not parts:
        raise ValueError("Empty " + key)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in parts:
        obj.hide_set(False)
        obj.select_set(True)
        if obj.parent:
            obj.parent.select_set(True)
    path = out / (key + ".glb")
    result = bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB",
        use_selection=True, export_extras=True, export_animations=False,
        export_cameras=False, export_lights=False, export_yup=True)
    if result != {"FINISHED"}:
        raise RuntimeError(str(result))
    records[key] = {"url": "/assets/world-v1/main-park-v5/architecture/" + path.name,
                    "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                    "bytes": path.stat().st_size, "meshObjects": len(parts)}
(out / "layout.json").write_text(json.dumps({"v5BlenderStudy": str(source.relative_to(root).as_posix()),
    "sourceSha256": hashlib.sha256(source.read_bytes()).hexdigest(), "parts": records},
    indent=2) + "\n", encoding="utf8")
print("V5_ARCHITECTURE", records)
