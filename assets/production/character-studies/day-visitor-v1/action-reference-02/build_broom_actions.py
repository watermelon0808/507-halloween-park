"""Build the rider and walnut broom choreography on the action-reference-01 master."""
import json
import math
from pathlib import Path
import runpy

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector


OUTPUT = Path(__file__).resolve().parent
REVIEW = runpy.run_path(str(OUTPUT.parent / "action-reference-01" / "build_actions.py"))
FK, V, SIDES = REVIEW["FK"], Vector, REVIEW["SIDES"]
curve = REVIEW["curve"]
rotation = REVIEW["rotation"]
hands = REVIEW["hands"]
STABLE_BROOM = (
    Matrix.Translation(V((0, .12, .818)))
    @ Matrix.Rotation(-.22, 4, "X")
    @ Matrix.Rotation(math.pi, 4, "Z")
)
MOUNT_MARKERS = {
    "Reach": 0, "Broom appears": .14, "Catch the shaft": .27, "Open stance": .41,
    "Center the saddle": .65, "Push off": .78, "Seated": .95, "Flight": 1,
}
LAND_MARKERS = {
    "Begin descent": 0, "Sole touches": .28, "Cushion and release": .45,
    "Draw aside": .72, "Broom stowed": .93, "Stand": 1,
}
# Millimetre offsets and roll at the sampled fingertip contacts. The wrist
# and forearm still solve to bone lengths through the approach and release.
HAND_CONTACT_DETAIL = {
    ("mount", "R"): [(0, (0, 0, 0)), (.229, (0, 0, 0)), (.25, (-.007, -.009, 5)),
                    (.269, (0, 0, 0)), (1, (0, 0, 0))],
    ("mount", "L"): [(0, (0, 0, 0)), (.667, (0, 0, 0)), (.6875, (.004, -.006, -12)),
                    (.703125, (-.007, .007, 3)), (.721, (0, 0, 0)), (1, (0, 0, 0))],
    ("land", "L"): [(0, (0, 0, 0)), (.313, (0, 0, 0)),
                    (.339, (.021, -.015, -12)), (.357, (.016, -.010, -20)),
                    (.375, (.004, -.004, -10)), (.394, (0, 0, 0)),
                    (1, (0, 0, 0))],
}


class RiderFK(FK):
    def __init__(self, rig):
        super().__init__(rig)
        self.shoulder_offset = {}

    def base(self, name):
        head = super().base(name)
        if name in self.shoulder_offset:
            return head + self.shoulder_offset[name]
        return head

    def lower_shoulder(self, name, height):
        bone = self.data[name]
        movement = V((0, 0, -height))
        axis = self.rotation[bone.parent.name] @ bone.matrix_local.to_quaternion()
        self.poses[name].location = axis.inverted() @ movement
        self.shoulder_offset[name] = movement


def smooth(start, end, phase):
    x = max(0., min(1., (phase - start) / (end - start)))
    return x * x * (3. - 2. * x)


def capture(rig, name):
    REVIEW["select"](rig, bpy.data.actions[name])
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    return {
        "local": {b.name: b.rotation_quaternion.copy() for b in rig.pose.bones},
        "head": {b.name: b.head.copy() for b in rig.pose.bones},
        "rotation": {b.name: b.matrix.to_quaternion() @ b.bone.matrix_local.to_quaternion().inverted()
                     for b in rig.pose.bones},
        "hip_offset": rig.data.bones["Hips"].matrix_local.to_quaternion() @ rig.pose.bones["Hips"].location,
    }


