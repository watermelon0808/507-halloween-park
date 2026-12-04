"""Author the two reference moves on the textured hand-dynamics-02 master.

Open that master in background Blender and run this script. The output is
written beside this script; the master and the game's player remain separate.
"""
import json
import math
from pathlib import Path
import runpy

import bpy
from mathutils import Quaternion, Vector


OUTPUT = Path(__file__).resolve().parent
AUTHOR = runpy.run_path(str(OUTPUT.parent / "hand-repair-01" / "手部绑定与动作.py"))
FK = AUTHOR["FK"]
hands = AUTHOR["hand_pose"]
V = Vector
SIDES = (("R", -1), ("L", 1))
CAST_MARKERS = {
    "Ready": 0, "Gathered": .26, "Aim": .34, "Release": .42,
    "Absorb recoil": .51, "Recovery": .67, "Ready again": 1,
}
JUMP_MARKERS = {
    "Feet planted": 0, "Compress": .045, "Toe-off": .10, "Rise": .22,
    "Apex": .49, "Reach ground": .74, "Land": .84,
    "Deepest absorption": .91, "Feet planted again": 1,
}


def rotation(axis, degrees):
    return Quaternion(axis, math.radians(degrees))


def ease(t):
    return t * t * (3 - 2 * t)


def curve(keys, t):
    for (start, a), (end, b) in zip(keys, keys[1:]):
        if t <= end:
            w = ease((t - start) / (end - start))
            return tuple(x + (y - x) * w for x, y in zip(a, b))
    return keys[-1][1]


def mix_idle_pose(fk, neutral, amount):
    # Start/end use the exact original idle pose and retain the hand supports.
    for bone in fk.poses:
        if bone.name not in fk.rotation:
            continue
        if amount > 0 and bone.name.startswith(("Thigh_", "Shin_", "Foot_", "Toe_")):
            continue
        q = neutral["local"][bone.name]
        bone.rotation_quaternion = q.slerp(bone.rotation_quaternion, amount)


def torso(fk, neutral, pelvis, pitch, yaw, roll):
    fk.offset = neutral["hip_offset"] + V(pelvis)
    fk.set("Root", neutral["rotation"]["Root"])
    axes = [
        ("Hips", .24, .08, .18),
        ("Spine", .63, .50, .72),
        ("Chest", 1.0, 1.0, 1.0),
        ("Neck", .33, .24, .24),
        ("Head", .10, .08, .10),
    ]
    for name, lean, twist, tilt in axes:
        q = (rotation((0, 0, 1), yaw * twist)
             @ rotation((0, 1, 0), roll * tilt)
             @ rotation((1, 0, 0), pitch * lean))
        fk.set(name, q @ neutral["rotation"][name])


def arm(fk, neutral, side, sign, target, wrist, pole, grip, spread, wrist_limit):
    shoulder = f"Shoulder_{side}"
    follow = fk.rotation["Chest"] @ neutral["rotation"]["Chest"].inverted()
    fk.set(shoulder, follow @ neutral["rotation"][shoulder])
    elbow = f"ForeArm_{side}"
    end = f"Hand_{side}"
    fk.chain(f"UpperArm_{side}", elbow, end, target, V(pole), soft=.012)
    # Control rotation using the anatomical palm axes, independent of mesh UVs.
    arm_axis = (fk.base(end) - fk.base(elbow)).normalized()
    q = wrist(arm_axis) if callable(wrist) else wrist
    _, long, _, _ = hands.basis(sign)
    distal = q @ long
    angle = distal.angle(arm_axis)
    limit = math.radians(wrist_limit)
    if angle > limit:
        q = distal.rotation_difference(arm_axis).slerp(Quaternion(), limit / angle) @ q
    hands.relax_forearm(fk, side, q)
    fk.set(end, q)
    hands.author_free(fk, side, q, "cast", 0, grip, spread, 0)
    if side == "R" and spread > 0:
        # Keep a little knuckle articulation, but let the two lead fingers
        # lengthen into the motion instead of holding the gathering curl.
        _, _, radial, _ = hands.basis(sign)
        for finger, splay in (("Index", .09), ("Middle", .025)):
            rest = [hands.rest_point(p, sign) for p in hands.FINGER_REST[finger]]
            alignment = q @ ((rest[-1] - rest[0]).normalized() + splay * radial).normalized()
            for segment, influence in enumerate((.22, .66, .76)):
                name = hands.joint(finger, segment, side)
                original = fk.rotation[name]
                current = original @ (rest[segment+1] - rest[segment]).normalized()
                straighten = current.rotation_difference(alignment)
                fk.set(name, Quaternion().slerp(straighten, spread * influence) @ original)


