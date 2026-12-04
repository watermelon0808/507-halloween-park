"""Measure the posed mesh and render the candidate, without saving scene changes."""
import argparse
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector


V = Vector
parser = argparse.ArgumentParser()
parser.add_argument("output", type=Path)
parser.add_argument("--metrics-only", action="store_true")
parser.add_argument("--motion", action="store_true")
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
out = args.output.resolve()
out.mkdir(parents=True, exist_ok=True)
scene = bpy.context.scene
rig = bpy.data.objects["VisitorRig"]
body = bpy.data.objects["VisitorBody"]
arms = bpy.data.objects["VisitorArms"]


def choose(name, phase):
    action = bpy.data.actions[name]
    rig.animation_data.action = action
    rig.animation_data.action_slot = action.slots[0]
    start, end = action.frame_range
    frame = start + (end - start) * phase
    scene.frame_set(math.floor(frame), subframe=frame - math.floor(frame))
    bpy.context.view_layer.update()


def positions(obj):
    actual = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return [actual.matrix_world @ vert.co for vert in actual.data.vertices]


choose("idle", 0)
neutral_body = positions(body)
neutral_arms = positions(arms)
neutral_hips = rig.pose.bones["Hips"].location.copy()
sole = {}
for side, sign in (("R", -1), ("L", 1)):
    sole[side] = [v.index for v in body.data.vertices if v.co.z < .04 and v.co.x * sign > .026]
palm_ids = {group.index for group in arms.vertex_groups if group.name.startswith(("Hand", "Thumb", "Index", "Middle", "Ring", "Pinky"))}
palm_vertices = {v.index for v in arms.data.vertices if sum(g.weight for g in v.groups if g.group in palm_ids) > .7}
hand_edges = []
for edge in arms.data.edges:
    a, b = edge.vertices
    if a not in palm_vertices or b not in palm_vertices:
        continue
    size = (neutral_arms[a] - neutral_arms[b]).length
    if size > .003:
        hand_edges.append((a, b, size))


def metrics_at(name, phase):
    choose(name, phase)
    foot_shape = positions(body)
    hand_shape = positions(arms)
    data = {"phase": phase, "soleMm": {}, "wristDeflectionDegrees": {}}
    for side in ("R", "L"):
        data["soleMm"][side] = 1000 * min(foot_shape[i].z for i in sole[side])
        forearm = rig.pose.bones[f"ForeArm_{side}"]
        wrist = rig.pose.bones[f"Hand_{side}"]
        direction = (wrist.head - forearm.head).normalized()
        hand = (wrist.tail - wrist.head).normalized()
        data["wristDeflectionDegrees"][side] = math.degrees(direction.angle(hand))
    data["hipOffsetMm"] = 1000 * (rig.pose.bones["Hips"].location - neutral_hips).length
    spread = sorted((hand_shape[a] - hand_shape[b]).length / size for a, b, size in hand_edges)
    data["palmEdgeRatio95"] = spread[int(len(spread) * .95)]
    data["palmEdgeRatioMax"] = spread[-1]
    if phase in (0, 1):
        data["maxNeutralVertexDifferenceMm"] = 1000 * max(
            max((a - b).length for a, b in zip(foot_shape, neutral_body)),
            max((a - b).length for a, b in zip(hand_shape, neutral_arms)))
    return data


report = {
    "units": "millimetres and degrees",
    "rigBones": len(rig.data.bones),
    "meshVertices": {mesh.name: len(mesh.data.vertices) for mesh in (body, arms)},
    "clips": list(bpy.data.actions.keys()),
    "cast": [metrics_at("cast", t) for t in sorted({i / 30 for i in range(31)} | {.26, .34, .42, .67})],
    "jump": [metrics_at("jump", t) for t in sorted({i / 24 for i in range(25)} | {.045, .10, .49, .74, .84, .91})],
}
(out / "motion-metrics.json").write_text(json.dumps(report, indent=2), encoding="utf-8")


