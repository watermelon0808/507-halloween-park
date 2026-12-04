"""Build a main-park photo prop with Blender. Run in background mode, passing figure or sofa after --."""
import hashlib
import json
import math
import struct
import sys
import tempfile
from pathlib import Path

import bpy


ROOT = Path(__file__).resolve().parents[1]
TARGET = {"figure": 135000, "sofa": 105000}


def unpack(path):
    data = path.read_bytes()
    length, = struct.unpack_from("<I", data, 12)
    return json.loads(data[20:20 + length]), data[28 + length:]


def combine_geometry_and_atlas(original, source_bin, reduced, reduced_bin):
    # The source already contains one UV atlas and one PBR material per prop.
    # Copy its original encoded images, sampling and material instead of re-encoding.
    doc = reduced
    doc["asset"].setdefault("extras", {})["sourceGenerator"] = original["asset"]["generator"]
    binary = bytearray(reduced_bin[:doc["buffers"][0]["byteLength"]])
    for key in ("images", "textures", "materials", "samplers"):
        if key in original:
            doc[key] = original[key]
    for image in doc["images"]:
        view = original["bufferViews"][image["bufferView"]]
        start = view.get("byteOffset", 0)
        binary.extend(bytes(-len(binary) % 4))
        image["bufferView"] = len(doc["bufferViews"])
        doc["bufferViews"].append({"buffer": 0, "byteOffset": len(binary), "byteLength": view["byteLength"]})
        binary.extend(source_bin[start:start + view["byteLength"]])
    for mesh in doc["meshes"]:
        for primitive in mesh["primitives"]:
            assert {"POSITION", "NORMAL", "TEXCOORD_0"} <= primitive["attributes"].keys()
            primitive["material"] = 0
    doc["buffers"] = [{"byteLength": len(binary)}]
    encoded = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode()
    encoded += b" " * (-len(encoded) % 4)
    binary.extend(bytes(-len(binary) % 4))
    return (struct.pack("<4sII", b"glTF", 2, 28 + len(encoded) + len(binary)) +
            struct.pack("<I4s", len(encoded), b"JSON") + encoded +
            struct.pack("<I4s", len(binary), b"BIN\0") + binary)


def repair_collapsed_uvs(mesh):
    """Keep subpixel island tips sampleable after collapsing the source triangles."""
    uv = mesh.uv_layers.active.data
    for face in mesh.polygons:
        a, b, c = [uv[index] for index in face.loop_indices]
        p, q, r = a.uv, b.uv, c.uv
        area = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
        if abs(area) > 2e-12:
            continue
        a, b, c = max(((a, b, c), (b, c, a), (c, a, b)),
                      key=lambda triplet: (triplet[0].uv - triplet[1].uv).length_squared)
        dx, dy = b.uv.x - a.uv.x, b.uv.y - a.uv.y
        length = math.hypot(dx, dy)
        if length < 2e-5:
            u, v = a.uv.x, a.uv.y
            b.uv = (u + math.copysign(2e-5, .5 - u), v)
            c.uv = (u, v + math.copysign(2e-5, .5 - v))
        else:
            sign = -1 if area < 0 else 1
            c.uv.x -= sign * dy / length * 2e-5
            c.uv.y += sign * dx / length * 2e-5


def build(kind):
    source = ROOT / "assets" / "world-v1" / ("user-photo-" + kind + ".glb")
    directory = ROOT / "assets" / "world-v1" / "photo-props-main"
    directory.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source), merge_vertices=True)
    mesh, = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.context.view_layer.objects.active = mesh
    mesh.select_set(True)
    modifier = mesh.modifiers.new("Photo booth silhouette", "DECIMATE")
    modifier.ratio = TARGET[kind] / len(mesh.data.polygons)
    modifier.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    mesh.data.validate(clean_customdata=False)
    repair_collapsed_uvs(mesh.data)
    with tempfile.TemporaryDirectory() as scratch:
        geometry = Path(scratch) / "geometry.glb"
        bpy.ops.export_scene.gltf(filepath=str(geometry), export_format="GLB", use_selection=True,
                                  export_materials="NONE", export_normals=True, export_texcoords=True,
                                  export_animations=False, export_cameras=False, export_lights=False)
        reduced, reduced_bin = unpack(geometry)
        original, source_bin = unpack(source)
        payload = combine_geometry_and_atlas(original, source_bin, reduced, reduced_bin)
    target = directory / (kind + ".glb")
    target.write_bytes(payload)
    record = {"asset": {"id": "user-photo-" + kind,
                        "url": "/assets/world-v1/photo-props-main/" + target.name,
                        "kind": "user-photo", "bytes": len(payload),
                        "sha256": hashlib.sha256(payload).hexdigest()}}
    (directory / (kind + ".json")).write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    print("PHOTO_LOD_BUILT", kind, len(mesh.data.polygons), len(payload), flush=True)


if __name__ == "__main__":
    build(sys.argv[sys.argv.index("--") + 1])