def legs(fk, neutral, stations):
    for side, sign in SIDES:
        dx, dy, dz, pitch = stations[side]
        foot = f"Foot_{side}"
        toe = f"Toe_{side}"
        ankle = neutral["head"][foot]
        hinge = neutral["head"][toe].copy()
        hinge.z = neutral["sole"][side].z
        roll = rotation((1, 0, 0), pitch)
        rolled_sole = min((hinge + roll @ (p - hinge)).z for p in neutral["shoe_sole"][side])
        height_correction = neutral["sole"][side].z - rolled_sole
        target = hinge + roll @ (ankle - hinge) + V((dx * sign, dy, dz + height_correction))
        fk.chain(f"Thigh_{side}", f"Shin_{side}", foot, target, V((sign * .075, -1, 0)))
        fk.set(foot, roll @ neutral["rotation"][foot])
        fk.set(toe, roll @ neutral["rotation"][toe])


def cast(fk, neutral, t):
    # Right-hand pressure advances quickly from gather to release. The left
    # arm widens the pose with a bend and a soft wrist, echoing reference 1617.
    chest = curve([
        (0, (0, 0, 0)), (.26, (-3, 9, 1)), (.34, (1, 2, 0)),
        (.42, (6, -14, -3)), (.51, (4, -10, -2)), (.67, (3, -7, -1)),
        (.83, (1, -2, 0)), (1, (0, 0, 0)),
    ], t)
    torso(fk, neutral, (0, 0, 0), *chest)
    # Hold the grounded hips and neutral leg tracks for cast overlays.
    for side, _ in SIDES:
        for name in ("Thigh", "Shin", "Foot", "Toe"):
            bone = f"{name}_{side}"
            fk.set(bone, neutral["rotation"][bone])
    right = neutral["head"]["Hand_R"]
    left = neutral["head"]["Hand_L"]
    right_xyz = curve([
        (0, right), (.09, (-.245, -.095, .98)), (.26, (-.195, -.185, 1.22)),
        (.34, (-.236, -.285, 1.29)), (.41, (-.224, -.445, 1.405)),
        (.42, (-.221, -.462, 1.412)), (.48, (-.222, -.447, 1.406)),
        (.57, (-.227, -.434, 1.390)), (.67, (-.232, -.405, 1.369)),
        (.79, (-.244, -.245, 1.201)), (.91, (-.252, -.128, .991)), (1, right),
    ], t)
    left_xyz = curve([
        (0, left), (.26, (.289, -.105, 1.005)), (.42, (.527, -.15, 1.149)),
        (.56, (.495, -.13, 1.139)), (.67, (.447, -.10, 1.089)),
        (.81, (.359, -.09, .961)), (1, left),
    ], t)
    gather, release, left_open = curve([
        (0, (0, 0, 0)), (.23, (.72, 0, .2)), (.34, (.58, .25, .66)),
        (.42, (0, 1, .94)), (.65, (0, .92, .82)), (.84, (.04, .28, .32)), (1, (0, 0, 0)),
    ], t)
    gather_q = hands.pointing(-1, V((.37, -.36, .86)), V((.72, -.64, -.11)))
    open_q = hands.pointing(-1, V((.09, -.49, .87)), V((.02, -.93, -.28)))
    counter_q = hands.pointing(1, V((.92, -.31, -.12)), V((.11, -.41, -.91)))
    right_q = neutral["rotation"]["Hand_R"].slerp(gather_q, gather).slerp(open_q, release)
    left_q = neutral["rotation"]["Hand_L"].slerp(counter_q, left_open)
    arm(fk, neutral, "R", -1, V(right_xyz), right_q, (-.52, .41, -.80),
        .15 + .30 * gather - .12 * release, release, 40)
    arm(fk, neutral, "L", 1, V(left_xyz), left_q, (.33, .58, -.71), .15, 0, 30)
    mix_idle_pose(fk, neutral, min(ease(min(1, t / .09)), ease(min(1, (1 - t) / .08))))


