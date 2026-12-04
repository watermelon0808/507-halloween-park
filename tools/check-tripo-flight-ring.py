"""Align and measure an imported flight ring without modifying the raw GLB.

Blender -b --factory-startup --python-exit-code 1 --python tools/check-tripo-flight-ring.py -- \
  --input candidate.glb --output-dir flight-ring-review

Blender's coordinates are east/north/up. The review benchmarks the 10 m outer ring,
9.2 m bore, 12 m centre height, and 12 m between the two foundations. A failed
candidate still gets a report and editable review. This tool never exports GLB.
"""

import argparse
import hashlib
import json
import math
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree
import numpy as np


CENTER = Vector((0, 56, 16.064))
FLOOR = 4.064
OUTER_RADIUS = 5.0
INNER_RADIUS = 4.6
FOOT_SPACING = 12.0
RADIAL_TOLERANCE = 0.025
ANGLES = tuple(i * math.tau / 144 for i in range(144))
RIM_ANGLES = tuple(angle for angle in ANGLES if math.sin(angle) >= -0.45)
ARTIFACTS = ("flight-ring-alignment.blend", "cad-front.png", "three-quarter.png", "inspection.json")


def options():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True, help="Raw GLB")
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--rotate-deg", nargs=3, type=float, default=(0, 0, 0),
                        help="Pre-rotation in Blender XYZ axes for a tilted or sideways model")
    parser.add_argument("--yaw-deg", type=float, help="Override automatic yaw after pre-rotation")
    parser.add_argument("--source-center", nargs=3, type=float,
                        help="Rim centre in original Blender import coordinates, before alignment")
    parser.add_argument("--source-diameter", type=float, help="Override estimated outer diameter")
    parser.add_argument("--preserve-units", action="store_true", help="Skip uniform scaling")
    parser.add_argument("--exclude", action="append", default=[], metavar="NAME",
                        help="Hide a named object/subtree from alignment and renders; retained in raw import")
    return parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])


def sha256(path):
    with path.open("rb") as src:
        return hashlib.file_digest(src, "sha256").hexdigest()


def group(scene, name):
    collection = bpy.data.collections.new(name)
    scene.collection.children.link(collection)
    return collection


def geometry(objects):
    """Read imported triangles and world-space vertices used by the drawing and QA."""
    points, triangles = [], []
    for obj in objects:
        mesh = obj.data
        start = len(points)
        points.extend(tuple(obj.matrix_world @ vert.co) for vert in mesh.vertices)
        mesh.calc_loop_triangles()
        triangles.extend(tuple(start + i for i in tri.vertices) for tri in mesh.loop_triangles)
    if not triangles or not np.isfinite(points).all():
        raise ValueError("The import has no finite mesh triangles to measure")
    return np.asarray(points), triangles


def transform(points, matrix):
    return points @ np.asarray(matrix.to_3x3()).T + np.asarray(matrix.translation)


def view_of(points, triangles):
    tree = BVHTree.FromPolygons(points.tolist(), triangles, all_triangles=True)
    minimum, maximum = float(points[:, 1].min()), float(points[:, 1].max())
    start = minimum - max(1.0, maximum - minimum)
    return lambda x, z: tree.ray_cast((x, start, z), (0, 1, 0))[0] is not None


def parent_names(obj):
    while obj is not None:
        yield obj.name
        obj = obj.parent


def continuous_bore(points, triangles):
    """Minimum distance to the projected triangle union, independent of ray spacing."""
    tri = points[np.asarray(triangles)][:, :, [0, 2]] - np.asarray((CENTER.x, CENTER.z))
    following = np.roll(tri, -1, axis=1)
    vectors = following - tri
    signed = tri[:, :, 0] * following[:, :, 1] - tri[:, :, 1] * following[:, :, 0]
    encloses_center = np.abs(signed.sum(axis=1)) > 1e-12
    encloses_center &= (signed >= -1e-12).all(axis=1) | (signed <= 1e-12).all(axis=1)
    if encloses_center.any():
        return 0.0
    lengths2 = (vectors*vectors).sum(axis=2)
    fraction = np.clip(-(tri*vectors).sum(axis=2) / np.maximum(lengths2, 1e-30), 0, 1)
    nearest = tri + fraction[:, :, None] * vectors
    return float(np.sqrt((nearest*nearest).sum(axis=2).min()))