def broom_transform(name, phase, seated):
    wrist = seated["head"]["Hand_R"]
    path = (
        [(0, (wrist.x, wrist.y + .115, wrist.z - .250, 4, 0, 0)),
         (.14, (wrist.x, wrist.y + .205, wrist.z - .254, 3, 0, 0)),
         (.30, (wrist.x, wrist.y + .217, wrist.z - .282, 3.5, 0, 0)),
         (.52, (wrist.x, wrist.y + .190, wrist.z - .285, 3.5, 0, 0)),
         (.66, (wrist.x, wrist.y + .141, wrist.z - .258, 2, 0, 0)),
         (.78, (wrist.x, wrist.y + .089, wrist.z - .206, 1, 0, 0)),
         (.84, (wrist.x, wrist.y + .058, wrist.z - .144, 1, 0, 0)),
         (.91, (wrist.x, wrist.y + .025, wrist.z - .053, 0, 0, 0)),
         (.98, (*wrist, 0, 0, 0)), (1, (*wrist, 0, 0, 0))]
        if name == "mount" else
        [(0, (*wrist, 0, 0, 0)), (.14, (wrist.x, wrist.y, wrist.z - .088, 0, 0, 0)),
         (.28, (wrist.x, wrist.y + .077, wrist.z - .201, 1, 0, 0)),
         (.43, (wrist.x, wrist.y + .152, wrist.z - .280, 3, 0, 0)),
         (.62, (wrist.x, wrist.y + .181, wrist.z - .274, 3, 0, 0)),
         (.81, (wrist.x, wrist.y + .155, wrist.z - .249, 3, 0, 0)),
         (1, (wrist.x, wrist.y - .17, wrist.z - .240, 5, 0, 0))]
    )
    x, y, z, pitch, bank, yaw = curve(path, phase)
    reach = Euler(tuple(math.radians(n) for n in (pitch, bank, yaw)), "XYZ").to_matrix().to_4x4()
    return Matrix.Translation((x, y, z)) @ reach @ Matrix.Translation(-wrist) @ STABLE_BROOM


def torso(fk, idle, seated, weight, offset, pitch, yaw, bank):
    fk.offset = idle["hip_offset"].lerp(seated["hip_offset"], weight) + V(offset)
    fk.set("Root", idle["rotation"]["Root"])
    for name, torso_influence in (("Hips", .38), ("Spine", .82), ("Chest", 1.),
                                  ("Neck", .42), ("Head", .25)):
        rest = idle["rotation"][name].slerp(seated["rotation"][name], weight)
        lean = Euler(tuple(math.radians(a * torso_influence) for a in (pitch, bank, yaw)), "XYZ")
        fk.set(name, lean.to_quaternion() @ rest)


def limb_pole(fk, first, hinge, end):
    aim = (fk["head"][end] - fk["head"][first]).normalized()
    across = fk["head"][hinge] - fk["head"][first]
    return (across - aim * across.dot(aim)).normalized()


def foot(fk, idle, seated, side, sign, dx, dy, dz, pitch, yaw, tuck, follow):
    upper, lower, ankle, toe = (part + "_" + side for part in ("Thigh", "Shin", "Foot", "Toe"))
    hinge = idle["head"][toe].copy()
    hinge.z = idle["sole"][side].z
    roll = rotation((0, 0, 1), yaw * sign) @ rotation((1, 0, 0), pitch)
    rolled_sole = min((hinge + roll @ (p - hinge)).z for p in idle["shoe_sole"][side])
    correction = idle["sole"][side].z - rolled_sole
    flat_foot = hinge + roll @ (idle["head"][ankle] - hinge) + V((sign*dx, dy, dz+correction))
    pole = V((sign * .47, -1, .035)).lerp(limb_pole(seated, upper, lower, ankle), tuck)
    fk.chain(upper, lower, ankle, flat_foot.lerp(seated["head"][ankle], tuck), pole)

    # Keep the knee hinge and the calf rotation in the same plane.
    a = fk.data[upper].tail_local - fk.data[upper].head_local
    b = fk.data[lower].tail_local - fk.data[lower].head_local
    u, v = fk.rotation[upper] @ a, fk.rotation[lower] @ b
    rest_axis, solve_axis = a.cross(b).normalized(), u.cross(v).normalized()
    for name, rest, solved in ((upper, a, u), (lower, b, v)):
        q = hands.cross_frame(solved, solve_axis) @ hands.cross_frame(rest, rest_axis).inverted()
        fk.set(name, q.slerp(seated["rotation"][name], follow))
    for name in (ankle, toe):
        fk.set(name, (roll @ idle["rotation"][name]).slerp(seated["rotation"][name], tuck))


