"""Run with Blender in background on the B master. Compare scene graph and exported primitive payloads."""
import hashlib
import json
from pathlib import Path
import struct
import sys
import bpy
import numpy as np
from mathutils import Vector


root = Path(__file__).resolve().parent
a_dir = root.parent / "507-ART-001" / "model"
sandbox = root / "gate-tower-sandstone.blend"
assert Path(bpy.data.filepath) == sandbox
sys.path.insert(0, str(Path.home() / "Desktop/GPT SKILL LIST/skills/blender-asset-qa/scripts"))
import qa_check


def read_meshes(path):
    raw = path.read_bytes()
    n = struct.unpack_from("<I", raw, 12)[0]
    gltf = json.loads(raw[20:20 + n])
    binary = memoryview(raw)[28 + n:]
    def payload(accessor):
        acc = gltf["accessors"][accessor]
        view = gltf["bufferViews"][acc["bufferView"]]
        assert "byteStride" not in view and acc.get("byteOffset", 0) == 0
        offset = view.get("byteOffset", 0)
        return binary[offset:offset + view["byteLength"]]
    summary = {}
    for mesh in gltf["meshes"]:
        for index, prim in enumerate(mesh["primitives"]):
            columns = {a: hashlib.sha256(payload(acc)).hexdigest() for a, acc in prim["attributes"].items()}
            index_id = prim["indices"]
            index_type = {5121: "u1", 5123: "<u2", 5125: "<u4"}[gltf["accessors"][index_id]["componentType"]]
            indices = np.frombuffer(payload(index_id), dtype=index_type)
            for semantic in ("POSITION", "NORMAL"):
                values = np.frombuffer(payload(prim["attributes"][semantic]), dtype="<f4").reshape(-1, 3)
                columns["triangleCorner" + semantic] = hashlib.sha256(values[indices].tobytes()).hexdigest()
            columns["indices"] = hashlib.sha256(payload(index_id)).hexdigest()
            summary[(mesh["name"], index)] = columns
    triangles = sum(gltf["accessors"][p["indices"]]["count"] // 3 for m in gltf["meshes"] for p in m["primitives"])
    return summary, {"bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(), "primitive_count": len(summary),
                     "material_count": len(gltf["materials"]), "embedded_textures": len(gltf["images"]), "unique_mesh_triangles": triangles,
                     "nodes": [(n["name"], n.get("mesh"), n.get("extras", {}).get("season")) for n in gltf["nodes"]]}


a, a_stat = read_meshes(a_dir / "eclipse-gate-art001.glb")
b, b_stat = read_meshes(root / "gate-tower-sandstone.glb")
assert a.keys() == b.keys() and a_stat["nodes"] == b_stat["nodes"]
changed = []
for key, data in a.items():
    for semantic in data:
        if data[semantic] != b[key][semantic]:
            changed.append({"mesh": key[0], "primitive": key[1], "semantic": semantic})
assert changed and all(row["mesh"].startswith("07_") and row["semantic"] in {"TEXCOORD_0", "indices"} for row in changed), changed
result = {"A": a_stat, "B": b_stat, "changedBufferAttributes": changed, "qa": {}}
def singular_report():
    faces = []
    for ob in bpy.context.scene.objects:
        if ob.type != "MESH" or not ob.name.startswith("07_"):
            continue
        mesh = ob.data
        for face in mesh.polygons:
            pts = [mesh.uv_layers.active.data[i].uv.copy() for i in face.loop_indices]
            area = abs(sum(a.x*b.y - b.x*a.y for a,b in zip(pts, pts[1:]+pts[:1])))
            if area < 1e-12:
                faces.append({"mesh": ob.name,"index": face.index,"material":mesh.materials[face.material_index].name,
                              "coordinates":list(face.center),"unitNormal":list(face.normal),"areaM2":face.area,
                              "vertices":[list(mesh.vertices[i].co) for i in face.vertices],"uv":[list(p) for p in pts]})
    return faces
result["singularUVTrial"] = singular_report()
runtime_checks = root / "runtime" / "evidence.json"
if runtime_checks.is_file():
    frames = json.loads(runtime_checks.read_text(encoding="utf-8-sig"))["runs"][0]["frames"]
    graph = bpy.context.evaluated_depsgraph_get()
    for entry in result["singularUVTrial"]:
        centre = Vector(entry["coordinates"])
        observations = {}
        for frame in frames:
            if frame["phase"] != "day":
                continue
            cx, cy, cz = frame["pov"]["position"]
            observer = Vector((cx, -cz, cy))
            delta = centre - observer
            hit, position, normal, index, ob, transform = bpy.context.scene.ray_cast(
                graph, observer, delta.normalized(), distance=delta.length+.02)
            observations[frame["camera"]] = {
                "visibleFromThisPosition": bool(hit and ob.name==entry["mesh"] and index==entry["index"]),
                "firstHitObject": ob.name if hit else None, "firstHitFace": index if hit else None}
        entry["lineOfSightFromObservedWorldCameras"] = observations
for season in ["day", "night"]:
    objects = [ob.name for ob in bpy.context.scene.objects if ob.type == "MESH" and ob.get("season", season) == season]
    checked = qa_check.run(objects=objects, profile="game", eps=.001, tol=.004)
    result["qa"][season] = {tag: checked[tag] for tag in ("pass", "errors", "warnings")}
    old = json.loads((a_dir / f"qa-{season}.json").read_text(encoding="utf-8-sig"))
    result["qa"][season]["originalWarnings"] = len(old["warnings"])
bpy.ops.wm.open_mainfile(filepath=str(a_dir / "eclipse-gate-art001.blend"))
result["singularUVOriginal"] = singular_report()
for entry in result["singularUVTrial"]:
    mesh = bpy.data.objects[entry["mesh"]].data
    face = mesh.polygons[entry["index"]]
    points = [mesh.uv_layers.active.data[i].uv.copy() for i in face.loop_indices]
    entry["originalDoubledUVArea"] = abs(sum(a.x*b.y - b.x*a.y for a,b in zip(points, points[1:]+points[:1])))
(root / "verification.json").parent.mkdir(exist_ok=True)
(root / "verification.json").write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf8")