def estimate(points, triangles):
    low, high = np.quantile(points[:, 2], [0.002, 0.998])
    upper = points[points[:, 2] > low + 0.47 * (high - low)]
    if len(upper) < 3:
        raise ValueError("Cannot estimate upright rim. Supply pre-rotation and/or source dimensions.")
    left, right = np.quantile(upper[:, 0], [0.005, 0.995])
    radius = (right - left) / 2
    if radius <= 1e-5:
        raise ValueError("Rim is edge-on. Supply --rotate-deg or --yaw-deg.")
    cx = (left + right) / 2
    cz = high - radius
    hit = view_of(points, triangles)
    for _ in range(3):
        outline = []
        for angle in RIM_ANGLES[::3]:
            x, z = math.cos(angle), math.sin(angle)
            candidates = np.linspace(radius * 1.28, radius * 0.76, 67)
            for outside, distance in zip(candidates, candidates[1:]):
                if not hit(cx + distance * x, cz + distance * z):
                    continue
                for _ in range(7):
                    between = (outside + distance) / 2
                    if hit(cx + between * x, cz + between * z):
                        distance = between
                    else:
                        outside = between
                outline.append((distance * x, distance * z))
                break
        if len(outline) < len(RIM_ANGLES[::3]) * 0.65:
            return Vector((cx, float(np.median(upper[:, 1])), cz)), radius, "bounds fallback"
        x, z = np.asarray(outline).T
        off_x, off_z, squared = np.linalg.lstsq(
            np.column_stack((2 * x, 2 * z, np.ones(len(x)))), x*x + z*z, rcond=None
        )[0]
        cx, cz = cx + off_x, cz + off_z
        radius = float(math.sqrt(max(0, squared + off_x*off_x + off_z*off_z)))
        if radius <= 1e-5:
            raise ValueError("Rim fitting returned zero radius. Supply manual centre and diameter.")
    belt = np.abs(np.hypot(points[:, 0] - cx, points[:, 2] - cz) - radius) <= radius * 0.12
    depth = np.quantile(points[belt if belt.any() else slice(None), 1], [0.025, 0.975])
    return Vector((cx, float(depth.mean()), cz)), radius, "upper arc circle fit"