def arm(fk, idle, seated, side, object_delta, grip, reach, hover, balance, shoulder_drop, grip_roll):
    shoulder, upper, lower, wrist = (part + "_" + side for part in ("Shoulder", "UpperArm", "ForeArm", "Hand"))
    hold_rotation = object_delta.to_quaternion() @ seated["rotation"][wrist]
    hold_target = object_delta @ seated["head"][wrist]
    idle_target = idle["head"][wrist] + V(balance)
    aim = idle_target.lerp(hold_target + V(hover), reach)
    lift = idle["rotation"][shoulder].slerp(seated["rotation"][shoulder], reach)
    fk.lower_shoulder(shoulder, shoulder_drop)
    fk.set(shoulder, lift)
    seated_pole = object_delta.to_quaternion() @ limb_pole(seated, upper, lower, wrist)
    pole = limb_pole(idle, upper, lower, wrist).lerp(seated_pole, reach).normalized()
    fk.chain(upper, lower, wrist, aim, pole)
    for name, next_bone in ((upper, lower), (lower, wrist)):
        reference_q = idle["rotation"][name].slerp(seated["rotation"][name], reach)
        reference_axis = reference_q @ (fk.data[next_bone].head_local - fk.data[name].head_local)
        current_axis = fk.base(next_bone) - fk.head[name]
        fk.set(name, reference_axis.rotation_difference(current_axis) @ reference_q)
    # Keep an anatomical bend when the hand has not closed on the wood yet.
    wrist_frame = idle["rotation"][wrist].slerp(hold_rotation, min(1, reach * 1.65))
    wrist_frame = rotation((0, 1, .22), grip_roll) @ wrist_frame
    # Reuse the original forearm twist at full grip rather than applying twist a second time.
    if grip < .92:
        forearm = fk.rotation[lower].copy()
        hands.relax_forearm(fk, side, wrist_frame)
        fk.set(lower, forearm.slerp(fk.rotation[lower], 1 - smooth(.72, .92, grip)))
    fk.set(wrist, wrist_frame)
    for finger in hands.FINGERS:
        for segment in range(3):
            name = hands.joint(finger, segment, side)
            q = idle["local"][name].slerp(seated["local"][name], grip)
            fk.poses[name].rotation_quaternion = q


