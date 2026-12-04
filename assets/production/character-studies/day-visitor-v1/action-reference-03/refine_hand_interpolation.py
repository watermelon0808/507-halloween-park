"""Insert denser collision-checked controls only around fast contact transitions."""
import json
from pathlib import Path
import runpy

import bpy


HERE = Path(__file__).resolve().parent
AUTHOR = runpy.run_path(str(HERE / "build_hand_clearance.py"))
GripGeometry = AUTHOR["GripGeometry"]
select_action, at_frame = AUTHOR["set_action"], AUTHOR["at_frame"]
write_keys = AUTHOR["sample_keys"]
WINDOWS = {
    "mount": ((.23, .285), (.67, .735)),
    "land": ((.315, .358), (.74, .81)),
}
SUBFRAMES = 16


def retained(i, count, windows):
    phase = i/count
    return i % 4 == 0 or any(low <= phase <= high for low, high in windows)


def refine(scene, rig, prop, geometry, name, windows):
    action = select_action(rig, prop, name)
    width = action.frame_range[1] - action.frame_range[0]
    start = action.frame_range[0]
    samples = round(width * SUBFRAMES)
    names = [bone for section in geometry.parts for bone in section["bones"]]
    keys, states = [], []
    for i in range(samples+1):
        if not retained(i, samples, windows):
            continue
        frame = start + i/SUBFRAMES
        at_frame(scene, frame)
        base = {bone: rig.pose.bones[bone].rotation_quaternion.copy() for bone in names}
        if i % 4:
            phase = i / samples
            for section in geometry.parts:
                _correction, gap = geometry.solve(section, base, {})
                states.append((phase, section["side"], min(0., gap)*-1000))
        current = {bone: rig.pose.bones[bone].rotation_quaternion.copy() for bone in names}
        if keys:
            for bone, q in current.items():
                if q.dot(keys[-1][1][bone]) < 0:
                    q.negate()
        keys.append((frame, current))
    write_keys(action, action.slots[0], names, keys)
    print(name, len(states), "subframe contacts", max((entry[2] for entry in states), default=0), flush=True)
    return states


def main():
    rig = bpy.data.objects["VisitorRig"]
    prop = bpy.data.objects["VisitorBroomMotion"]
    arms = bpy.data.objects["VisitorArms"]
    body = bpy.data.objects["VisitorBody"]
    scene = bpy.context.scene
    assert rig["dayVisitorBroomProfile"] == "reference-03" and scene.render.fps == 24
    geometry = GripGeometry(rig, arms, prop)
    result = {name: refine(scene, rig, prop, geometry, name, spans) for name, spans in WINDOWS.items()}
    qa = HERE / "qa"
    qa.mkdir(exist_ok=True)
    (qa/"refinement-contact.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    select_action(rig, prop, "mount")
    at_frame(scene, 57)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE/"editable.blend"), compress=True)

    AUTHOR["scale_scene_frames"](scene, prop, SUBFRAMES)
    select_action(rig, prop, "broom")
    AUTHOR["rest_broom"](prop)
    at_frame(scene, 1)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in (rig, prop, arms, body):
        obj.select_set(True)
    bpy.context.view_layer.objects.active = rig
    scene["broomDenseWindows"] = json.dumps(WINDOWS)
    result = bpy.ops.export_scene.gltf(
        filepath=str(HERE/"dense.glb"), use_selection=True, export_format="GLB",
        export_animation_mode="ACTIONS", export_merge_animation="ACTION", export_anim_single_armature=True,
        export_force_sampling=True, export_anim_slide_to_zero=True, export_optimize_animation_keep_anim_armature=True,
        export_animations=True, export_skins=True, export_all_influences=False, export_yup=True,
        export_materials="EXPORT", export_extras=True)
    if result != {"FINISHED"}:
        raise RuntimeError(result)


if __name__ == "__main__":
    main()
