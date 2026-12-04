"""Bake collision-checked finger and wrist rotations on the previous day-visitor master."""
import collections
import json
import math
from pathlib import Path

import bpy
import numpy as np
from mathutils import Quaternion, Vector
from mathutils.bvhtree import BVHTree


OUTPUT = Path(__file__).resolve().parent
FPS_MULTIPLIER = 4
GRIP_CLIPS = ("mount", "land", "broom")
FINGERS = ("Thumb", "Index", "Middle", "Ring", "Pinky")
AXES = tuple(Vector(v) for v in ((1, 0, 0), (0, 1, 0), (0, 0, 1)))
BARYCENTRIC = np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1],
                       [.5, .5, 0], [.5, 0, .5], [0, .5, .5], [1/3, 1/3, 1/3]])
SAFE_DISTANCE = .00032
NUMERIC_STEP = .004
MAX_ITERATIONS = 9


def hand_bones(side):
    bones = [finger + segment + "_" + side for finger in FINGERS for segment in ("", "Mid", "Tip")]
    return bones + ["Hand_" + side, "ForeArm_" + side]


def rotation_limit(name, axis):
    if name.startswith("ForeArm_"):
        return .026
    if name.startswith("Hand_"):
        return .070 if axis != 1 else .045
    return .34 if axis != 1 else .085


def identify_group(name):
    if name.startswith("Knu_"):
        name = name[4:]
    if name.startswith("WristSupport"):
        name = "Hand_" + name[-1]
    return name


def signed_distance(tree, position):
    closest, normal, face, gap = tree.find_nearest(Vector(position))
    delta = Vector(position) - closest
    return (gap if delta.dot(normal) >= 0 else -gap), tuple(normal)


def sample_keys(action, first_slot, bone_paths, adjustments):
    bag = action.layers[0].strips[0].channelbag(first_slot)
    for name in bone_paths:
        path = f'pose.bones["{name}"].rotation_quaternion'
        for i in range(4):
            channel = bag.fcurves.find(path, index=i)
            if channel is None:
                channel = bag.fcurves.new(path, index=i)
            channel.keyframe_points.clear()
            channel.keyframe_points.add(len(adjustments))
            values = np.asarray([(frame, pose[name][i]) for frame, pose in adjustments], dtype=np.float32)
            channel.keyframe_points.foreach_set("co", values.flatten())
            for key in channel.keyframe_points:
                key.interpolation = "LINEAR"
            channel.update()


