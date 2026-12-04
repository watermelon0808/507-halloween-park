"""Inspect the subframe pose against the actual park broom and render contact poses."""
import argparse
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


parser = argparse.ArgumentParser()
parser.add_argument("output", type=Path)
parser.add_argument("--renders", action="store_true")
options = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
out = options.output.resolve()
out.mkdir(parents=True, exist_ok=True)
scene = bpy.context.scene
rig = bpy.data.objects["VisitorRig"]
motion = bpy.data.objects["VisitorBroomMotion"]
body = bpy.data.objects["VisitorBody"]
arms = bpy.data.objects["VisitorArms"]
prop_geometry = [o for o in motion.children_recursive if o.type == "MESH"]


def sample(name, phase):
    action = bpy.data.actions[name]
    rig.animation_data.action = action
    rig.animation_data.action_slot = action.slots[0]
    motion.animation_data.action = None
    if name in ("mount", "land"):
        motion.animation_data.action = action
        motion.animation_data.action_slot = action.slots[1]
    else:
        motion.matrix_basis = (
            Matrix.Translation(Vector((0, .12, .818)))
            @ Matrix.Rotation(-.22, 4, "X")
            @ Matrix.Rotation(math.pi, 4, "Z")
        )
    first, last = action.frame_range
    frame = first + phase * (last - first)
    scene.frame_set(math.floor(frame), subframe=frame % 1)
    bpy.context.view_layer.update()
    return ((name == "broom") or (name == "mount" and phase >= motion["mountVisiblePhase"])
            or (name == "land" and phase <= motion["landHiddenPhase"]))


def vertices(obj):
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return [evaluated.matrix_world @ v.co for v in evaluated.data.vertices]


def triangles(obj):
    obj.data.calc_loop_triangles()
    return [tuple(face.vertices) for face in obj.data.loop_triangles]


def distance(tree, point):
    location, normal, face, distance = tree.find_nearest(point)
    return distance if (point - location).dot(normal) >= 0 else -distance


def grip_name(mesh, region):
    if mesh == "VisitorArms":
        side = region[-1]
        if region.startswith(("Thumb", "Index", "Middle", "Ring", "Pinky")):
            return f"{region.split('_')[0]}_{side}"
        return f"palm_{side}" if region.startswith("Hand") else f"arm_{side}"
    if region.startswith(("Thigh", "Shin", "Foot", "Toe")):
        return region
    return "torso"