def measure(points, triangles):
    hit = view_of(points, triangles)
    cx, _, cz = CENTER
    # A bore can have a disc or a crossbar while retaining a perfectly round outline.
    # Test an interior lattice and angular rays through the whole model depth.
    step = 0.12
    indices = range(-int(INNER_RADIUS / step), int(INNER_RADIUS / step) + 1)
    bore = [(i * step, j * step) for i in indices for j in indices
            if math.hypot(i * step, j * step) < INNER_RADIUS - RADIAL_TOLERANCE]
    bore.extend(((INNER_RADIUS - RADIAL_TOLERANCE) * math.cos(a),
                 (INNER_RADIUS - RADIAL_TOLERANCE) * math.sin(a)) for a in ANGLES)
    blocked = [(round(x, 5), round(z, 5)) for x, z in bore if hit(cx + x, cz + z)]
    bore_radius = continuous_bore(points, triangles)
    outside, missing_rim, outer_samples = [], [], []
    for angle in RIM_ANGLES:
        x, z = math.cos(angle), math.sin(angle)
        radii = np.arange(4.35, 5.55, 0.0125)
        band = [float(r) for r in radii if hit(cx + r*x, cz + r*z)]
        if band:
            outer_samples.append(max(band))
        if not any(INNER_RADIUS <= r <= OUTER_RADIUS for r in band):
            missing_rim.append(round(math.degrees(angle), 2))
        if any(r > OUTER_RADIUS + RADIAL_TOLERANCE for r in band):
            outside.append(round(math.degrees(angle), 2))
    # Inspect projected vertices beyond the radial scan as well; large details can sit
    # between the angular samples. Feet and braces below the inspected arc are expected.
    radial = np.hypot(points[:, 0] - cx, points[:, 2] - cz)
    upper = (points[:, 2] - cz >= -0.45 * radial) & (radial > OUTER_RADIUS + RADIAL_TOLERANCE)
    protrusions = int(np.count_nonzero(upper))
    lowest = float(points[:, 2].min())
    supports = points[points[:, 2] <= lowest + 0.06]
    feet = []
    for sign in (-1, 1):
        foot = supports[(supports[:, 0] - cx) * sign > 0.5]
        if len(foot):
            x, y = (foot[:, :2].max(axis=0) + foot[:, :2].min(axis=0)) / 2
            feet.append((float(x), float(y), float(foot[:, 2].min())))
    spacing = math.dist(feet[1][:2], feet[0][:2]) if len(feet) == 2 else None
    measured_diameter = 2 * max(outer_samples) if outer_samples else None
    passes = {
        "boreSampledClear": not blocked,
        "continuousBoreConforms": bore_radius >= INNER_RADIUS - RADIAL_TOLERANCE,
        "innerDiameterConforms": abs(bore_radius - INNER_RADIUS) <= RADIAL_TOLERANCE,
        "outerArcPresent": not missing_rim,
        "outerEnvelopeClear": not outside and protrusions == 0,
        "outerDiameterConforms": measured_diameter is not None
        and abs(measured_diameter - 2 * OUTER_RADIUS) <= 2 * RADIAL_TOLERANCE,
        "foundationsAtDatum": len(feet) == 2 and all(abs(foot[2] - FLOOR) <= 0.06 for foot in feet),
        "supportSpacingConforms": spacing is not None and abs(spacing - FOOT_SPACING) <= 0.10,
    }
    return {
        "sampledGeometryPass": all(passes.values()), "checks": passes,
        "boundsMinimum": points.min(axis=0).tolist(), "boundsMaximum": points.max(axis=0).tolist(),
        "sampledOuterDiameter": measured_diameter,
        "projectedInscribedDiameter": 2 * bore_radius,
        "exactNominalBoreClear": bore_radius >= INNER_RADIUS - 1e-6,
        "radialScanStep": 0.0125, "radialTolerance": RADIAL_TOLERANCE,
        "boreLatticeStep": step, "boreRayCount": len(bore),
        "boreBlockedRayCount": len(blocked), "firstBoreBlockOffsetsEastUp": blocked[:20],
        "outerArcRayCount": len(RIM_ANGLES), "outsideArcAtDegrees": outside,
        "missingRimAtDegrees": missing_rim, "outsideUpperArcVertexCount": protrusions,
        "lowestVertex": lowest, "foundationCenters": feet,
        "foundationSpacing": spacing, "rimCenterAboveLowestVertex": float(cz - lowest),
    }


def mesh_health(objects):
    results = []
    for mesh in {obj.data for obj in objects}:
        bm = bmesh.new()
        bm.from_mesh(mesh)
        results.append({
            "name": mesh.name, "vertices": len(bm.verts), "triangles": len(mesh.loop_triangles),
            "boundaryEdges": sum(edge.is_boundary for edge in bm.edges),
            "nonManifoldEdges": sum(not edge.is_manifold and not edge.is_boundary for edge in bm.edges),
            "inconsistentWindingEdges": sum(edge.is_manifold and not edge.is_contiguous for edge in bm.edges),
            "zeroAreaFaces": sum(face.calc_area() <= 1e-14 for face in bm.faces),
            "uvLayers": list(mesh.uv_layers.keys()), "materials": [mat.name for mat in mesh.materials if mat],
        })
        bm.free()
    return sorted(results, key=lambda entry: entry["name"])


def guide_line(collection, name, points, material, closed=False):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution = "3D", 0.012, 1
    line = curve.splines.new("POLY")
    line.points.add(len(points) - 1)
    for point, coordinates in zip(line.points, points):
        point.co = (*coordinates, 1)
    line.use_cyclic_u = closed
    curve.materials.append(material)
    collection.objects.link(bpy.data.objects.new(name, curve))