def jump(fk, neutral, t):
    # Both feet leave the animated action's local ground only after toe-off.
    # The game supplies the world-space trajectory and landing time.
    hip_y, hip_z, pitch = curve([
        (0, (0, 0, 0)), (.045, (.06, -.105, 18)), (.075, (.041, -.061, 12)),
        (.10, (.009, .005, 4)), (.22, (-.013, .006, 1)), (.49, (0, -.047, 7)),
        (.67, (.014, -.025, 4)), (.74, (.021, -.015, 5)),
        (.84, (.030, -.044, 11)), (.91, (.056, -.108, 18)),
        (.96, (.025, -.050, 8)), (1, (0, 0, 0)),
    ], t)
    torso(fk, neutral, (0, hip_y, hip_z), pitch, 0, 0)
    ankle = curve([
        (0, (0, 0, 0, 0)), (.075, (0, 0, 0, 0)), (.10, (0, 0, 0, 13)),
        (.22, (.004, .024, .047, 11)), (.49, (.007, .033, .110, 4)),
        (.67, (.004, .006, .063, 2)), (.74, (0, -.010, .027, 4)),
        (.84, (0, 0, 0, 0)), (1, (0, 0, 0, 0)),
    ], t)
    legs(fk, neutral, {side: ankle for side, _ in SIDES})
    for side, sign in SIDES:
        start = neutral["head"][f"Hand_{side}"]
        target = V(curve([
            (0, start), (.045, (sign * .255, .250, 1.035)),
            (.075, (sign * .264, .145, 1.055)), (.10, (sign * .277, -.274, 1.345)),
            (.22, (sign * .284, -.284, 1.524)), (.49, (sign * .299, -.244, 1.432)),
            (.67, (sign * .307, -.196, 1.277)), (.74, (sign * .315, -.173, 1.159)),
            (.84, (sign * .292, -.205, .968)), (.91, (sign * .274, -.175, .845)),
            (.96, (sign * .268, -.112, .884)), (1, start),
        ], t))
        openness = curve([(0, (.1,)), (.22, (.80,)), (.49, (.72,)), (.74, (.32,)), (1, (.1,))], t)[0]
        idle = neutral["rotation"][f"Hand_{side}"]
        def relaxed(arm_axis):
            reach = V((sign * .12, -.67, .73))
            direction = arm_axis.lerp(reach, .36 * openness)
            lifted = hands.pointing(sign, direction, V((-sign * .22, -.85, -.42)))
            return idle.slerp(lifted, min(1, openness + .42))
        arm(fk, neutral, side, sign, target, relaxed, (sign * .55, .41, -.78), .11, 0, 23)
    mix_idle_pose(fk, neutral, min(ease(min(1, t / .045)), ease(min(1, (1 - t) / .04))))


def select(rig, action):
    rig.animation_data.action = action
    rig.animation_data.action_slot = action.slots[0] if action.slots else None


def evaluated_vertices(mesh):
    graph = bpy.context.evaluated_depsgraph_get()
    actual = mesh.evaluated_get(graph)
    return [actual.matrix_world @ vertex.co for vertex in actual.data.vertices]


