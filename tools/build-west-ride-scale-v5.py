"""Run in Blender with --background --factory-startup --python build-west-ride-scale-v5.py."""

from pathlib import Path
import gzip
import hashlib
import json
import shutil
import struct
import subprocess
import sys
import tempfile

import bpy
from mathutils import Vector
import numpy as np


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets/world-v1/rides"
OUTPUT = ROOT / "assets/world-v1/ride-scale-v5"
EDITABLE = ROOT / "assets/production/world-v1/ride-scale-v5"
RIDES = {"carousel": "W1_rotor-carousel__", "pirate": "W1_swing-pirate__", "drop": "Park_drop-static_"}
INSTALL_SCALE = {"carousel": 1.72, "pirate": 2.12, "drop": 1.28}
DROP_RUN_SCALE = 1.16


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def smooth(lo, hi, value):
    t = np.clip((value - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def reshape(ride, points):
    """Deform structural local coordinates in glTF (+Y up), preserving passenger space."""
    out = points.copy()
    x, y, z = points.T
    if ride == "carousel":
        eave = smooth(3.95, 5.05, y)
        spread = 1 + 0.14979133722595406 * eave * smooth(4.95, 6.65, np.hypot(x, z))
        out[:, 0] *= spread
        out[:, 2] *= spread
        out[:, 1] += .145 * np.maximum(0, y - .8872093) * eave
    elif ride == "pirate":
        # Only stretch the unoccupied ends of the original hull. The central
        # seat bank, lap bars, swing bearing and deck-height attach points stay rigid.
        bow = np.maximum(0, np.abs(x) - 3.05)
        out[:, 0] += np.sign(x) * .22849964409890305 * bow ** 2
    else:
        out[:, 1] += .16 * np.maximum(0, y - 4.0625)
    return out


def reshape_normals(ride, points, normals):
    # The inverse transpose follows the changing flare angle and tower slope.
    columns = []
    for direction in np.eye(3) * .0001:
        columns.append((reshape(ride, points + direction) - reshape(ride, points - direction)) / .0002)
    jacobian = np.stack(columns, axis=1)
    result = np.linalg.solve(jacobian, normals[..., None]).squeeze(-1)
    return result / np.maximum(1e-12, np.linalg.norm(result, axis=1, keepdims=True))


def swizzle(points, to_blender):
    result = points[:, [0, 2, 1]].copy()
    result[:, 1 if to_blender else 2] *= -1
    return result


def write_blend(ride):
    # Work from the real per-part artist scene (hundreds of named components),
    # while keeping that earlier master immutable. Retain all unmodified modifiers.
    production = ROOT / "assets/production/world-v1"
    master = production / ("drop-tower-main/editable.blend" if ride == "drop" else "common/rides-editable.blend")
    bpy.ops.wm.open_mainfile(filepath=str(master))
    if ride == "drop":
        roots = [bpy.data.objects["expanded-drop-static"], bpy.data.objects["expanded-drop-carriage"]]
        anchor = roots[0]
    else:
        roots = [bpy.data.objects["ride-" + ride]]
        anchor = bpy.data.objects[{"carousel": "rotor-carousel", "pirate": "swing-pirate"}[ride]]
    keep = {obj for root in roots for obj in [root, *root.children_recursive]}
    bpy.data.batch_remove([obj for obj in bpy.data.objects if obj not in keep])
    scene = bpy.context.scene
    scene.frame_set(1)
    graph = bpy.context.evaluated_depsgraph_get()
    structural = ([*anchor.children, *bpy.data.objects["hull-pirate"].children]
                  if ride == "pirate" else anchor.children)
    for obj in structural:
        if obj.type != 'MESH':
            continue
        evaluated = obj.evaluated_get(graph)
        mesh = evaluated.to_mesh(preserve_all_data_layers=True, depsgraph=graph)
        vertices = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
        mesh.vertices.foreach_get("co", vertices)
        local = vertices.reshape(-1, 3).astype(float)
        matrix = np.asarray(anchor.matrix_world.inverted() @ obj.matrix_world)
        linear, origin = matrix[:3, :3], matrix[:3, 3]
        points = swizzle(local @ linear.T + origin, False)
        deformed = reshape(ride, points)
        if np.array_equal(points, deformed):
            evaluated.to_mesh_clear()
            continue
        corner_vertices = np.empty(len(mesh.loops), dtype=np.int32)
        mesh.loops.foreach_get("vertex_index", corner_vertices)
        corner_normals = np.empty(len(mesh.loops) * 3, dtype=np.float32)
        mesh.corner_normals.foreach_get("vector", corner_normals)
        normals = swizzle(corner_normals.reshape(-1, 3).astype(float) @ np.linalg.inv(linear), False)
        changed_normals = reshape_normals(ride, points[corner_vertices], normals)
        local_normals = swizzle(changed_normals, True) @ linear
        lengths = np.maximum(1e-12, np.linalg.norm(local_normals, axis=1, keepdims=True))
        evaluated.to_mesh_clear()
        mesh = bpy.data.meshes.new_from_object(evaluated, preserve_all_data_layers=True, depsgraph=graph)
        mesh.name = obj.name + "-V5"
        obj.modifiers.clear()
        obj.data = mesh
        modified_local = (swizzle(deformed, True) - origin) @ np.linalg.inv(linear).T
        mesh.vertices.foreach_set("co", modified_local.astype(np.float32).ravel())
        mesh.update()
        mesh.normals_split_custom_set((local_normals / lengths).tolist())
    if ride == "drop":
        action = roots[1].animation_data.action
        for layer in action.layers:
            for strip in layer.strips:
                for channels in strip.channelbags:
                    curve = channels.fcurves.find("location", index=2)
                    if not curve:
                        continue
                    base = curve.keyframe_points[0].co.y
                    for key in curve.keyframe_points:
                        for control in [key.co, key.handle_left, key.handle_right]:
                            control.y = base + (control.y - base) * DROP_RUN_SCALE
                    curve.update()
    scene.render.fps = 24
    scene.frame_start = 1
    scene.frame_end = 721 if ride == "drop" else 1009
    scene.frame_set(1)
    # Open the file on the ride, including on the three legacy remote asset origins.
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                space = area.spaces.active
                space.region_3d.view_location = roots[0].location + Vector((0, 0, 12 if ride == 'drop' else 4))
                space.region_3d.view_distance = 55 if ride == 'drop' else 30
    bpy.data.orphans_purge(do_recursive=True)
    bpy.ops.file.pack_all()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(EDITABLE / (ride + ".blend")), compress=True)


def read_glb(path):
    data = path.read_bytes()
    json_size = struct.unpack_from("<I", data, 12)[0]
    return json.loads(data[20:20 + json_size]), bytearray(data[28 + json_size:])


def accessor(document, binary, index):
    entry = document["accessors"][index]
    view = document["bufferViews"][entry["bufferView"]]
    width = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[entry["type"]]
    dtype = {5126: "<f4", 5123: "<u2", 5125: "<u4"}[entry["componentType"]]
    cell = np.dtype(dtype).itemsize
    return np.ndarray((entry["count"], width), dtype=dtype, buffer=binary,
                      offset=view.get("byteOffset", 0) + entry.get("byteOffset", 0),
                      strides=(view.get("byteStride", width * cell), cell))


def update_bounds(entry, values):
    if 'min' in entry:
        entry['min'] = values.min(0).tolist()
    if 'max' in entry:
        entry['max'] = values.max(0).tolist()


def compress_carousel(uncompressed):
    # Stage the original project compressor in its expected relative layout.
    # It can never overwrite another published derivative or shared image here.
    with tempfile.TemporaryDirectory(prefix="park-west-meshopt-") as tmp:
        stage = Path(tmp)
        (stage / "tools").mkdir()
        (stage / "output").mkdir()
        raw = stage / "assets/world-v1/raw/carousel.glb"
        raw.parent.mkdir(parents=True)
        raw.write_bytes(uncompressed)
        manifest = {"assets": [{"id": "carousel", "url": "/assets/world-v1/raw/carousel.glb"}]}
        (stage / "world.json").write_text(json.dumps(manifest), encoding="utf-8")
        tool = stage / "tools/compress-world-v1-h-glb.py"
        shutil.copy2(ROOT / "tools" / tool.name, tool)
        subprocess.run([sys.executable, str(tool), "--world", "world.json", "--ids", "carousel",
                        "--revision", "ride-scale-v5", "--shared-images"], check=True)
        report = json.loads((stage / "output/world-v1-ride-scale-v5-compression.json").read_text(encoding="utf-8"))
        for image in report["externalTextures"]:
            assert digest(ROOT / image["url"].lstrip("/")) == image["sha256"], "Missing shared original image"
        return (stage / "assets/world-v1/ride-scale-v5/carousel.glb").read_bytes()


def write_glb(ride):
    # The Blender GLB importer welds UV/normal splits into loops. Project the same
    # authored deformation onto the source split vertices so animation clips, UVs,
    # packed textures, untouched passenger components and their names stay exact.
    doc, binary = read_glb(SOURCE / (ride + ".glb"))
    doc["scenes"][doc.get("scene", 0)].setdefault("extras", {})["rideScaleV5"] = True
    selected_points = []
    changed = 0
    min_area_delta = 0
    processed = set()
    for node in doc["nodes"]:
        if not node["name"].startswith(RIDES[ride]):
            continue
        assert "mesh" in node and not any(k in node for k in ["matrix", "rotation", "scale", "translation"])
        for primitive in doc["meshes"][node["mesh"]]["primitives"]:
            attrs = primitive["attributes"]
            assert attrs["POSITION"] not in processed
            processed.add(attrs["POSITION"])
            positions = accessor(doc, binary, attrs["POSITION"])
            original = positions.astype(float)
            result = reshape(ride, original)
            changed += np.any(original != result, axis=1).sum()
            if not np.array_equal(original, result):
                normals = accessor(doc, binary, attrs["NORMAL"])
                modified = np.any(original != result, axis=1)
                normals[modified] = reshape_normals(ride, original[modified], normals[modified].astype(float))
                positions[:] = result
                update_bounds(doc["accessors"][attrs["POSITION"]], positions)
                indices = accessor(doc, binary, primitive["indices"]).reshape(-1, 3)
                def zero_area(values):
                    a, b, c = values[indices].transpose(1, 0, 2)
                    return np.linalg.norm(np.cross(b - a, c - a), axis=1) < 1e-10
                old, new = zero_area(original), zero_area(positions.astype(float))
                min_area_delta += int(np.count_nonzero(~old & new))
            use = (original[:, 1] >= 5.08) if ride == "carousel" else np.ones(len(original), dtype=bool)
            selected_points.append(positions[use].copy())
    assert min_area_delta == 0, f"{ride}: new zero-area triangles"
    if ride == "drop":
        sampler = doc["animations"][0]["samplers"][0]
        assert sampler["interpolation"] == "LINEAR"
        values = accessor(doc, binary, sampler["output"])
        rest = float(values[0, 1])
        values[:, 1] = rest + (values[:, 1].astype(float) - rest) * DROP_RUN_SCALE
        update_bounds(doc["accessors"][sampler["output"]], values)
    packed = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    packed += b" " * (-len(packed) % 4)
    data = struct.pack("<4sII", b"glTF", 2, 28 + len(packed) + len(binary))
    data += struct.pack("<I4s", len(packed), b"JSON") + packed
    data += struct.pack("<I4s", len(binary), b"BIN\0") + bytes(binary)
    if ride == "carousel":
        data = compress_carousel(data)
    path = OUTPUT / (ride + ".glb")
    path.write_bytes(data)
    with (OUTPUT / (ride + ".glb.gz")).open("wb") as file:
        with gzip.GzipFile(filename="", mode="wb", fileobj=file, compresslevel=7, mtime=0) as gz:
            gz.write(data)
    points = np.concatenate(selected_points)
    axis = 1 if ride == "drop" else 0
    print("WEST", ride, "changed_vertices", int(changed), "feature_m",
          float(points[:, axis].max() - points[:, axis].min()) * INSTALL_SCALE[ride],
          "runtime_sha256", digest(path))


def drop_layout():
    original = json.loads((SOURCE / "drop.layout.json").read_text(encoding="utf-8"))
    drop = original["rides"]["drop"]
    path = OUTPUT / "drop.glb"
    url = "/assets/world-v1/ride-scale-v5/drop.glb"
    sha = digest(path)
    shaft = next(c for c in drop["staticColliders"] if c["id"] == "ride:drop:tower-shaft")
    shaft["maxY"] += .16 * max(0, shaft["maxY"] - drop["position"]["y"] - 4.0625)
    track = dict(drop["seatVerticalTrack"])
    track["offsets"] = [round(offset * DROP_RUN_SCALE, 8) for offset in track["offsets"]]
    out = {"schemaVersion": 1, "asset": {**original["asset"], "url": url, "bytes": path.stat().st_size, "sha256": sha},
           "rides": {"drop": {"path": url.lstrip("/"), "sha256": sha, "seatVerticalTrack": track,
                              "staticColliders": drop["staticColliders"]}}}
    (OUTPUT / "drop.layout.json").write_text(json.dumps(out, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    OUTPUT.mkdir(exist_ok=True, parents=True)
    EDITABLE.mkdir(exist_ok=True, parents=True)
    for ride_id in RIDES:
        write_blend(ride_id)
        write_glb(ride_id)
    drop_layout()