def build_guides(collection, front):
    cyan = bpy.data.materials.new("CAD • outer Ø10 m / floor")
    cyan.diffuse_color = (0.03, 0.80, 0.88, 1)
    amber = bpy.data.materials.new("CAD • inner Ø9.2 m / foundations")
    amber.diffuse_color = (1, 0.45, 0.04, 1)
    for radius, material in ((OUTER_RADIUS, cyan), (INNER_RADIUS, amber)):
        points = [(CENTER.x + radius*math.cos(a), front, CENTER.z + radius*math.sin(a)) for a in ANGLES]
        guide_line(collection, material.name, points, material, closed=True)
    guide_line(collection, "Paving datum", [(-7.2, front, FLOOR), (7.2, front, FLOOR)], cyan)
    guide_line(collection, "Centre vertical datum", [(0, front, FLOOR), (0, front, CENTER.z+0.2)], cyan)
    for x in (-FOOT_SPACING/2, FOOT_SPACING/2):
        guide_line(collection, f"Foundation {x} m", [(x, front, FLOOR-0.18), (x, front, FLOOR+0.3)], amber)


def camera(scene, name, target, offset, ortho=None):
    data = bpy.data.cameras.new(name)
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = target + Vector(offset)
    obj.rotation_euler = (target - obj.location).to_track_quat("-Z", "Y").to_euler()
    if ortho:
        data.type, data.ortho_scale = "ORTHO", ortho
    else:
        data.lens = 48
    return obj


def render_previews(scene, points, guides, out):
    # Readable comparison with aspect framing shared by candidates. Three-quarter
    # mode uses original textures and omits all CAD objects.
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x, scene.render.resolution_y = 1200, 1000
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"
    shading = scene.display.shading
    shading.light, shading.color_type = "STUDIO", "MATERIAL"
    shading.background_type, shading.background_color = "WORLD", (0.07, 0.08, 0.10)
    scene.world = bpy.data.worlds.new("Review backdrop")
    scene.world.color = (0.07, 0.08, 0.10)
    shading.show_shadows = True
    shading.show_cavity = True
    min_z, max_z = min(FLOOR, points[:, 2].min()), max(CENTER.z + OUTER_RADIUS, points[:, 2].max())
    width = max(14.4, 2 * max(abs(points[:, 0] - CENTER.x)))
    view_size = 1.13 * max(width, 1.2 * (max_z - min_z))
    target = Vector((CENTER.x, CENTER.y, float((min_z + max_z) / 2)))
    front = camera(scene, "CAD front", target, (0, -90, 0), view_size)
    quarter = camera(scene, "Material three-quarter", target, (view_size*.67, -view_size*1.36, view_size*.28))
    for shot, path, cad in ((front, "cad-front.png", True), (quarter, "three-quarter.png", False)):
        scene.camera = shot
        guides.hide_render = not cad
        shading.color_type = "MATERIAL" if cad else "TEXTURE"
        scene.render.filepath = str(out / path)
        bpy.ops.render.render(write_still=True)
    scene.camera = front
    guides.hide_render = False
    shading.color_type = "MATERIAL"