def transfer(rig, idle, seated, name, phase, prop):
    end_pose = ((idle if phase == 0 else seated) if name == "mount"
                else (seated if phase == 0 else idle))
    if phase in (0., 1.):
        for bone in rig.pose.bones:
            bone.rotation_quaternion = end_pose["local"][bone.name]
        rest = rig.data.bones["Hips"].matrix_local.to_quaternion()
        rig.pose.bones["Hips"].location = rest.inverted() @ end_pose["hip_offset"]
        for side, _ in SIDES:
            rig.pose.bones["Shoulder_" + side].location = (0, 0, 0)
        return

    if name == "mount":
        lean = curve([(0, (0, 0, 0, 0, 0, 0)), (.23, (-.007, -.059, -.041, 36, 3, -2)),
                      (.42, (.010, -.049, -.051, 38, 2, 2)), (.64, (.005, -.033, -.062, 29, 1, 1)),
                      (.78, (0, -.013, -.091, 15, 0, 0)), (.95, (0, 0, 0, 0, 0, 0)),
                      (1, (0, 0, 0, 0, 0, 0))], phase)
        r = curve([(0, (0, 0, 0, 0, 0)), (.26, (0, 0, 0, 0, 0)),
                   (.40, (.16, .018, .132, 16, 10)), (.58, (.145, .034, .0, 0, 8)),
                   (.78, (.145, .034, .025, -16, 6)), (.95, (.12, .029, 0, 0, 0)), (1, (0, 0, 0, 0, 0))], phase)
        l = curve([(0, (0, 0, 0, 0, 0)), (.57, (0, 0, 0, 0, 0)),
                   (.78, (0, 0, 0, -14, 2)), (.95, (0, 0, 0, 0, 0)), (1, (0, 0, 0, 0, 0))], phase)
        tucked = (smooth(.764, .95, phase), smooth(.78, .96, phase))
        seat = smooth(.56, .93, phase) * .98
        follow = smooth(.89, 1, phase)
        ready = smooth(0, .12, phase)
        right_reach = smooth(.025, .227, phase)
        right_grip = smooth(.10, .214, phase)
        right_seat = smooth(.211, .269, phase)
        left_reach = smooth(.40, .645, phase)
        left_grip = smooth(.50, .641, phase)
        left_seat = smooth(.621, .726, phase)
    else:
        lean = curve([(0, (0, 0, 0, 0, 0, 0)), (.28, (.005, .014, -.116, 10, 0, 1)),
                      (.41, (.007, -.013, -.120, 23, 0, 1)), (.60, (.004, -.055, -.065, 31, 2, 1)),
                      (.77, (.003, -.036, -.042, 26, 3, 0)), (1, (0, 0, 0, 0, 0, 0))], phase)
        r = curve([(0, (.13, .04, 0, 0, 0)), (.28, (.13, .04, .070, -8, 7)),
                   (.43, (.155, .040, 0, 0, 9)), (.55, (.195, .035, .058, 10, 11)),
                   (.71, (.155, .031, 0, 0, 6)), (.84, (.155, .031, 0, 0, 6)),
                   (.93, (.10, .02, .047, 5, 2)), (1, (0, 0, 0, 0, 0))], phase)
        l = curve([(0, (0, -.018, 0, 0, 0)), (.28, (0, -.018, 0, 0, 0)),
                   (.55, (0, -.018, 0, 0, 0)), (.79, (0, 0, 0, 0, 0)), (1, (0, 0, 0, 0, 0))], phase)
        tucked = (1-smooth(.023, .32, phase), 1-smooth(.013, .28, phase))
        seat = 1 - smooth(.14, .65, phase)
        follow = 1 - smooth(0, .12, phase)
        ready = 1 - smooth(.86, 1, phase)
        right_reach = 1 - smooth(.805, .982, phase)
        right_grip = 1 - smooth(.816, .940, phase)
        right_seat = 1 - smooth(.756, .827, phase)
        left_reach = 1 - smooth(.37, .61, phase)
        left_grip = 1 - smooth(.408, .538, phase)
        left_seat = 1 - smooth(.339, .419, phase)
        r_release = smooth(.72, .83, phase) * (1 - smooth(.94, .99, phase))

    leg_offset, leg_pitch, leg_yaw, leg_bank = lean[:3], *lean[3:]
    fk = RiderFK(rig)
    pose_follow = follow if name == "land" else smooth(.95, 1, phase)
    torso(fk, idle, seated, max(seat, pose_follow), leg_offset, leg_pitch, leg_yaw, leg_bank)
    for (side, sign), values, posture in zip(SIDES, (r, l), tucked):
        foot(fk, idle, seated, side, sign, *values, posture, follow)
    delta = prop @ STABLE_BROOM.inverted()
    stow_clearance = r_release if name == "land" else 0.
    if name == "mount":
        shoulder_drops = (.024 * smooth(.17, .23, phase) * (1-smooth(.46, .59, phase)),
                          .031 * smooth(.57, .66, phase) * (1-smooth(.78, .87, phase)))
    else:
        shoulder_drops = (.019 * smooth(.61, .68, phase) * (1-smooth(.81, .89, phase)), 0.)
    motions = ((right_grip, right_reach, right_seat, (-.105, .047, .111), (-.012-.16*stow_clearance, .015, .007)),
               (left_grip, left_reach, left_seat, (.115, .024, .137), (.11, .019, .103)))
    for (side, sign), (grip, reach, contact, miss, balance), drop in zip(SIDES, motions, shoulder_drops):
        # Close/open along the outside of the grip first. Translating onto the
        # wood only after the curled shape clears keeps the fingertips out of the shaft.
        aperture = 1 - contact
        near_handle = V((sign*.097, .016, -.061 if side == "R" else -.085))
        hover = delta.to_quaternion() @ (near_handle.lerp(V(miss), aperture * aperture) * aperture)
        detail = HAND_CONTACT_DETAIL.get((name, side))
        grip_roll = 0.
        if detail:
            dx, dz, grip_roll = curve(detail, phase)
            hover += V((dx, 0, dz))
        arm(fk, idle, seated, side, delta, grip, reach, hover, V(balance) * ready, drop, grip_roll)


def bind_broom_action(prop, action):
    animation = prop.animation_data_create()
    animation.action = action
    animation.action_slot = action.slots.new(id_type="OBJECT", name=prop.name)


def record_broom(prop, matrix, frame):
    position, q, _ = matrix.decompose()
    if prop.rotation_quaternion.dot(q) < 0:
        q.negate()
    prop.location, prop.rotation_quaternion = position, q
    prop.keyframe_insert(data_path="location", frame=frame)
    prop.keyframe_insert(data_path="rotation_quaternion", frame=frame)


