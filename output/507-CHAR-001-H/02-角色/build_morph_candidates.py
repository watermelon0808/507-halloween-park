"""Compose Stage B/C polish with Stage D native morphs on exact Stage A neutral GLBs."""

import json
from pathlib import Path
import struct
import sys

import bpy


HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from character_morphs import ORIGINAL, apply_character_morphs, binding_reference, morph_manifest


def export_candidate(destination):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in bpy.context.scene.objects:
        has_skin = obj.type == "MESH" and any(modifier.type == "ARMATURE" for modifier in obj.modifiers)
        if obj.type == "ARMATURE" or has_skin:
            obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(destination), export_format="GLB", use_selection=True,
        export_yup=True, export_apply=False, export_skins=True,
        export_morph=True, export_morph_normal=True, export_animations=False,
        export_cameras=False, export_lights=False,
    )


def verify_export(path, proof):
    with path.open("rb") as source:
        source.seek(12)
        size, identifier = struct.unpack("<II", source.read(8))
        assert identifier == 0x4E4F534A
        data = json.loads(source.read(size))
    meshes = {mesh["name"]: mesh for mesh in data["meshes"]}
    names = {name for mesh in meshes.values() for name in mesh.get("extras", {}).get("targetNames", [])}
    missing = set(proof["targets"]) - names
    assert not missing, f"Missing GLB morph keys: {sorted(missing)}"
    assert {"ChinWidth", "WaistGirth"} <= names
    assert not data.get("extensionsRequired")
    indices = data["accessors"]
    return {"file": path.name, "bytes": path.stat().st_size,
            "skinJoints": [len(skin["joints"]) for skin in data["skins"]],
            "triangles": sum(indices[primitive["indices"]]["count"] // 3
                             for mesh in meshes.values() for primitive in mesh["primitives"]),
            "morphs": sorted(names), "materials": len(data["materials"])}


def build(variant, preview):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(ORIGINAL / (variant + ".glb")))
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and obj.data.shape_keys:
            for key in list(obj.data.shape_keys.key_blocks)[1:]:
                key.value = 0
    reference = binding_reference(variant)
    art = None
    if not preview:
        from artist_polish import apply_artist_polish
        art = apply_artist_polish(variant)
    proof = apply_character_morphs(variant, reference)
    proof["art"] = art
    out = HERE / ("d-technical" if preview else "")
    out.mkdir(exist_ok=True)
    bpy.context.scene["character_stage"] = "507-CHAR-001-D technical authoring" if preview else "507-CHAR-001-H candidate"
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(out / (variant + ".blend")), compress=True)
    path = out / (variant + ".glb")
    export_candidate(path)
    proof["export"] = verify_export(path, proof)
    return proof


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    preview = "--technical-only" in argv
    (HERE / "controls.json").write_text(json.dumps(morph_manifest(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if "--manifest-only" not in argv:
        variants = [arg for arg in argv if arg in {"male", "female"}] or ["male", "female"]
        for variant in variants:
            report = build(variant, preview)
            output_folder = HERE / ("d-technical" if preview else "")
            path = output_folder / (variant + "-morph-report.json")
            path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
