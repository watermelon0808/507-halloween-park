"""Check the whitebox from Blender using an occluder-only spatial index."""

import argparse
import json
from pathlib import Path
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector
from mathutils.bvhtree import BVHTree


WHEEL_PARTS = ("M03 Ferris", "M04 Ferris", "M05 Ferris")
GUIDE_MESHES = ("T02 Water channel", "T03 Moon lake", "T05 Reflecting court",
                "C03 Continuous", "C10 Front arrow", "S07 Pad mark")
STATUE_PARTS = ("C02 Plinth", "C04 Statue", "C05 Statue", "C06 Statue",
                "C07 Statue", "C08 Statue", "C09 Statue", "C10 Front arrow")


def mesh_points(obj):
    return [obj.matrix_world @ vertex.co for vertex in obj.data.vertices]


def render_meshes(layer_collection):
    collection = layer_collection.collection
    if layer_collection.exclude or collection.hide_render:
        return
    yield from (obj for obj in collection.objects if obj.type == "MESH" and not obj.hide_render)
    for child in layer_collection.children:
        yield from render_meshes(child)


def build_occluder_layer(meshes):
    vertices, triangles, owners = [], [], []
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in sorted(meshes, key=lambda item: item.name):
        if "group_50" in obj or obj.name.startswith(WHEEL_PARTS + GUIDE_MESHES):
            continue
        evaluated = obj.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh()
        try:
            mesh.calc_loop_triangles()
            offset = len(vertices)
            vertices.extend(evaluated.matrix_world @ vertex.co for vertex in mesh.vertices)
            triangles.extend(tuple(offset + i for i in face.vertices) for face in mesh.loop_triangles)
            owners.extend([obj.name] * len(mesh.loop_triangles))
        finally:
            evaluated.to_mesh_clear()
    return BVHTree.FromPolygons(vertices, triangles, all_triangles=True), owners


def cast_to(layer, origin, target):
    tree, owners = layer
    direction = target - origin
    distance = direction.length
    _, _, index, _ = tree.ray_cast(origin, direction.normalized(), distance - 0.001)
    return {"clear": index is None, "hit": owners[index] if index is not None else None}


def frame_bounds(scene, camera, samples):
    screen = [world_to_camera_view(scene, camera, sample) for sample in samples]
    return {
        "inside_frame": all(0 < p.x < 1 and 0 < p.y < 1 and p.z > 0 for p in screen),
        "normalized_bounds": {
            "x": [round(min(p.x for p in screen), 4), round(max(p.x for p in screen), 4)],
            "y": [round(min(p.y for p in screen), 4), round(max(p.y for p in screen), 4)],
        },
    }