class GripGeometry:
    def __init__(self, rig, arms, broom):
        self.rig, self.arms, self.broom = rig, arms, broom
        self.graph = bpy.context.evaluated_depsgraph_get()
        self.vertices = np.empty((len(arms.data.vertices), 3), dtype=np.float32)
        arms.data.calc_loop_triangles()
        group_lookup = {group.index: identify_group(group.name) for group in arms.vertex_groups}
        self.parts = []
        for side in ("R", "L"):
            bones = hand_bones(side)
            is_hand = {name for name in bones if not name.startswith("ForeArm_")}
            classes = [group_lookup[max(vertex.groups, key=lambda g: g.weight).group]
                       for vertex in arms.data.vertices]
            influence = [
                sum(g.weight for g in v.groups if group_lookup[g.group] in is_hand)
                for v in arms.data.vertices
            ]
            faces = [tuple(triangle.vertices) for triangle in arms.data.loop_triangles
                     if any(influence[i] > .15 for i in triangle.vertices)]
            remap = sorted({i for face in faces for i in face})
            lookup = {index: new for new, index in enumerate(remap)}
            faces = np.array([[lookup[index] for index in face] for face in faces], dtype=int)
            tags = [collections.Counter(classes[remap[i]] for i in face).most_common(1)[0][0]
                    for face in faces]
            self.parts.append({
                "side": side, "bones": bones, "indices": np.array(remap), "faces": faces,
                "tags": tags,
            })
        inverse = broom.matrix_world.inverted()
        self.surfaces = {}
        for prop in broom.children_recursive:
            if prop.type != "MESH":
                continue
            prop.data.calc_loop_triangles()
            transform = inverse @ prop.matrix_world
            points = [transform @ vertex.co for vertex in prop.data.vertices]
            self.surfaces[prop.name] = (
                BVHTree.FromPolygons(points, [tuple(face.vertices) for face in prop.data.loop_triangles],
                                     all_triangles=True),
                np.min(np.array(points), axis=0) - .00010,
                np.max(np.array(points), axis=0) + .00010,
            )

    def evaluated(self, part):
        bpy.context.view_layer.update()
        evaluated = self.arms.evaluated_get(self.graph)
        evaluated.data.vertices.foreach_get("co", self.vertices.reshape(-1))
        transform = np.array(self.broom.matrix_world.inverted() @ evaluated.matrix_world)
        return self.vertices[part["indices"]] @ transform[:3, :3].T + transform[:3, 3]

    def contacts(self, part, points, target=SAFE_DISTANCE):
        """Collect near contour samples, even when an entire hand face is inside wood."""
        triangles = part["faces"]
        face_corners = points[triangles]
        face_min = np.min(face_corners, axis=1)
        face_max = np.max(face_corners, axis=1)
        region_contacts = collections.defaultdict(list)
        for name, (surface, low, high) in self.surfaces.items():
            near = np.flatnonzero(np.all(face_min <= high, axis=1) & np.all(face_max >= low, axis=1))
            if not len(near):
                continue
            coords = BARYCENTRIC @ face_corners[near]
            intersecting = np.argwhere(np.all(coords >= low, axis=2) & np.all(coords <= high, axis=2))
            seen = set()
            for index, slot in intersecting:
                p = coords[index, slot]
                point = tuple(p)
                if point in seen:
                    continue
                seen.add(point)
                distance, normal = signed_distance(surface, p)
                if distance < target:
                    face = near[index]
                    tag = part["tags"][face]
                    region_contacts[(tag, name)].append((distance, normal, triangles[face], slot))
        return [(*item, region) for (region, _), entries in region_contacts.items()
                for item in sorted(entries, key=lambda x: x[0])[:5]]

    def solve(self, part, original, seed):
        bones = part["bones"]
        angles = np.array([seed.get(name, [0., 0., 0.]) for name in bones], dtype=float)
        limits = np.array([[rotation_limit(name, axis) for axis in range(3)] for name in bones])

        def apply():
            for name, coordinates in zip(bones, angles):
                theta = float(np.linalg.norm(coordinates))
                q = Quaternion(Vector(coordinates/theta), theta) if theta > 1e-8 else Quaternion()
                self.rig.pose.bones[name].rotation_quaternion = original[name] @ q
            return self.evaluated(part)

        angles *= .94
        current = apply()
        contacts = self.contacts(part, current)
        for _ in range(MAX_ITERATIONS):
            if not contacts or min(c[0] for c in contacts) >= .00005:
                break
            touched = {c[4] for c in contacts}
            touched_roots = {finger for finger in FINGERS if any(name.startswith(finger) for name in touched)}
            selected = [i for i, name in enumerate(bones)
                        if any(name.startswith(finger) for finger in touched_roots)
                        or name.startswith(("Hand_", "ForeArm_"))]
            base_points = np.asarray([BARYCENTRIC[slot] @ current[verts] for _, _, verts, slot, _ in contacts])
            normals = np.asarray([normal for _, normal, _, _, _ in contacts])
            needed = np.asarray([max(0, SAFE_DISTANCE-distance) for distance, *_ in contacts])
            columns, weights, controls = [], [], []
            for joint in selected:
                for axis in range(3):
                    angles[joint, axis] += NUMERIC_STEP
                    moved = apply()
                    angles[joint, axis] -= NUMERIC_STEP
                    moved_points = np.asarray([BARYCENTRIC[slot] @ moved[verts] for _, _, verts, slot, _ in contacts])
                    column = np.einsum("ij,ij->i", (moved_points-base_points)/NUMERIC_STEP, normals)
                    columns.append(column)
                    # Mildly prefer opening a digit to pulling the entire palm off the handle.
                    weights.append(.27 if bones[joint].startswith("ForeArm_") else
                                   .38 if bones[joint].startswith("Hand_") else .22 if axis == 1 else 1.)
                    controls.append((joint, axis))
            jacobian = np.asarray(columns).T
            flexibility = np.asarray(weights)
            motion = np.zeros(len(controls))
            projected_length = np.sum(jacobian * jacobian * flexibility[None, :], axis=1)
            # Project the joint move onto the local non-intersection constraints
            # from worst to best. Bounds leave the same anatomy and bone lengths.
            for index in range(12):
                deficit = needed - jacobian @ motion
                row = int(np.argmax(deficit))
                if deficit[row] < .00004 or projected_length[row] < 1e-10:
                    break
                direction = flexibility * jacobian[row] / projected_length[row]
                motion += direction * deficit[row] * .94
            original_angles = angles.copy()
            initial = min(c[0] for c in contacts)
            improvement = None
            for factor in (1., .55, .27, .10):
                angles[:] = original_angles
                for (j, k), value in zip(controls, motion):
                    angles[j, k] += factor*float(np.clip(value, -.13, .13))
                angles[:] = np.clip(angles, -limits, limits)
                evaluated = apply()
                trial = self.contacts(part, evaluated)
                peak = min((c[0] for c in trial), default=SAFE_DISTANCE)
                if peak >= initial + .000008:
                    improvement = (evaluated, trial)
                    break
            if improvement is None:
                angles[:] = original_angles
                apply()
                break
            current, contacts = improvement
        for _ in range(4):
            initial = min((v[0] for v in contacts), default=SAFE_DISTANCE)
            if initial >= -.00002:
                break
            touched = {c[4] for c in contacts if c[0] < -.00005}
            touched_roots = {finger for finger in FINGERS if any(name.startswith(finger) for name in touched)}
            relevant = [i for i, name in enumerate(bones)
                        if any(name.startswith(finger) for finger in touched_roots)
                        or name.startswith(("Hand_", "ForeArm_"))]
            origin = angles.copy()
            best = (initial, origin, contacts)
            # A circular binding can have opposite-facing normals in the same
            # interrupted finger surface. Try a short coherent turn to leave
            # the bead before retrying the local surface constraints.
            for scale in (.009, .021, .038, .070, .13):
                for joint in relevant:
                    for axis in range(3):
                        for sign in (-1, 1):
                            angles[:] = origin
                            angles[joint, axis] = float(np.clip(angles[joint, axis] + sign*scale,
                                                               -limits[joint, axis], limits[joint, axis]))
                            if angles[joint, axis] == origin[joint, axis]:
                                continue
                            other_contacts = self.contacts(part, apply())
                            peak = min((v[0] for v in other_contacts), default=SAFE_DISTANCE)
                            if peak > best[0] + .000008:
                                best = (peak, angles.copy(), other_contacts)
                        if best[0] >= .000045:
                            break
                    if best[0] >= .000045:
                        break
                if best[0] >= .000045:
                    break
            if best[0] <= initial + .000008:
                angles[:] = origin
                apply()
                break
            _, angles, contacts = best
            apply()
        return {name: list(values) for name, values in zip(bones, angles)}, min((r[0] for r in contacts), default=0.)


