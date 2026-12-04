"""Prepare a Blender fitting workspace for the S06 art mesh, in installed metres.

Run with blender -b --factory-startup -P this_file -- --output F.blend.
After downloading from Tripo, supply --raw F.glb. Its bounding box, major
horizontal axes and original SHA are recorded. Fit only from measured axle and
metal rim coordinates in that unmodified import, never from the total bounds
which include stairs, cabin roofs and station railings.
"""
import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector


ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / "output/main-park-v5/production-art/ferris"
MEASUREMENTS = ROOT / "output/main-park-v5/ride-scale-review/ferris-runtime-checks.json"
BASELINE = ROOT / "assets/production/world-v1/ride-scale-v5/ferris.blend"
INSTALL_SCALE = 2.75


def add_collection(scene, name):
    collection = bpy.data.collections.new(name)
    scene.collection.children.link(collection)
    return collection


def marker(collection, name, point, shape, size, color):
    obj = bpy.data.objects.new(name, None)
    collection.objects.link(obj)
    obj.empty_display_type = shape
    obj.empty_display_size = size
    obj.location = point
    obj.color = color
    obj.show_name = False
    return obj


def checksum(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def prepare():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--raw", type=Path)
    parser.add_argument("--hub", type=float, nargs=3, metavar=("X", "Y", "Z"))
    parser.add_argument("--rim", type=float, nargs=3, metavar=("X", "Y", "Z"))
    parser.add_argument("--yaw-degrees", type=float, default=0)
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    if bool(args.hub) != bool(args.rim) or (args.hub and not args.raw):
        parser.error("--hub and --rim need the same raw imported GLB")
    output = args.output.resolve()
    if output.suffix.lower() != ".blend" or output in {BASELINE.resolve(), args.raw and args.raw.resolve()}:
        parser.error("output must be a separate .blend workspace")
    if output.exists():
        parser.error("choose a new file version to preserve existing artist edits")
    base_report = json.loads(MEASUREMENTS.read_text(encoding="utf-8"))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"

    # Load only existing object transforms from the tested mechanism. The fit
    # file carries no meshes from that wheel, so export cannot duplicate them.
    names = ["ride-ferris", "rotor"] + [
        f"{prefix}-ferris-{i:02}" for i in range(8) for prefix in ("cabin_pivot", "seat")
    ]
    with bpy.data.libraries.load(str(BASELINE), link=False) as (src, dest):
        if any(name not in src.objects for name in names):
            raise ValueError("mechanical baseline missing named joint or hip marker")
        dest.objects = names
    source_objects = {obj.name: obj for obj in dest.objects}
    temporary = add_collection(scene, "ENGINEERING_READ_ONLY")
    for obj in source_objects.values():
        temporary.objects.link(obj)
    scene.frame_set(0)
    ground = source_objects["ride-ferris"].matrix_world.translation.copy()
    coordinates = {
        name: (obj.matrix_world.translation-ground) * INSTALL_SCALE
        for name, obj in source_objects.items()
    }
    for obj in list(temporary.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.collections.remove(temporary)
    bpy.data.orphans_purge(do_recursive=True)

    joints = add_collection(scene, "01 • RULED CONTACTS — metres")
    radius = base_report["diameterMetres"] / 2
    axle = coordinates["rotor"]
    top = marker(joints, "Nominal outer rim • 87.04 m", axle, "CIRCLE", radius, (1,.59,.10,1))
    top.rotation_euler.x = math.pi/2
    marker(joints, "Fixed ground at A-frame footing", (0,0,0), "PLAIN_AXES", 2, (.5,1,.6,1))
    marker(joints, "AXLE • static support and rim rotation", axle, "ARROWS", 3, (1,.48,.13,1))
    for i in range(8):
        for prefix, size, color in (("cabin_pivot",.6,(1,.6,.2,1)),("seat",.42,(.2,.85,1,1))):
            name = f"{prefix}-ferris-{i:02}"
            marker(joints, name, coordinates[name], "SPHERE", size, color)
    marker(joints, "Station finished floor", (0,0,base_report["fixedPlatformY"]-4),
           "PLAIN_AXES", 3, (.4,.9,.5,1))
    image = bpy.data.images.load(str(ART / "jimeng-wheel-reference.png"))
    image.pack()
    reference = add_collection(scene, "02 • ART REFERENCE — hidden from render")
    board = marker(reference, "S06 • selected isolated wheel", (105,4,55),
                   "IMAGE", 80, (1,1,1,1))
    board.data = image
    board.rotation_euler.x = math.pi/2
    reference.hide_render = True

    report = {"mechanicalBaselineSha":base_report["asset"]["sha256"],
              "worldDiameterMetres":radius*2,
              "artistAxes":"Blender X east, Y north, Z up, origin on ground under hub",
              "targetAxle":list(axle),"targets":{k:list(v) for k,v in coordinates.items()},
              "sourceImageSha":checksum(ART/"jimeng-wheel-reference.png"),
              "stage":"mechanical guide and art reference only"}
    if args.raw:
        raw = args.raw.resolve(strict=True)
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(raw), import_pack_images=True)
        imported = set(bpy.data.objects) - before
        meshes = [obj for obj in imported if obj.type == "MESH"]
        if not meshes:
            raise ValueError("no physical meshes in raw Tripo download")
        vertex_sets = []
        triangles = 0
        for obj in meshes:
            points = np.empty(len(obj.data.vertices)*3, dtype=np.float32)
            obj.data.vertices.foreach_get("co", points)
            transform = np.array(obj.matrix_world, dtype=float)
            vertex_sets.append(points.reshape(-1,3) @ transform[:3,:3].T + transform[:3,3])
            obj.data.calc_loop_triangles()
            triangles += len(obj.data.loop_triangles)
        points = np.concatenate(vertex_sets)
        layer = add_collection(scene, "03 • TRIPO source — non-destructive artist placement")
        anchor = marker(layer, "Raw Tripo fit • rigid master transformation", (0,0,0),
                        "PLAIN_AXES", .4, (.27,.8,.95,1))
        for obj in imported:
            for col in list(obj.users_collection):
                col.objects.unlink(obj)
            layer.objects.link(obj)
            if not obj.parent:
                obj.parent = anchor
        report.update(stage="raw imported; fit awaits measured axle and metal rim",
                      rawSha=checksum(raw),rawMeshes=len(meshes),rawTriangles=triangles,
                      rawBounds={"min":points.min(axis=0).tolist(),"max":points.max(axis=0).tolist()})
        if args.hub:
            source_hub = Vector(args.hub)
            spin = Matrix.Rotation(math.radians(args.yaw_degrees),4,"Z")
            radial = spin.to_3x3() @ (Vector(args.rim)-source_hub)
            source_radius = math.hypot(radial.x,radial.z)
            if source_radius <= .000001 or abs(radial.y) > .2*source_radius:
                raise ValueError("rim landmark must lie in the wheel plane; check source axes")
            scale = radius/source_radius
            anchor.matrix_world = (Matrix.Translation(axle) @ spin @ Matrix.Scale(scale,4)
                                   @ Matrix.Translation(-source_hub))
            report.update(stage="fitted raw mesh; moving shell separation and runtime QA pending",
                          measuredRawHub=args.hub,measuredRawRim=args.rim,
                          yawDegrees=args.yaw_degrees,metresPerSourceUnit=scale)
    scene["stage"] = report["stage"]
    scene["target_diameter_m"] = 2*radius
    scene["target_seats"] = 8
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)
    output.with_suffix(".json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")
    print("Wheel art stage", report["stage"], output)


prepare()
