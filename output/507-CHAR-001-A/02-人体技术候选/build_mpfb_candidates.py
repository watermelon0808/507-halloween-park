"""Stage A technical proof. Run with Blender 5.2.2 and the isolated MPFB 2.0.18 profile."""
from array import array
import hashlib
import json
from pathlib import Path
import sys

import bpy


DESTINATION = Path(__file__).resolve().parent
PROFILE_ROOT = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
ADDON = "bl_ext.user_default.mpfb"
PROFILES = {
    "male": {"gender": .99, "age": .53, "muscle": .56, "weight": .48, "proportions": .52, "height": .57,
             "skin": "young_asian_male", "clothes": "male_casualsuit01", "hair": "short01"},
    "female": {"gender": .01, "age": .52, "muscle": .48, "weight": .47, "proportions": .52, "height": .49,
               "skin": "young_asian_female", "clothes": "female_casualsuit01", "hair": "ponytail01"},
}
MORPHS = {
    "ChinWidth": "chin/chin-width-incr.target.gz",
    "WaistGirth": "torso/measure-waist-circ-incr.target.gz",
}


def focus(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def coordinates(points):
    data = array("f", [0]) * (len(points) * 3)
    points.foreach_get("co", data)
    return data


def rebuild_keys_for_export(obj, deltas):
    focus(obj)
    if obj.data.shape_keys:
        bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    setup = coordinates(obj.data.vertices)
    basis = obj.shape_key_add(name="Basis", from_mix=False)
    basis.data.foreach_set("co", setup)
    for name, delta in deltas.items():
        key = obj.shape_key_add(name=name, from_mix=False)
        key.data.foreach_set("co", [rest + value for rest, value in zip(setup, delta)])
        key.slider_max = 1


def remove_hidden_for_export(body):
    masked = [mod for mod in body.modifiers if mod.type == "MASK"]
    groups = [(body.vertex_groups[mod.vertex_group].index, mod.invert_vertex_group, mod.threshold)
              for mod in masked]
    focus(body)
    bpy.context.tool_settings.mesh_select_mode = (True, False, False)
    for vertex in body.data.vertices:
        weights = {group.group: group.weight for group in vertex.groups}
        vertex.select = not all((weights.get(index, 0) > threshold) != invert
                                for index, invert, threshold in groups)
    for mod in masked:
        body.modifiers.remove(mod)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.delete(type="VERT")
    bpy.ops.object.mode_set(mode="OBJECT")


def set_web_alpha(obj, cutoff=None):
    for material in obj.data.materials:
        if not material or not material.use_nodes:
            continue
        tree = material.node_tree
        shader = next(node for node in tree.nodes if node.type == "BSDF_PRINCIPLED")
        alpha = shader.inputs["Alpha"]
        sources = [link.from_socket for link in alpha.links]
        for link in list(alpha.links):
            tree.links.remove(link)
        alpha.default_value = 1
        material.surface_render_method = "DITHERED"
        if cutoff is not None and sources:
            threshold = tree.nodes.new("ShaderNodeMath")
            threshold.operation = "GREATER_THAN"
            threshold.inputs[1].default_value = cutoff
            tree.links.new(sources[0], threshold.inputs[0])
            tree.links.new(threshold.outputs[0], alpha)


def fit_shoes_under_trousers(shoes, rig):
    # The stock shoe asset includes a tall sock tube. In this neutral review
    # outfit it sits under the trousers, where its upper loop would intersect.
    focus(shoes)
    bpy.context.tool_settings.mesh_select_mode = (True, False, False)
    for vertex in shoes.data.vertices:
        vertex.select = vertex.co.z > .115
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.delete(type="VERT")
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()
    sole = min((shoes.matrix_world @ vertex.co).z for vertex in shoes.data.vertices)
    rig.location.z -= sole
    bpy.context.view_layer.update()


def remove_unused_morphs(obj):
    keys = obj.data.shape_keys.key_blocks
    basis = coordinates(keys[0].data)
    for key in list(keys)[1:]:
        delta = max(abs(rest - moved) for rest, moved in zip(basis, coordinates(key.data)))
        if delta < 1e-5:
            obj.shape_key_remove(key)


def file_info(file):
    return {"file": file.name, "bytes": file.stat().st_size,
            "sha256": hashlib.sha256(file.read_bytes()).hexdigest()}


def mesh_info(obj, rig):
    mesh = obj.data
    mesh.calc_loop_triangles()
    skin_groups = {group.index for group in obj.vertex_groups if group.name in rig.data.bones}
    influences = [sum(g.group in skin_groups and g.weight > 1e-5 for g in vert.groups) for vert in mesh.vertices]
    return {"name": obj.name, "vertices": len(mesh.vertices), "polygons": len(mesh.polygons),
            "triangles": len(mesh.loop_triangles), "uvLayers": len(mesh.uv_layers),
            "maxBoneInfluences": max(influences, default=0),
            "unweightedVertices": sum(not count for count in influences),
            "materials": [mat.name for mat in mesh.materials if mat]}


def gltf_info(file):
    raw = file.read_bytes()
    length = int.from_bytes(raw[12:16], "little")
    data = json.loads(raw[20:20 + length])
    accessor = data["accessors"]
    meshes = []
    for mesh in data["meshes"]:
        pieces = mesh["primitives"]
        meshes.append({"name": mesh["name"],
                       "vertices": sum(accessor[p["attributes"]["POSITION"]]["count"] for p in pieces),
                       "triangles": sum(accessor[p["indices"]]["count"] // 3 for p in pieces),
                       "targetNames": mesh.get("extras", {}).get("targetNames", []),
                       "skinned": all("JOINTS_0" in p["attributes"] for p in pieces)})
    return {"meshes": meshes, "skinJoints": [len(skin["joints"]) for skin in data.get("skins", [])],
            "textures": len(data.get("textures", [])), "materials": len(data.get("materials", [])),
            "extensionsUsed": data.get("extensionsUsed", []), "extensionsRequired": data.get("extensionsRequired", [])}


def build(name, profile):
    from bl_ext.user_default.mpfb.services import ClothesService, HumanService, LocationService, TargetService
    from bl_ext.user_default.mpfb.entities.clothes.mhclo import Mhclo

    for obj in list(bpy.context.scene.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1
    scene["character_stage"] = "507-CHAR-001-A"
    scene["asset_license"] = "MakeHuman system data and assets CC0-1.0"
    human_properties = TargetService.get_default_macro_info_dict()
    human_properties.update({key: val for key, val in profile.items() if isinstance(val, (int, float))})
    human_properties["race"] = {"asian": .86, "caucasian": .11, "african": .03}
    body = HumanService.create_human(macro_detail_dict=human_properties)
    body.name = name.title() + " body"
    body["stage_a_role"] = "MPFB stable base mesh with native morphs and clothing masks"
    rig = HumanService.add_builtin_rig(body, "game_engine")
    rig.name = name.title() + " game-engine rig"
    rig.show_in_front = False
    data_root = Path(LocationService.get_user_data())
    targets = Path(LocationService.get_mpfb_data("targets"))
    skin = data_root / "skins" / profile["skin"] / (profile["skin"] + ".mhmat")
    HumanService.set_character_skin(str(skin), body, skin_type="GAMEENGINE", material_instances=False)
    set_web_alpha(body)
    source_paths = []
    for folder, asset, asset_type in (
        ("eyes", "low-poly", "Eyes"), ("eyebrows", "eyebrow004", "Eyebrows"),
        ("eyelashes", "eyelashes02", "Eyelashes"), ("hair", profile["hair"], "Hair"),
        ("clothes", profile["clothes"], "Clothes"), ("clothes", "shoes02", "Clothes"),
    ):
        path = data_root / folder / asset / (asset + ".mhclo")
        part = HumanService.add_mhclo_asset(str(path), body, asset_type=asset_type,
                                           subdiv_levels=0, material_type="MAKESKIN")
        part.name = asset_type + " " + asset
        cutoff = {"Hair": .32, "Eyebrows": .39, "Eyelashes": .46}.get(asset_type)
        set_web_alpha(part, cutoff)
        if asset == "shoes02":
            fit_shoes_under_trousers(part, rig)
        source_paths.append((part, path))

    shape_deltas = {}
    clothes_deltas = {}
    for key, source in MORPHS.items():
        native = TargetService.load_target(body, str(targets / source), name=key)
        baseline = coordinates(native.relative_key.data)
        shape = coordinates(native.data)
        shape_deltas[key] = [test - rest for test, rest in zip(shape, baseline)]
        native.slider_max = 1
        if key != "WaistGirth":
            continue
        part, path = next((part, path) for part, path in source_paths if profile["clothes"] in part.name)
        neutral = coordinates(part.data.vertices)
        native.value = 1
        reference = Mhclo()
        reference.load(str(path))
        reference.clothes = part
        ClothesService.fit_clothes_to_human(part, body, reference, set_parent=False)
        fitted = coordinates(part.data.vertices)
        native.value = 0
        part.data.vertices.foreach_set("co", neutral)
        part.data.update()
        clothes_deltas[part.name] = {key: [test - rest for test, rest in zip(fitted, neutral)]}
        rebuild_keys_for_export(part, clothes_deltas[part.name])
        # Native keys are reviewable and the same named morph is on body and garment.

    focus(body)
    bpy.ops.file.pack_all()
    blender_file = DESTINATION / (name + ".blend")
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(blender_file))
    source_meshes = [mesh_info(obj, rig) for obj in bpy.context.scene.objects if obj.type == "MESH"]

    # Keep the editable upstream macro keys and helpers in the master. Bake
    # the chosen adult neutral shape and preserve only the verified proof keys
    # in the web derivative, cutting mask-hidden body vertices in edit mode.
    for key in MORPHS:
        body.data.shape_keys.key_blocks[key].value = 0
    rebuild_keys_for_export(body, shape_deltas)
    remove_hidden_for_export(body)
    remove_unused_morphs(body)
    bpy.ops.object.select_all(action="SELECT")
    glb_file = DESTINATION / (name + ".glb")
    bpy.ops.export_scene.gltf(filepath=str(glb_file), export_format="GLB", export_yup=True,
                             export_apply=False, export_animations=False, export_skins=True,
                             export_morph=True, export_morph_normal=True,
                             export_cameras=False, export_lights=False, use_selection=True,
                             export_draco_mesh_compression_enable=False)
    return {"variant": name, "adultProfile": human_properties,
            "blender": file_info(blender_file), "web": file_info(glb_file),
            "rig": {"type": "MakeHuman Game engine", "bones": [bone.name for bone in rig.data.bones]},
            "blenderMeshStats": source_meshes, "glbContents": gltf_info(glb_file),
            "selectedAssets": [str(skin.relative_to(data_root))] + [str(path.relative_to(data_root)) for _, path in source_paths],
            "morphSources": MORPHS, "morphMaxDisplacement": {
                key: max(abs(value) for value in delta) for key, delta in shape_deltas.items()},
            "clothingMorph": {name: {key: max(abs(value) for value in delta) for key, delta in keys.items()}
                              for name, keys in clothes_deltas.items()}}


def main():
    bpy.ops.preferences.addon_enable(module=ADDON)
    from bl_ext.user_default.mpfb.services import LocationService

    pack = PROFILE_ROOT / "system-assets-cc0.zip"
    data = Path(LocationService.get_user_data())
    if not (data / "clothes/male_casualsuit02/male_casualsuit02.mhclo").is_file():
        bpy.ops.mpfb.load_pack(filepath=str(pack))
    report = {
        "authoringTool": bpy.app.version_string,
        "MPFB": "2.0.18", "extension": file_info(PROFILE_ROOT / "mpfb-2.0.18.zip"),
        "systemAssets": file_info(pack), "outputAxis": {"up": "+Y", "front": "+Z", "units": "metres"},
        "candidates": [build(name, profile) for name, profile in PROFILES.items()],
    }
    (DESTINATION / "candidate-report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf8")


if __name__ == "__main__":
    main()