def wheel_framing(scene, layer, camera, samples):
    eye = camera.matrix_world.translation
    blocked = {ray["hit"] for sample in samples if not (ray := cast_to(layer, eye, sample))["clear"]}
    return {
        "samples": len(samples),
        "occluders": sorted(blocked),
        "clear": not blocked,
        **frame_bounds(scene, camera, samples),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--report", type=Path)
    parser.add_argument("--base-measurements", type=Path)
    parser.add_argument("--save-contract", action="store_true")
    opts = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    scene = bpy.context.scene
    bpy.context.view_layer.update()
    meshes = set(render_meshes(bpy.context.view_layer.layer_collection))
    layer = build_occluder_layer(meshes)
    cameras = {obj.name[:2]: obj for obj in scene.objects if obj.type == "CAMERA"}
    rim = [point for obj in scene.objects if obj.name.startswith("M04 Ferris")
           for point in mesh_points(obj)]
    if not rim:
        raise RuntimeError("No wheel rim found in the whitebox")
    wheel_center = sum(rim, Vector()) / len(rim)
    entrance = cast_to(layer, Vector((0, -68, 5.714)), Vector((0, -11, 5.714)))
    plaza = cast_to(layer, Vector((10, 197, 5.73)), wheel_center + Vector((0, 0, 6)))
    street_frame = wheel_framing(scene, layer, cameras["02"], rim)
    lakefront_frame = wheel_framing(scene, layer, cameras["03"], rim)
    arrow = next(obj for obj in scene.objects if obj.name.startswith("C10 Front arrow"))
    arrow_points = mesh_points(arrow)
    near = min(point.y for point in arrow_points)
    far = max(point.y for point in arrow_points)
    near_x = [point.x for point in arrow_points if abs(point.y - near) < .001]
    far_x = [point.x for point in arrow_points if abs(point.y - far) < .001]
    arrow_points_south = max(near_x) - min(near_x) < .001 and max(far_x) - min(far_x) > .05
    people = [obj for obj in scene.objects if "group_50" in obj]
    assert len(people) == 50 and meshes.isdisjoint(people), "Expected 50 retained but render-hidden capsules"
    assert abs(scene.objects["C01 Round plaza | diameter 28 m"].dimensions.x - 28) < .001
    assert abs(scene.objects["C02 Plinth | diameter 4 m"].dimensions.x - 4) < .001
    assert arrow_points_south and far < 197, "Arrow tip should point toward the entrance (negative north)"
    assert entrance["clear"] and plaza["clear"], (entrance, plaza)
    assert all(frame["clear"] and frame["inside_frame"] for frame in (street_frame, lakefront_frame)), (
        street_frame, lakefront_frame
    )

    baseline = (opts.base_measurements.read_text(encoding="utf-8") if opts.base_measurements
                else scene.get("whitebox_contract_json", "{}"))
    report = json.loads(baseline)
    all_meshes = [obj for obj in scene.objects if obj.type == "MESH"]
    for obj in all_meshes:
        obj.data.calc_loop_triangles()
    report["mesh_objects"] = len(all_meshes)
    report["mesh_triangles"] = sum(len(obj.data.loop_triangles) for obj in all_meshes)
    if "review_02_geometry_json" in scene:
        report["review_02_geometry"] = json.loads(scene["review_02_geometry_json"])
    review_03 = json.loads(scene.get("review_03_geometry_json", "{}"))
    if review_03:
        report["review_03_geometry"] = review_03
    lake = scene.objects["T03 Moon lake water plane"]
    lake_level = max(point.z for point in mesh_points(lake))
    if abs(lake_level - 3.2) < .001:
        pending = review_03["hidden_mesh_names"]
        assert len(set(pending)) == 8 and all(scene.objects[name] not in meshes for name in pending)
        statue = [point for obj in meshes if obj.name.startswith(STATUE_PARTS)
                  for point in mesh_points(obj)]
        statue_frame = frame_bounds(scene, cameras["03"], statue)
        assert statue_frame["inside_frame"], "Lakefront must keep the statue, base and arrow in frame"
        report["whitebox_water_level_m"] = round(lake_level, 3)
        report["plaza_height_above_whitebox_water_m"] = round(4.064 - lake_level, 3)
        report["hidden_pending_meshes"] = pending
        report["lakefront_statue_framing"] = statue_frame
        report["lakefront_direction_arrow_framing"] = frame_bounds(scene, cameras["03"], arrow_points)
    report.update(tower_sightline=entrance, plaza_wheel_sightline=plaza,
                  main_street_wheel_framing=street_frame, lakefront_wheel_framing=lakefront_frame,
                  sightline_source="occluder meshes only; wheel assembly excluded",
                  plinth_arrow="toward entrance (-N)", capsules_excluded_from_reference_renders=len(people),
                  camera_eye_positions_m={name: list(cameras[name].location) for name in ("02", "03")})
    encoded = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    if opts.report:
        opts.report.write_text(encoded, encoding="utf-8")
    if opts.save_contract:
        scene["whitebox_contract_json"] = encoded
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=bpy.data.filepath, compress=True)
    print(encoded, end="")


if __name__ == "__main__":
    main()