def main():
    if not bpy.app.background:
        raise RuntimeError("Use a separate headless Blender process to protect the open project")
    args = options()
    raw, out = args.input.resolve(strict=True), args.output_dir.resolve()
    with raw.open("rb") as stream:
        if raw.suffix.lower() != ".glb" or stream.read(4) != b"glTF":
            raise ValueError("Expected a binary glTF (.glb) input")
    if any((out / filename).exists() for filename in ARTIFACTS):
        raise FileExistsError("Use a fresh output folder. Existing review files are protected.")
    if args.source_diameter is not None and args.source_diameter <= 0:
        raise ValueError("--source-diameter must be positive")
    fingerprint = sha256(raw)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.import_scene.gltf(filepath=str(raw))
    scene = bpy.context.scene
    source = group(scene, "01 • Original Tripo import (hidden)")
    aligned = group(scene, "02 • Aligned review candidate")
    guides = group(scene, "03 • CAD overlay (display only)")
    bpy.context.view_layer.update()
    imported = list(scene.objects)
    unmatched = set(args.exclude) - {obj.name for obj in imported}
    if unmatched:
        raise ValueError(f"Excluded object names absent from GLB: {', '.join(sorted(unmatched))}")
    meshes = [obj for obj in imported if obj.type == "MESH"
              and not any(name in args.exclude for name in parent_names(obj))]
    points, triangles = geometry(meshes)
    pre = Euler(tuple(math.radians(value) for value in args.rotate_deg), "XYZ").to_matrix().to_4x4()
    upright = transform(points, pre)
    levels = np.quantile(upright[:, 2], [0.002, 0.998])
    upper = upright[upright[:, 2] > levels[0] + 0.47 * (levels[1] - levels[0]), :2]
    if args.yaw_deg is None and len(upper) < 3:
        raise ValueError("Cannot estimate horizontal ring axis. Supply --yaw-deg.")
    if args.yaw_deg is None:
        axis = np.linalg.eigh(np.cov(upper, rowvar=False))[1][:, -1]
        if axis[0] < 0:
            axis = -axis
        yaw = -math.atan2(float(axis[1]), float(axis[0]))
    else:
        yaw = math.radians(args.yaw_deg)
    rotation = Matrix.Rotation(yaw, 4, "Z") @ pre
    oriented = transform(points, rotation)
    if args.source_center is not None and args.source_diameter is not None:
        center, radius, method = rotation @ Vector(args.source_center), args.source_diameter / 2, "manual"
    else:
        center, radius, method = estimate(oriented, triangles)
        if args.source_center is not None:
            center = rotation @ Vector(args.source_center)
        if args.source_diameter is not None:
            radius = args.source_diameter / 2
    scale = 1.0 if args.preserve_units else OUTER_RADIUS / radius
    matrix = Matrix.Translation(CENTER) @ Matrix.Scale(scale, 4) @ Matrix.Translation(-center) @ rotation
    measured = transform(points, matrix)
    qa = measure(measured, triangles)
    qa.update({
        "purpose": "Alignment and CAD review of the imported mesh in the flight direction",
        "input": str(raw), "inputBytes": raw.stat().st_size, "inputSha256": fingerprint,
        "blender": bpy.app.version_string, "units": "metres, Blender east/north/up",
        "targetCenter": list(CENTER), "pavingDatum": FLOOR, "targetOuterDiameter": 10,
        "targetInnerDiameter": 9.2, "targetFoundationSpacing": FOOT_SPACING,
        "sourceFit": method, "sourceCenterUsed": list(rotation.inverted() @ center),
        "sourceDiameterUsed": radius * 2, "preRotationDegrees": args.rotate_deg,
        "yawDegrees": math.degrees(yaw), "uniformScale": scale,
        "transformRows": [list(row) for row in matrix], "excludedNames": args.exclude,
        "meshObjects": len(meshes), "triangles": len(triangles), "meshHealth": mesh_health(meshes),
    })
    review_materials = {}
    for obj in meshes:
        copy = obj.copy()
        copy.data = obj.data.copy()
        copy.name = f"Aligned • {obj.name}"
        copy.parent = None
        for index, original in enumerate(obj.data.materials):
            if original is not None:
                if original not in review_materials:
                    review_materials[original] = original.copy()
                copy.data.materials[index] = review_materials[original]
        aligned.objects.link(copy)
        copy.matrix_world = matrix @ obj.matrix_world
    for obj in imported:
        for collection in tuple(obj.users_collection):
            collection.objects.unlink(obj)
        source.objects.link(obj)
    source.hide_viewport = source.hide_render = True
    build_guides(guides, float(measured[:, 1].min()) - 0.18)
    out.mkdir(parents=True, exist_ok=True)
    render_previews(scene, measured, guides, out)
    if sha256(raw) != fingerprint:
        raise RuntimeError("Input changed during review. Rerun with a stable source GLB.")
    qa["inputUnchanged"] = True
    scene["flight_ring_inspection"] = json.dumps(qa, ensure_ascii=False)
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(out / ARTIFACTS[0]))
    (out / ARTIFACTS[-1]).write_text(json.dumps(qa, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"FLIGHT_RING_INSPECTION {out / ARTIFACTS[-1]} geometry={qa['sampledGeometryPass']}", flush=True)


if __name__ == "__main__":
    main()
