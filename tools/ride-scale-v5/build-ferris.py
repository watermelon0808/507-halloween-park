"""Build the versioned Ferris GLB, preserving the original clips, rigid cabins and texture payloads.

Run with Blender in background mode. The artist file contains the same meshes,
materials, hierarchy and actions as the packed asset. No legacy files are edited.
"""
from pathlib import Path
import gzip
import hashlib
import json
import math
import struct
import sys

import bpy
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
from ferris_fittings import finished_geometry, material_islands


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "assets/world-v1/ride-scale-v5"
AUTHOR = ROOT / "assets/production/world-v1/ride-scale-v5"
RADIAL = 1.25
HINGE_RADIUS = 12.5
HUB = 17.0
DECK = 3.11999989
LIFT = (RADIAL - 1) * HINGE_RADIUS


def build():
    original = (ROOT / "assets/world-v1/rides/ferris.glb").read_bytes()
    size = struct.unpack_from("<I", original, 12)[0]
    doc = json.loads(original[20:20+size])
    assert original[24+size:28+size] == b"BIN\x00"
    payload = bytearray(original[28+size:])
    nodes = {node["name"]: node for node in doc["nodes"]}

    def stream(index):
        accessor = doc["accessors"][index]
        view = doc["bufferViews"][accessor["bufferView"]]
        assert accessor["componentType"] == 5126 and accessor["type"] == "VEC3"
        stride = view.get("byteStride", 12)
        return np.ndarray((accessor["count"], 3), dtype="<f4", buffer=payload,
                          offset=view.get("byteOffset", 0) + accessor.get("byteOffset", 0),
                          strides=(stride, 4))

    changed_meshes = 0
    maximum_radius = 0.0
    for name, node in nodes.items():
        radial = name.startswith("W1_rotor__")
        support = name in ("W1_ride-ferris__E2_bronze", "W1_ride-ferris__E2_iron")
        if not (radial or support):
            continue
        assert not any(prop in node for prop in ("matrix", "scale", "rotation", "translation"))
        for part in doc["meshes"][node["mesh"]]["primitives"]:
            attributes = part["attributes"]
            assert set(attributes) == {"POSITION", "NORMAL", "TEXCOORD_0"}
            points, normals = stream(attributes["POSITION"]), stream(attributes["NORMAL"])
            if radial:
                points[:, :2] *= RADIAL
                normals[:, :2] /= RADIAL
                maximum_radius = max(maximum_radius, float(np.hypot(points[:, 0], points[:, 1]).max()))
                node.setdefault("extras", {})["radialScaleV5"] = RADIAL
            else:
                height = points[:, 1].copy()
                idx = doc["accessors"][part["indices"]]
                iv = doc["bufferViews"][idx["bufferView"]]
                faces = np.frombuffer(payload, dtype={5123:"<u2",5125:"<u4"}[idx["componentType"]],
                                    count=idx["count"], offset=iv["byteOffset"]).reshape(-1,3)
                for group in material_islands(points,faces):
                    heights = height[group]
                    if heights.max() < 6:
                        continue  # Station posts, finials and anchor shoes are fixed to the deck.
                    if heights.min() > HUB-1:
                        points[group,1] += LIFT
                    else:
                        points[group,1] += np.clip((heights-DECK)/(HUB-DECK),0,1)*LIFT
                        normals[group[(heights>DECK)&(heights<HUB)],1] /= (1+LIFT/(HUB-DECK))
            normals[:] /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)
            acc = doc["accessors"][attributes["POSITION"]]
            acc.update(min=points.min(axis=0).tolist(), max=points.max(axis=0).tolist())
        changed_meshes += 1
    assert changed_meshes == 5
    assert abs(maximum_radius * 2 * 2.75 - 87.04) < .01
    for index in range(8):
        hinge = nodes[f"cabin_pivot-ferris-{index:02}"]
        hinge["translation"][:2] = [x*RADIAL for x in hinge["translation"][:2]]
    nodes["rotor"]["translation"][1] += LIFT
    nodes["ride-ferris"]["extras"].update(wheel_radius=HINGE_RADIUS*RADIAL, axle_height=HUB+LIFT,
                                         authoring_stage="ride-scale-v5", radial_scale=RADIAL)
    assert all(c["target"]["path"] == "rotation" for a in doc["animations"] for c in a["channels"])
    payload, finish_counts = finished_geometry(doc, payload)
    print("FERRIS V5 workshop", dict(finish_counts))
    metadata = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode()
    metadata += b" " * (-len(metadata) % 4)
    encoded = (struct.pack("<4sII", b"glTF", 2, 28+len(metadata)+len(payload)) +
               struct.pack("<I4s", len(metadata), b"JSON") + metadata +
               struct.pack("<I4s", len(payload), b"BIN\x00") + payload)
    OUT.mkdir(parents=True, exist_ok=True)
    AUTHOR.mkdir(parents=True, exist_ok=True)
    file = OUT / "ferris.glb"
    file.write_bytes(encoded)
    (OUT / "ferris.glb.gz").write_bytes(gzip.compress(encoded, compresslevel=9, mtime=0))
    digest = hashlib.sha256(encoded).hexdigest()
    relative = file.relative_to(ROOT).as_posix()
    entry = {"id":"ride-ferris", "kind":"ride", "url":"/"+relative, "sha256":digest, "bytes":len(encoded)}
    config = {"schemaVersion":1, "asset":entry, "rides":{"ferris":{"path":relative,"sha256":digest,
              "radialScaleV5":RADIAL,"sourceHingeRadius":HINGE_RADIUS,"radialInstallScale":2.75}}}
    (OUT / "ferris.layout.json").write_text(json.dumps(config,indent=2)+"\n", encoding="utf8")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(file), import_pack_images=True)
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end, scene.render.fps = 0, 1008, 24
    scene.unit_settings.system = "METRIC"
    scene["runtime_installation_scale"] = 2.75
    scene["installed_rim_diameter_m"] = maximum_radius * 5.5
    scene.frame_set(0)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(AUTHOR/"ferris.blend"),compress=True)
    print(f"V5 Ferris {len(encoded)} bytes SHA256 {digest}, installed rim diameter {maximum_radius*5.5:.6f} m")


build()