def capture_idle(rig, body):
    select(rig, bpy.data.actions["idle"])
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    vertices = evaluated_vertices(body)
    shoe_sole = {side: [p for p in vertices if p.x * sign > .025 and p.z < .055] for side, sign in SIDES}
    data = {
        "local": {bone.name: bone.rotation_quaternion.copy() for bone in rig.pose.bones},
        "head": {bone.name: bone.head.copy() for bone in rig.pose.bones},
        "rotation": {bone.name: bone.matrix.to_quaternion() @ bone.bone.matrix_local.to_quaternion().inverted()
                     for bone in rig.pose.bones},
        "hip_offset": rig.data.bones["Hips"].matrix_local.to_quaternion() @ rig.pose.bones["Hips"].location,
        "sole": {side: min(points, key=lambda v: v.z) for side, points in shoe_sole.items()},
        "shoe_sole": shoe_sole,
    }
    return data


def bake(rig, body, neutral, author, name, frames, markers):
    previous = bpy.data.actions[name]
    rig.animation_data.action = None
    bpy.data.actions.remove(previous)
    action = bpy.data.actions.new(name)
    rig.animation_data.action = action
    action.use_fake_user = True
    samples = sorted({*range(1, frames + 2), *(1 + t * frames for t in markers.values())})
    control = [p for p in rig.pose.bones if "Support" not in p.name]
    for frame in samples:
        phase = (frame - 1) / frames
        author(FK(rig), neutral, phase)
        for pb in control:
            pb.keyframe_insert(data_path="rotation_quaternion", frame=frame, group=pb.name)
        rig.pose.bones["Hips"].keyframe_insert(data_path="location", frame=frame, group="Hips")
    for label, phase in markers.items():
        action.pose_markers.new(label).frame = round(1 + phase * frames)
    action["reference_phases"] = json.dumps(markers)
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for channel in bag.fcurves:
                    for key in channel.keyframe_points:
                        key.interpolation = "LINEAR"
    return action


def main():
    rig = bpy.data.objects["VisitorRig"]
    body = bpy.data.objects["VisitorBody"]
    arms = bpy.data.objects["VisitorArms"]
    scene = bpy.context.scene
    if len(rig.data.bones) != 68 or scene.render.fps != 24:
        raise ValueError("Open the hand-dynamics-02 Blender master")
    neutral = capture_idle(rig, body)
    cast_action = bake(rig, body, neutral, cast, "cast", 30, CAST_MARKERS)
    bake(rig, body, neutral, jump, "jump", 24, JUMP_MARKERS)
    select(rig, cast_action)
    rig["dayVisitorActionProfile"] = scene["dayVisitorActionProfile"] = "reference-01"
    scene.name = "Day visitor · palm cast and grounded jump"
    scene.frame_start = 1
    scene.frame_end = 31
    scene.frame_set(13, subframe=.60)
    for marker in list(scene.timeline_markers):
        scene.timeline_markers.remove(marker)
    for label, phase in CAST_MARKERS.items():
        scene.timeline_markers.new(label, frame=round(1 + phase * 30))
    bpy.ops.object.select_all(action="DESELECT")
    for ob in (rig, body, arms):
        ob.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / "editable.blend"), compress=True)
    result = bpy.ops.export_scene.gltf(
        filepath=str(OUTPUT / "character.glb"), use_selection=True, export_format="GLB",
        export_animation_mode="ACTIONS", export_anim_single_armature=True, export_force_sampling=True,
        export_anim_slide_to_zero=True, export_optimize_animation_keep_anim_armature=True,
        export_animations=True, export_skins=True, export_all_influences=False, export_yup=True,
        export_materials="EXPORT", export_extras=True)
    if result != {"FINISHED"}:
        raise RuntimeError(result)
    print("CANDIDATE", len(rig.data.bones), sorted(a.name for a in bpy.data.actions))


if __name__ == "__main__":
    main()