def set_action(rig, prop, name):
    action = bpy.data.actions[name]
    armature_animation = rig.animation_data
    armature_animation.action = action
    armature_animation.action_slot = action.slots[0]
    prop.animation_data.action = None
    if name != "broom":
        prop.animation_data.action = action
        prop.animation_data.action_slot = action.slots[1]
    return action


def at_frame(scene, frame):
    scene.frame_set(math.floor(frame), subframe=frame % 1)
    bpy.context.view_layer.update()


def rest_broom(prop):
    prop.animation_data.action = None
    prop.location = (0, .12, .818)
    prop.rotation_quaternion = Quaternion((1, 0, 0), -.22) @ Quaternion((0, 0, 1), math.pi)


def transfer_arm_rotation(rig, name, q, adjustment):
    angle = float(np.linalg.norm(adjustment))
    if angle < 1e-8:
        rig.pose.bones[name].rotation_quaternion = q
        return
    dq = Quaternion(Vector(np.array(adjustment) / angle), angle)
    rig.pose.bones[name].rotation_quaternion = q @ dq


def build_keys(scene, rig, prop, geometry):
    all_bones = [name for part in geometry.parts for name in part["bones"]]
    result = {}
    idle_adjustment = {}
    action = set_action(rig, prop, "broom")
    rest_broom(prop)
    at_frame(scene, action.frame_range[0])
    base = {bone: rig.pose.bones[bone].rotation_quaternion.copy() for bone in all_bones}
    for part in geometry.parts:
        # Coherent right-palm turn that keeps contact on the wood while moving
        # the base of the thumb off the first thin decorative ring.
        steady_seed = ({"Hand_R": [-.030, -.035, .026], "ForeArm_R": [.0195, -.0111, .0106]}
                       if part["side"] == "R" else {})
        offset, gap = geometry.solve(part, base, steady_seed)
        idle_adjustment.update(offset)
        print("steady", part["side"], gap*1000, flush=True)

    for name in GRIP_CLIPS:
        action = set_action(rig, prop, name)
        if name == "broom":
            rest_broom(prop)
        start, end = action.frame_range
        frame_count = round((end-start) * FPS_MULTIPLIER)
        keys = []
        samples = []
        recent = {}
        for i in range(frame_count + 1):
            phase = i / frame_count
            frame = start + i / FPS_MULTIPLIER
            at_frame(scene, frame)
            base = {bone: rig.pose.bones[bone].rotation_quaternion.copy() for bone in all_bones}
            visible = (name == "broom" or (name == "mount" and phase >= prop["mountVisiblePhase"]-.015)
                       or (name == "land" and phase <= prop["landHiddenPhase"]+.015))
            anchored = (name == "broom" or (name == "mount" and i == frame_count) or
                        (name == "land" and i == 0))
            state = {"phase": phase, "rightMm": 0., "leftMm": 0.}
            for part, label in zip(geometry.parts, ("rightMm", "leftMm")):
                if anchored:
                    recent.update(idle_adjustment)
                    for bone in part["bones"]:
                        transfer_arm_rotation(rig, bone, base[bone], idle_adjustment[bone])
                    hits = geometry.contacts(part, geometry.evaluated(part))
                    state[label] = 1000 * max(0., -min((v[0] for v in hits), default=0.))
                elif visible:
                    seed = recent
                    if name == "mount" and phase > .92:
                        rate = ((phase-.92)/.08) ** 2
                        seed = {bone: list((1-rate)*np.array(recent.get(bone, [0., 0., 0.])) +
                                          rate*np.array(idle_adjustment[bone])) for bone in part["bones"]}
                    correction, gap = geometry.solve(part, base, seed)
                    recent.update(correction)
                    state[label] = -min(0., gap)*1000
                else:
                    recent.clear()
            frame_pose = {bone: rig.pose.bones[bone].rotation_quaternion.copy() for bone in all_bones}
            if keys:
                for bone, q in frame_pose.items():
                    if q.dot(keys[-1][1][bone]) < 0:
                        q.negate()
            keys.append((frame, frame_pose))
            samples.append(state)
            if i % 64 == 0:
                print(name, i, frame_count, state, flush=True)
        sample_keys(action, action.slots[0], all_bones, keys)
        result[name] = samples
        print("PEAK", name, max(max(row["leftMm"], row["rightMm"]) for row in samples), flush=True)
    return all_bones, result