def bake(rig, prop, idle, seated, name, frame_count, markers):
    rig.animation_data.action = None
    bpy.data.actions.remove(bpy.data.actions[name])
    action = bpy.data.actions.new(name)
    rig.animation_data.action = action
    rig.animation_data.action_slot = action.slots.new(id_type="OBJECT", name=rig.name)
    action.use_fake_user = True
    bind_broom_action(prop, action)
    previous = {}
    for index in range(frame_count+1):
        phase = index / frame_count
        frame = 1 + index
        matrix = broom_transform(name, phase, seated)
        transfer(rig, idle, seated, name, phase, matrix)
        for bone in rig.pose.bones:
            if "Support" not in bone.name:
                if bone.name in previous and bone.rotation_quaternion.dot(previous[bone.name]) < 0:
                    bone.rotation_quaternion.negate()
                previous[bone.name] = bone.rotation_quaternion.copy()
                bone.keyframe_insert(data_path="rotation_quaternion", frame=frame, group=bone.name)
        for bone_name in ("Hips", "Shoulder_R", "Shoulder_L"):
            rig.pose.bones[bone_name].keyframe_insert(data_path="location", frame=frame, group=bone_name)
        record_broom(prop, matrix, frame)
    action["reference_phases"] = json.dumps(markers)
    for label, phase in markers.items():
        action.pose_markers.new(label).frame = round(1 + phase * frame_count)
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for channel in bag.fcurves:
                    for key in channel.keyframe_points:
                        key.interpolation = "LINEAR"
    return action


def review_prop(scene, prop):
    active = set(scene.objects)
    asset = next(ancestor for ancestor in OUTPUT.parents if (ancestor / "package.json").is_file())
    bpy.ops.import_scene.gltf(filepath=str(asset / "assets" / "park" / "broom-v1.glb"))
    broom = next(o for o in scene.objects if o not in active and o.name == "BROOM_MODEL")
    broom.parent = prop
    broom.matrix_parent_inverse = Matrix.Identity(4)
    broom.matrix_basis = Matrix.Identity(4)


def main():
    rig = bpy.data.objects["VisitorRig"]
    body = bpy.data.objects["VisitorBody"]
    arms = bpy.data.objects["VisitorArms"]
    scene = bpy.context.scene
    if rig.get("dayVisitorActionProfile") != "reference-01" or len(rig.data.bones) != 68:
        raise ValueError("Open action-reference-01/editable.blend first")
    idle = REVIEW["capture_idle"](rig, body)
    seated = capture(rig, "broom")
    prop = bpy.data.objects.new("VisitorBroomMotion", None)
    scene.collection.objects.link(prop)
    prop.empty_display_size = .03
    prop.rotation_mode = "QUATERNION"
    prop.matrix_basis = STABLE_BROOM
    for name, value in {
        "mountLiftPhase": .78, "mountFlightPhase": .95, "mountVisiblePhase": .14,
        "landContactPhase": .28, "landDismountPhase": .45, "landHiddenPhase": .93,
    }.items():
        prop[name] = value

    for name, frames, markers in (("mount", 64, MOUNT_MARKERS), ("land", 56, LAND_MARKERS)):
        action = bake(rig, prop, idle, seated, name, frames, markers)
        track = prop.animation_data.nla_tracks.new()
        track.name = action.name
        strip = track.strips.new(action.name, 1, action)
        strip.action_slot = action.slots[1]
        track.mute = True
    # The constant transform is stored as the Empty's rest pose and the export
    # endpoint of mount and start of land. The original loop remains untouched.
    prop.animation_data.action = None
    prop.matrix_basis = STABLE_BROOM
    rig["dayVisitorBroomProfile"] = scene["dayVisitorBroomProfile"] = "reference-02"
    scene.name = "Day visitor - broom mount and landing"
    REVIEW["select"](rig, bpy.data.actions["broom"])
    scene.frame_start, scene.frame_end = 1, 65
    scene.frame_set(1)
    for marker in list(scene.timeline_markers):
        scene.timeline_markers.remove(marker)
    for label, phase in MOUNT_MARKERS.items():
        scene.timeline_markers.new(label, frame=round(1 + phase * 64))
    bpy.ops.object.select_all(action="DESELECT")
    for obj in (rig, body, arms, prop):
        obj.select_set(True)
    bpy.context.view_layer.objects.active = rig
    result = bpy.ops.export_scene.gltf(
        filepath=str(OUTPUT / "character.glb"), use_selection=True, export_format="GLB",
        export_animation_mode="ACTIONS", export_merge_animation="ACTION", export_anim_single_armature=True,
        export_force_sampling=True, export_anim_slide_to_zero=True, export_optimize_animation_keep_anim_armature=True,
        export_animations=True, export_skins=True, export_all_influences=False, export_yup=True,
        export_materials="EXPORT", export_extras=True)
    if result != {"FINISHED"}:
        raise RuntimeError(result)
    review_prop(scene, prop)
    act = bpy.data.actions["mount"]
    REVIEW["select"](rig, act)
    prop.animation_data.action = act
    prop.animation_data.action_slot = act.slots[1]
    scene.frame_set(58)
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / "editable.blend"), compress=True)


if __name__ == "__main__":
    main()