def review():
    sample("idle", 0.)
    neutral = vertices(body)
    shoe = {side: [i for i, p in enumerate(neutral) if p.z < .047 and sign * p.x > .022]
            for side, sign in (("R", -1), ("L", 1))}
    mesh_indices = {obj.name: triangles(obj) for obj in (body, arms)}
    region_lookup = {
        obj.name: [grip_name(obj.name, obj.vertex_groups[max(v.groups, key=lambda g: g.weight).group].name)
                   for v in obj.data.vertices]
        for obj in (body, arms)
    }
    sample("mount", 1.)
    to_local = motion.matrix_world.inverted()
    broom_vertices = {obj.name: [to_local @ p for p in vertices(obj)] for obj in prop_geometry}
    original_broom = {obj.name: BVHTree.FromPolygons(broom_vertices[obj.name], triangles(obj), all_triangles=True)
                      for obj in prop_geometry}
    pose_bounds = [point for points in broom_vertices.values() for point in points]
    report = {}
    for name in ("mount", "land", "broom"):
        steps = 128 if name == "mount" else 112 if name == "land" else 1
        phases = {i / steps for i in range(steps + 1)}
        phases.update(v for key, v in motion.items() if key.startswith(name))
        records = []
        for phase in sorted(phases):
            visible = sample(name, phase)
            body_pose = vertices(body)
            state = {"phase": phase, "feetMm": {side: round(1000 * min(body_pose[i].z for i in ids), 2)
                                                for side, ids in shoe.items()}, "intersections": {},
                     "worstPointsMm": {}}
            if visible:
                state["broomFloorMm"] = round(1000*min((motion.matrix_world @ p).z for p in pose_bounds), 2)
                to_local = motion.matrix_world.inverted()
                for obj, points in ((body, body_pose), (arms, vertices(arms))):
                    points = [to_local @ p for p in points]
                    faces = mesh_indices[obj.name]
                    char_tree = BVHTree.FromPolygons(points, faces, all_triangles=True)
                    for mesh_name, broom_tree in original_broom.items():
                        overlaps = {a for a, _ in char_tree.overlap(broom_tree)}
                        for face in overlaps:
                            corners = [points[i] for i in faces[face]]
                            names = [region_lookup[obj.name][i] for i in faces[face]]
                            part = max(set(names), key=names.count)
                            tests = corners + [sum(corners, Vector()) / 3]
                            tests += [(a+b)/2 for a, b in zip(corners, corners[1:]+corners[:1])]
                            penetration, slot = min((distance(broom_tree, p), i) for i, p in enumerate(tests))
                            name_of_pair = f"{part}/{mesh_name}"
                            if penetration < state["intersections"].get(name_of_pair, 0):
                                state["intersections"][name_of_pair] = round(penetration, 6)
                                state["worstPointsMm"][name_of_pair] = [round(1000*v, 1) for v in motion.matrix_world @ tests[slot]]
            records.append(state)
        report[name] = records
    (out / "broom-contact.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    for name, records in report.items():
        parts = sorted({key for state in records for key in state["intersections"]})
        for part in parts:
            hits = [state for state in records if part in state["intersections"]]
            worst = min(hits, key=lambda item: item["intersections"][part])
            print(f"{name} {part} {hits[0]['phase']:.3f}..{hits[-1]['phase']:.3f} "
                  f"{worst['phase']:.3f} {1000 * worst['intersections'][part]:.2f} mm "
                  f"at {worst['worstPointsMm'][part]}")
        print(name, "feet ranges", {side: [min(s["feetMm"][side] for s in records), max(s["feetMm"][side] for s in records)]
                                     for side in ("R", "L")})
        lowest = min((state for state in records if "broomFloorMm" in state), key=lambda x: x["broomFloorMm"])
        print(name, "broom height above stage", lowest["broomFloorMm"], "mm at", lowest["phase"])


def render():
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_percentage = 100
    scene.render.resolution_x, scene.render.resolution_y = 610, 500
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.world = bpy.data.worlds.new("Broom studio")
    world_bg = next(node for node in scene.world.node_tree.nodes if node.type == "BACKGROUND")
    world_bg.inputs["Color"].default_value = (.31, .34, .37, 1)
    world_bg.inputs["Strength"].default_value = .49
    camera = bpy.data.objects.new("Broom review camera", bpy.data.cameras.new("Broom review camera"))
    scene.collection.objects.link(camera)
    camera.data.type = "ORTHO"
    scene.camera = camera
    for name, loc, energy, color in (
        ("Key", (-3, -4.5, 4.8), 440, (1, .94, .84)),
        ("Fill", (4, -1.6, 3.2), 250, (.76, .85, 1)),
        ("Rim", (1, 3.1, 4.6), 285, (.91, .94, 1)),
    ):
        lamp = bpy.data.lights.new(name, "AREA")
        lamp.energy, lamp.shape, lamp.size, lamp.color = energy, "DISK", 4, color
        obj = bpy.data.objects.new(name, lamp)
        scene.collection.objects.link(obj)
        obj.location = loc
        obj.rotation_euler = (Vector((0, 0, 1.1)) - obj.location).to_track_quat("-Z", "Y").to_euler()
    bpy.ops.mesh.primitive_plane_add(size=200)
    ground = bpy.data.materials.new("Neutral charcoal")
    bsdf = next(node for node in ground.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (.165, .185, .210, 1)
    bsdf.inputs["Roughness"].default_value = .76
    floor = bpy.context.object
    floor.location.z = -.004
    floor.data.materials.append(ground)

    def capture(name, phase, label, offset, focus, scale):
        visible = sample(name, phase)
        for mesh in prop_geometry:
            mesh.hide_render = not visible
        target = focus() if callable(focus) else Vector(focus)
        camera.location = target + Vector(offset)
        camera.rotation_euler = (target-camera.location).to_track_quat("-Z", "Y").to_euler()
        camera.data.ortho_scale = scale
        scene.render.filepath = str(out / f"{name}-{label}.png")
        bpy.ops.render.render(write_still=True)

    for name, moments in {
        "mount": (("catch", .27), ("stance", .43), ("center", .66), ("push-off", .78), ("flight", 1.)),
        "land": (("touch", .28), ("cushion", .45), ("aside", .72), ("stowed", 1.)),
    }.items():
        for label, phase in moments:
            capture(name, phase, label, (-5, -2.5, 1.8), (0, 0, .99), 2.78)
    for name, phase, side in (("mount", .31, "R"), ("mount", .78, "L"),
                              ("land", .28, "R"), ("land", .77, "R")):
        sign = -1 if side == "R" else 1
        capture(name, phase, f"{phase}-{side.lower()}-grip", (sign, -.54, .36),
                lambda: rig.pose.bones[f"Hand_{side}"].head.lerp(rig.pose.bones[f"Hand_{side}"].tail, .7), .36)


review()
if options.renders:
    render()