def scale_scene_frames(scene, prop, multiplier=FPS_MULTIPLIER):
    scene.render.fps *= multiplier
    for action in bpy.data.actions:
        for marker in action.pose_markers:
            marker.frame = 1 + (marker.frame-1)*multiplier
        for layer in action.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for channel in bag.fcurves:
                        for key in channel.keyframe_points:
                            key.co.x = 1 + (key.co.x - 1)*multiplier
                            key.handle_left.x = 1 + (key.handle_left.x - 1)*multiplier
                            key.handle_right.x = 1 + (key.handle_right.x - 1)*multiplier
                        channel.update()
    for track in prop.animation_data.nla_tracks:
        for strip in track.strips:
            end = float(strip.action.frame_range[1])
            strip.action_frame_end = end
            strip.frame_end = end


def main():
    rig = bpy.data.objects["VisitorRig"]
    prop = bpy.data.objects["VisitorBroomMotion"]
    arms = bpy.data.objects["VisitorArms"]
    body = bpy.data.objects["VisitorBody"]
    scene = bpy.context.scene
    assert rig["dayVisitorBroomProfile"] == "reference-02" and scene.render.fps == 24
    geometry = GripGeometry(rig, arms, prop)
    _, report = build_keys(scene, rig, prop, geometry)
    rig["dayVisitorBroomProfile"] = scene["dayVisitorBroomProfile"] = "reference-03"
    scene.name = "Day visitor - contact checked broom"
    set_action(rig, prop, "mount")
    at_frame(scene, 57)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / "editable.blend"), compress=True)
    qa = OUTPUT / "qa"
    qa.mkdir(exist_ok=True)
    (qa / "authored-contact.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    scale_scene_frames(scene, prop)
    set_action(rig, prop, "broom")
    rest_broom(prop)
    at_frame(scene, 1)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in (rig, prop, arms, body):
        obj.select_set(True)
    bpy.context.view_layer.objects.active = rig
    result = bpy.ops.export_scene.gltf(
        filepath=str(OUTPUT / "dense.glb"), use_selection=True, export_format="GLB",
        export_animation_mode="ACTIONS", export_merge_animation="ACTION", export_anim_single_armature=True,
        export_force_sampling=True, export_anim_slide_to_zero=True, export_optimize_animation_keep_anim_armature=True,
        export_animations=True, export_skins=True, export_all_influences=False, export_yup=True,
        export_materials="EXPORT", export_extras=True)
    if result != {"FINISHED"}:
        raise RuntimeError(result)


if __name__ == "__main__":
    main()