def camera(location, aim, size):
    scene.camera.location = V(location)
    scene.camera.rotation_euler = (V(aim) - scene.camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera.data.ortho_scale = size


def area(name, location, energy, size, color):
    lamp = bpy.data.lights.new(name, "AREA")
    lamp.energy, lamp.shape, lamp.size, lamp.color = energy, "DISK", size, color
    obj = bpy.data.objects.new(name, lamp)
    scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (V((0, 0, .96)) - obj.location).to_track_quat("-Z", "Y").to_euler()
    return lamp


if not args.metrics_only:
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_percentage = 100
    scene.render.resolution_x, scene.render.resolution_y = 480, 640
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    stage_camera = bpy.data.objects.new("Reference review", bpy.data.cameras.new("Reference review"))
    scene.collection.objects.link(stage_camera)
    stage_camera.data.type = "ORTHO"
    scene.camera = stage_camera
    scene.world = bpy.data.worlds.new("Neutral studio")
    background = next(node for node in scene.world.node_tree.nodes if node.type == "BACKGROUND")
    background.inputs["Color"].default_value = (.31, .34, .37, 1)
    background.inputs["Strength"].default_value = .43
    main = area("Key", (-3, -3.5, 5), 450, 4, (1, .94, .84))
    fill = area("Fill", (4, -1.6, 3.2), 260, 4, (.76, .85, 1))
    rim = area("Rim", (1, 3.1, 4.6), 285, 3, (.91, .94, 1))
    bpy.ops.mesh.primitive_plane_add(size=200)
    floor = bpy.context.object
    ground = bpy.data.materials.new("Neutral graphite")
    bsdf = next(node for node in ground.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (.165, .185, .210, 1)
    bsdf.inputs["Roughness"].default_value = .76
    floor.location.z = -.004
    floor.data.materials.append(ground)

    def render(name):
        scene.render.filepath = str(out / (name + ".png"))
        bpy.ops.render.render(write_still=True)

    for name, stages in {
        "cast": (("ready", 0), ("gather", .26), ("release", .42), ("recover", .67)),
        "jump": (("compress", .045), ("toe-off", .10), ("apex", .49),
                 ("contact", .84), ("absorb", .91), ("settle", 1)),
    }.items():
        for label, phase in stages:
            choose(name, phase)
            camera((-2.55, -5.2, 1.86), (0, -.08, .9), 2.04)
            render(f"{name}-{label}")

    scene.render.resolution_x, scene.render.resolution_y = 580, 580
    for name, phase in (("cast", .42), ("jump", .49)):
        choose(name, phase)
        for side, side_sign in (("R", -1), ("L", 1)):
            hand = rig.pose.bones[f"Hand_{side}"]
            target = hand.head.lerp(hand.tail, .75)
            offset = V((side_sign * .56, -.94, .28))
            camera(target + offset, target, .31)
            render(f"{name}-{side.lower()}-wrist")

    scene.render.resolution_x, scene.render.resolution_y = 480, 640
    choose("cast", .42)
    camera((-2.55, -5.2, 1.86), (0, -.08, .9), 2.04)
    background.inputs["Color"].default_value = (.11, .21, .40, 1)
    background.inputs["Strength"].default_value = .22
    main.color, main.energy = (1, .73, .48), 280
    fill.color, fill.energy = (.59, .72, 1), 155
    rim.color, rim.energy = (.71, .81, 1), 240
    render("cast-night")

    if args.motion:
        background.inputs["Color"].default_value = (.31, .34, .37, 1)
        background.inputs["Strength"].default_value = .43
        main.color, main.energy = (1, .94, .84), 450
        fill.color, fill.energy = (.76, .85, 1), 260
        rim.color, rim.energy = (.91, .94, 1), 285
        scene.render.resolution_x, scene.render.resolution_y = 360, 480
        for name, camera_height, scale, frames in (("cast", .91, 2.1, 30), ("jump", 1.47, 3.16, 24)):
            folder = out / name
            folder.mkdir(exist_ok=True)
            camera((-2.55, -5.2, camera_height + .9), (0, -.08, camera_height), scale)
            for frame in range(55):
                phase = max(0, min(1, (frame - 10) / frames))
                choose(name, phase)
                if name == "jump":
                    # Preview the existing game arc separately from the
                    # in-place clip. It is never baked into the deliverable.
                    age = min(.75, max(0, .75 * (phase - .10) / .74))
                    rig.location.z = max(0, 6 * age - 8 * age * age)
                scene.render.filepath = str(folder / f"{frame:03}.png")
                bpy.ops.render.render(write_still=True)
            rig.location.z = 0
