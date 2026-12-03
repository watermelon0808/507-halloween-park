"""Re-import the shipped GLB, measure actual vertex motion and record calibrated comparison frames."""

import json
from pathlib import Path
import sys

import bpy
from mathutils import Vector
import numpy as np


HERE = Path(__file__).resolve().parent
SCREENSHOTS = HERE.parent / "05-实测" / "形态"
SCREENSHOTS.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(HERE))
from character_morphs import coords_in_world, mesh_points


def set_keys(meshes, values):
    for obj in meshes:
        if obj.data.shape_keys:
            for key in list(obj.data.shape_keys.key_blocks)[1:]:
                key.value = values.get(key.name, 0)
    bpy.context.view_layer.update()


def coordinates(meshes):
    graph = bpy.context.evaluated_depsgraph_get()
    return {obj.name: coords_in_world(obj.evaluated_get(graph),
                                      mesh_points(obj.evaluated_get(graph).data.vertices))
            for obj in meshes}


def combined(preset):
    return {f"shape_{name}_{'plus' if value > 0 else 'minus'}": abs(value)
            for name, value in preset.items()}


def camera_toward(camera, target):
    camera.rotation_euler = (Vector(target) - camera.location).to_track_quat("-Z", "Y").to_euler()


def set_studio():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.view_settings.view_transform = "AgX"
    scene.render.resolution_x = 760
    scene.render.resolution_y = 890
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    world = bpy.data.worlds.new("Neutral indoor")
    world.use_nodes = True
    node = world.node_tree.nodes["Background"]
    node.inputs["Color"].default_value = (.19, .22, .26, 1)
    node.inputs["Strength"].default_value = .52
    scene.world = world
    settings = [(320, 2.0, (1.3, -3., 2.6)), (170, 2.85, (-1.7, -2.0, 2.0)), (230, 1.7, (.2, 1.5, 2.6))]
    for i, (watt, size, position) in enumerate(settings):
        lamp = bpy.data.lights.new("Studio softbox " + str(i + 1), type="AREA")
        lamp.energy = watt
        lamp.shape = "DISK"
        lamp.size = size
        obj = bpy.data.objects.new(lamp.name, lamp)
        bpy.context.collection.objects.link(obj)
        obj.location = position
        camera_toward(obj, (0, 0, 1))
    camera_data = bpy.data.cameras.new("Fixed comparison camera")
    camera_data.type = "ORTHO"
    camera = bpy.data.objects.new(camera_data.name, camera_data)
    bpy.context.collection.objects.link(camera)
    scene.camera = camera
    return scene, camera


def render(scene, camera, target, scale, variant, name):
    camera.location = (target[0] + .35, target[1] - 4, target[2] + .03)
    camera.data.ortho_scale = scale
    camera_toward(camera, target)
    scene.render.filepath = str(SCREENSHOTS / f"{variant}-{name}.png")
    bpy.ops.render.render(write_still=True)
    return Path(scene.render.filepath).name


def test_variant(variant, manifest):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(HERE / (variant + ".glb")))
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"
              and any(mod.type == "ARMATURE" for mod in obj.modifiers)]
    baseline = coordinates(meshes)
    all_targets = [control[field] for control in manifest["controls"] for field in ("positive", "negative")]
    all_targets.extend(manifest["expressionTargets"])
    mesh_result = {}
    shoe = next(obj for obj in meshes if obj.name.startswith("Clothes shoes"))
    clothes = next(obj for obj in meshes if obj.name.startswith("Clothes " + variant))
    body = next(obj for obj in meshes if obj.name.endswith(" body"))
    shoe_z = baseline[shoe.name][:, 2].min()
    height = baseline[body.name][:, 2].max()
    scene, camera = set_studio()
    for target in all_targets:
        set_keys(meshes, {target: 1})
        now = coordinates(meshes)
        displacements = {name: float(np.linalg.norm(part - baseline[name], axis=1).max())
                         for name, part in now.items()}
        assert max(displacements.values()) > .0005, (variant, target, displacements)
        if target.startswith(("shape_height_", "shape_legLength_", "shape_weight_")):
            assert displacements[clothes.name] > .001
        if target.startswith(("shape_height_", "shape_legLength_")):
            assert abs(now[shoe.name][:, 2].min() - shoe_z) < .001
        mesh_result[target] = {"maximumVertexMotionMetres": displacements,
                               "groundDriftMetres": float(now[shoe.name][:, 2].min() - shoe_z),
                               "headHeightChangeMetres": float(now[body.name][:, 2].max() - height)}
    set_keys(meshes, {})
    head_height = float(height)
    one_lower = {"height": -.8, "weight": .65, "hips": .45, "thighs": .45, "legLength": -.35}
    one_taller = {"height": .8, "weight": -.55, "shoulders": .46, "calves": -.38, "legLength": .35}
    face = {"headWidth": .45, "eyeSpacing": -.55, "noseWidth": -.55, "eyeSize": .68, "jawWidth": -.62,
            "mouthWidth": .25, "noseLength": .55, "ears": -.32}
    stills = {}
    body_target = (0, 0, head_height / 2)
    portrait_target = (0, -.10, head_height - .109)
    for name, values, target, scale in (
        ("body-neutral", {}, body_target, head_height + .26),
        ("body-smaller-fuller", combined(one_lower), body_target, head_height + .26),
        ("body-taller-leaner", combined(one_taller), body_target, head_height + .26),
        ("face-neutral", {}, portrait_target, .30),
        ("face-combined", combined(face), portrait_target, .30),
        ("face-blink", {"expr_blink_l": 1, "expr_blink_r": 1}, portrait_target, .30),
        ("face-smile", {"expr_smile": 1}, portrait_target, .30),
    ):
        set_keys(meshes, values)
        stills[name] = render(scene, camera, target, scale, variant, name)
    set_keys(meshes, {})
    reset = coordinates(meshes)
    neutral_drift = max(float(np.linalg.norm(reset[name] - baseline[name], axis=1).max()) for name in baseline)
    assert neutral_drift < 1e-6
    return {"variant": variant, "meshesMeasured": list(baseline), "nativeTargetChecks": mesh_result,
            "resetDriftMetres": neutral_drift, "controlledPictures": stills,
            "bodyPresetSettings": {"smallerFuller": one_lower, "tallerLeaner": one_taller},
            "facePreset": face}


if __name__ == "__main__":
    controls = json.loads((HERE / "controls.json").read_text(encoding="utf-8"))
    proof = [test_variant(variant, controls) for variant in ("male", "female")]
    path = SCREENSHOTS / "morph-qa.json"
    path.write_text(json.dumps(proof, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
