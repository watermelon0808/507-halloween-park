"""Inspect and size the Tripo-generated Twilight Park gate without modifying the original GLB."""
import argparse
from collections import deque
import hashlib
import json
import math
from pathlib import Path
from statistics import median
import sys
from tempfile import TemporaryDirectory

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

FLOOR = 4.064
OPENING_WIDTH = 14.0
ARCH_SPRING = 10.4
ARCH_CROWN = 17.4
GATE_FRONT = -25.0
NOMINAL_HEIGHT = 32.086


def fingerprint(path):
    return {"file": path.name, "bytes": path.stat().st_size, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}


def take_model(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.import_scene.gltf(filepath=str(path))
    scene = bpy.context.scene
    bpy.context.view_layer.update()
    candidates = [obj for obj in scene.objects if obj.type == "MESH" and not any(
        group.name.startswith("glTF_not_exported") for group in obj.users_collection)]
    if not candidates:
        raise RuntimeError("Tripo file has no visible mesh")
    # Bake the mesh world transform from the import before removing non-mesh wrapper nodes.
    world_matrices = {obj: obj.matrix_world.copy() for obj in candidates}
    for obj, world in world_matrices.items():
        obj.parent = None
        if obj.data.users > 1:
            obj.data = obj.data.copy()
        obj.data.transform(world)
        obj.matrix_world = Matrix.Identity(4)
        obj.data.update()
    for obj in list(scene.objects):
        if obj not in candidates:
            bpy.data.objects.remove(obj, do_unlink=True)
    return scene, candidates


def model_bounds(objects):
    vertices = [vertex.co for obj in objects for vertex in obj.data.vertices]
    return tuple(map(min, zip(*vertices))), tuple(map(max, zip(*vertices)))


def model_triangles(objects):
    vertices, faces = [], []
    for obj in objects:
        data = obj.data
        offset = len(vertices)
        vertices += [tuple(v.co) for v in data.vertices]
        data.calc_loop_triangles()
        faces += [tuple(offset + i for i in p.vertices) for p in data.loop_triangles]
    return vertices, faces


def edge_audit(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    bm.verts.index_update()
    seen, islands = set(), []
    for vert in bm.verts:
        if vert.index in seen:
            continue
        queue = deque([vert])
        seen.add(vert.index)
        vertices = []
        while queue:
            here = queue.popleft()
            vertices.append(here)
            for edge in here.link_edges:
                other = edge.other_vert(here)
                if other.index not in seen:
                    seen.add(other.index)
                    queue.append(other)
        if len(vertices) >= 4:
            lo = tuple(map(min, zip(*(v.co for v in vertices))))
            hi = tuple(map(max, zip(*(v.co for v in vertices))))
            islands.append({"vertices": len(vertices), "lo": lo, "hi": hi})
    small = [f for f in bm.faces if f.calc_area() < 1e-11]
    edges = {
        "boundaryEdges": sum(edge.is_boundary for edge in bm.edges),
        "edgesWithMoreThanTwoFaces": sum(len(edge.link_faces) > 2 for edge in bm.edges),
        "looseEdges": sum(edge.is_wire for edge in bm.edges),
        "isolatedVertices": sum(not vert.link_edges for vert in bm.verts),
        "nearZeroAreaFaces": len(small),
        "islandsAtLeastFourVertices": len(islands),
        "largestIslands": sorted(islands, key=lambda d: d["vertices"], reverse=True)[:12],
    }
    bm.free()
    return edges


def inspect(objects):
    lo, hi = model_bounds(objects)
    result = {"bounds": {"lo": lo, "hi": hi, "dimensions": [hi[i] - lo[i] for i in range(3)]},
              "triangleCount": 0, "objects": [], "materials": [], "images": []}
    seen_materials, seen_images = set(), set()
    for obj in objects:
        data = obj.data
        data.calc_loop_triangles()
        count = len(data.loop_triangles)
        result["objects"].append({"name": obj.name, "vertices": len(data.vertices), "triangles": count,
                                  "uvs": [layer.name for layer in data.uv_layers], **edge_audit(obj)})
        result["triangleCount"] += count
        for mat in obj.data.materials:
            if mat is None or mat.name in seen_materials:
                continue
            seen_materials.add(mat.name)
            inputs = {}
            maps = []
            if mat.use_nodes:
                for node in mat.node_tree.nodes:
                    if node.type == "BSDF_PRINCIPLED":
                        for channel in ("Metallic", "Roughness", "Alpha", "Emission Strength"):
                            field = node.inputs.get(channel)
                            if field:
                                inputs[channel] = "linked" if field.is_linked else field.default_value
                    if node.type == "TEX_IMAGE" and node.image:
                        maps.append(node.image.name)
                        img = node.image
                        if img.name not in seen_images:
                            result["images"].append({"name": img.name, "size": list(img.size),
                                                     "colorspace": img.colorspace_settings.name,
                                                     "packed": bool(img.packed_file)})
                            seen_images.add(img.name)
            result["materials"].append({"name": mat.name, "inputs": inputs, "textureImages": maps})
    return result


def sample_span(tree, west, east, height, origin, depth, samples):
    clear = []
    for i in range(samples + 1):
        x = west + (east - west) * i / samples
        impact = tree.ray_cast((x, origin, height), (0, 1, 0), depth)[0]
        if impact is None:
            clear.append(i)
    groups, group = [], []
    for i in clear:
        if group and group[-1] + 1 != i:
            groups.append(group)
            group = []
        group.append(i)
    if group:
        groups.append(group)
    result = []
    for group in groups:
        if group[0] == 0 or group[-1] == samples or len(group) < 3:
            continue
        lo = west + (east - west) * group[0] / samples
        hi = west + (east - west) * group[-1] / samples
        result.append({"left": lo, "right": hi, "center": (lo + hi) / 2, "width": hi - lo})
    return sorted(result, key=lambda d: d["width"], reverse=True)


def source_opening(objects):
    vertices, triangles = model_triangles(objects)
    lo, hi = model_bounds(objects)
    aperture_candidates = []
    for yaw in (0, 45, 90, 135):
        transform = Matrix.Rotation(math.radians(yaw), 3, "Z")
        coords = [transform @ Vector(v) for v in vertices]
        a, b = tuple(map(min, zip(*coords))), tuple(map(max, zip(*coords)))
        tree = BVHTree.FromPolygons(coords, triangles, all_triangles=True)
        full = b[2] - a[2]
        rows = [
            {"relativeHeight": h,
             "interiorClearSpans": sample_span(tree, a[0], b[0], a[2] + full * h,
                                               a[1] - full, b[1] - a[1] + 2 * full, 256)}
            for h in (.02, .055, .105, .18, .25, .31, .37, .41, .45, .55)]
        aperture_candidates.append({"yawOrOppositeDegrees": yaw, "height": full,
                                    "width": b[0] - a[0], "samples": rows})
    return aperture_candidates


def transform_opening(objects, args):
    yaw = Matrix.Rotation(math.radians(args.yaw), 4, "Z")
    for obj in objects:
        obj.data.transform(yaw)
    lo, hi = model_bounds(objects)
    total = hi[2] - lo[2]
    if total <= .001:
        raise ValueError("Model height is too small to calibrate")
    normal_scale = NOMINAL_HEIGHT / total
    points, faces = model_triangles(objects)
    tree = BVHTree.FromPolygons(points, faces, all_triangles=True)
    raw_front_probe = lo[1] - total
    raw_depth = hi[1] - lo[1] + 2 * total
    center = (lo[0] + hi[0]) / 2
    raw_width = hi[0] - lo[0]
    samples = []
    for h in (.12, .91, 1.6, 1.83, 2.5):
        measures = sample_span(tree, lo[0], hi[0], lo[2] + h / normal_scale, raw_front_probe, raw_depth, 1400)
        spans = [span for span in measures if abs(span["center"] - center) < .18 * raw_width]
        if spans:
            samples.append(spans[0])
    measured = None
    if len(samples) == 5:
        left = max(span["left"] for span in samples)
        right = min(span["right"] for span in samples)
        if right > left:
            measured = {"left": left, "right": right, "center": (left + right) / 2, "width": right - left}
    x_offset = measured["center"] if measured else center
    width_fix = (OPENING_WIDTH + .03) / measured["width"] if measured else normal_scale
    # Avoid distorting the whole castle if the generator returned a blocked or misshapen doorway.
    if not .76 <= width_fix / normal_scale <= 1.24:
        width_fix = normal_scale
    height_fix = normal_scale
    if measured:
        crown_h = lo[2] + 1.6 / normal_scale
        for i in range(1, 501):
            height = lo[2] + (i / 500) * total
            if height <= crown_h:
                continue
            if tree.ray_cast((x_offset, raw_front_probe, height), (0, 1, 0), raw_depth)[0] is not None:
                if height - lo[2] > .18 * total:
                    candidate = (ARCH_CROWN - FLOOR) / (height - lo[2])
                    if .83 <= candidate / normal_scale <= 1.17:
                        height_fix = candidate
                break
            crown_h = height
    facade = [tree.ray_cast((x_offset + fraction * raw_width, raw_front_probe, lo[2] + y * total),
                            (0, 1, 0), raw_depth)[0]
              for fraction in (-.23, -.20, .20, .23) for y in (.09, .15, .22)]
    raw_front = args.front_native
    if raw_front is None:
        valid_points = [v.y for v in facade if v is not None]
        raw_front = median(valid_points) if valid_points else lo[1]
    depth_fix = 14.9 / (hi[1] - lo[1])
    transform = Matrix.Translation((0, GATE_FRONT, FLOOR))
    for axis, value in enumerate((width_fix, depth_fix, height_fix)):
        scale_matrix = Matrix.Identity(4)
        scale_matrix[axis][axis] = value
        transform @= scale_matrix
    transform @= Matrix.Translation((-x_offset, -raw_front, -lo[2]))
    for obj in objects:
        obj.data.transform(transform)
        obj.data.update()
        obj["construction_zone"] = "Gate"
        obj["runtime_camera_occluder"] = True
        obj["cast_shadow"] = False
        obj["tripo_processed"] = True
    return {"yaw": args.yaw, "sourceFrontNative": raw_front, "mapping": [list(row) for row in transform],
            "rawOpeningAtPlayerHeight": measured, "xFittedFromOpenSpan": width_fix != normal_scale, "depthTarget": 14.9,
            "zFittedFromOpenCrown": height_fix != normal_scale}


def construction_aperture(objects):
    vertices, triangles = model_triangles(objects)
    bounds_min, bounds_max = model_bounds(objects)
    tree = BVHTree.FromPolygons(vertices, triangles, all_triangles=True)
    front = bounds_min[1] - 4
    reach = bounds_max[1] - front + 4
    side = OPENING_WIDTH / 2
    beams = [
        {"x": x, "height": h, "open": tree.ray_cast((x, front, h), (0, 1, 0), reach)[0] is None}
        for x in (-side + .02, -5.25, -3.5, -1.75, 0, 1.75, 3.5, 5.25, side - .02)
        for h in (FLOOR + .12, FLOOR + .91, FLOOR + 1.83, FLOOR + 2.5)
    ]
    middle = sample_span(tree, bounds_min[0] - .1, bounds_max[0] + .1, FLOOR + 1.65, front, reach, 1400)
    lower_crown = min((h / 100 + FLOOR for h in range(255, int((ARCH_CROWN - FLOOR + 3) * 100))
                       if tree.ray_cast((0, front, FLOOR + h / 100), (0, 1, 0), reach)[0] is not None), default=None)
    return {"beamGrid": beams, "openFeetAndHead": all(entry["open"] for entry in beams),
            "clearSpansAt162cm": middle, "centerCrownCollisionY": lower_crown,
            "minimumWalkWidthTargetM": OPENING_WIDTH, "crownTargetY": ARCH_CROWN}


def cut_archway(scene, objects):
    radius = OPENING_WIDTH / 2
    start = [(-radius, FLOOR - .6), (radius, FLOOR - .6)]
    start += [(radius * math.cos(j * math.pi / 64),
               ARCH_SPRING + (ARCH_CROWN - ARCH_SPRING) * math.sin(j * math.pi / 64)) for j in range(65)]
    size = len(start)
    old_lo, old_hi = model_bounds(objects)
    verts = [(x, n, z) for n in (old_lo[1] - .4, old_hi[1] + .4) for x, z in start]
    faces = [tuple(range(size)), tuple(range(2 * size - 1, size - 1, -1))]
    faces.extend((i + size, ((i + 1) % size) + size, (i + 1) % size, i) for i in range(size))
    geo = bpy.data.meshes.new("Specified 14 m round-vault cutter")
    geo.from_pydata(verts, [], faces)
    geo.update()
    cutter = bpy.data.objects.new("Cut only through 14 m passage", geo)
    scene.collection.objects.link(cutter)
    material = bpy.data.materials.new("Vault cut limestone")
    material.diffuse_color = (.32, .255, .187, 1)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = material.diffuse_color
    bsdf.inputs["Roughness"].default_value = .81
    geo.materials.append(material)
    for obj in objects:
        obj.data.materials.append(material)
        modifier = obj.modifiers.new("Clear 14 m physical opening", "BOOLEAN")
        modifier.operation, modifier.solver, modifier.object = "DIFFERENCE", "EXACT", cutter
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    bpy.data.objects.remove(cutter, do_unlink=True)


def clean_geometry(objects):
    changes = []
    for obj in objects:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        before = (len(bm.verts), len(bm.faces))
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.00002)
        bmesh.ops.dissolve_degenerate(bm, edges=list(bm.edges), dist=.00002)
        loose = [edge for edge in bm.edges if not edge.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context="EDGES")
        isolated = [vert for vert in bm.verts if not vert.link_edges]
        if isolated:
            bmesh.ops.delete(bm, geom=isolated, context="VERTS")
        if all(edge.is_manifold for edge in bm.edges):
            bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        after = (len(bm.verts), len(bm.faces))
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()
        changes.append({"name": obj.name, "verticesBefore": before[0], "verticesAfter": after[0],
                        "facesBefore": before[1], "facesAfter": after[1]})
    return changes


def weld_tripo_uv_boundaries(objects):
    """Weld coincident geometric border vertices before reduction while keeping per-loop UVs."""
    records = []
    for obj in objects:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        before = sum(edge.is_boundary for edge in bm.edges)
        candidates = [vertex for vertex in bm.verts if vertex.is_boundary]
        vertex_count = len(bm.verts)
        if candidates:
            bmesh.ops.remove_doubles(bm, verts=candidates, dist=.00012)
        after = sum(edge.is_boundary for edge in bm.edges)
        non_manifold = sum(len(edge.link_faces) > 2 for edge in bm.edges)
        records.append({"name": obj.name, "boundaryEdgesBefore": before, "boundaryEdgesAfter": after,
                        "mergedCoincidentVertices": vertex_count - len(bm.verts),
                        "edgesWithMoreThanTwoFacesAfter": non_manifold})
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()
    return records


def smooth_crown_relief(objects, measurements):
    """Raise the whole central relief by the measured difference, leaving towers and footings fixed."""
    original = measurements["centerCrownCollisionY"]
    if original is None or not 13.0 < original < 18.0:
        raise ValueError("The crown cannot be identified safely; inspect the source aperture before fitting")
    lift = ARCH_CROWN - original

    def smoothstep(a, b, values):
        scale = np.clip((values - a) / (b - a), 0, 1)
        return scale * scale * (3 - 2 * scale)

    for obj in objects:
        coords = np.empty(len(obj.data.vertices) * 3, dtype=np.float32)
        obj.data.vertices.foreach_get("co", coords)
        coords = coords.reshape((-1, 3))
        lateral = 1 - smoothstep(8.28, 12.87, np.abs(coords[:, 0]))
        vertical = smoothstep(6.82, original - .15, coords[:, 2])
        coords[:, 2] += lift * lateral * vertical
        obj.data.vertices.foreach_set("co", coords.ravel())
        obj.data.update()
    return {"oldCrownY": original, "targetCrownY": ARCH_CROWN, "centralLift": lift, "fixedTowersBeyondAbsX": 12.87,
            "fullyLiftedWithinAbsX": 8.28, "groundUnchangedBelowY": 6.82,
            "ringAndCrescentTranslation": "Rigid local center lift as a continuous part of the original mesh"}


def strip_ground_islands(objects):
    """Remove detached flat slabs spanning the full model base, leaving tower plinths."""
    raw_low, raw_high = model_bounds(objects)
    width, length, height = (raw_high[i] - raw_low[i] for i in range(3))
    records = []
    for obj in objects:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        visited, strip = set(), []
        for vertex in bm.verts:
            if vertex in visited:
                continue
            pending = [vertex]
            visited.add(vertex)
            island = []
            while pending:
                current = pending.pop()
                island.append(current)
                for edge in current.link_edges:
                    other = edge.other_vert(current)
                    if other not in visited:
                        visited.add(other)
                        pending.append(other)
            if len(island) < 4:
                continue
            lo = tuple(map(min, zip(*(v.co for v in island))))
            hi = tuple(map(max, zip(*(v.co for v in island))))
            if (hi[0] - lo[0] >= width * .78 and hi[1] - lo[1] >= length * .79
                    and hi[2] - lo[2] < .028 * height and hi[2] < raw_low[2] + height * .036):
                strip.extend(island)
                records.append({"sourceObject": obj.name, "vertices": len(island), "lo": lo, "hi": hi})
        if strip:
            bmesh.ops.delete(bm, geom=strip, context="VERTS")
            bm.to_mesh(obj.data)
            obj.data.update()
        bm.free()
    return records


def render_turntable(scene, objects, out, prefix, sized=False):
    lo, hi = model_bounds(objects)
    center = (Vector(lo) + Vector(hi)) * .5
    scale = max(hi[i] - lo[i] for i in range(3))
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 11
    scene.cycles.use_denoising = True
    preferences = bpy.context.preferences.addons["cycles"].preferences
    try:
        preferences.compute_device_type = "OPTIX"
        preferences.refresh_devices()
        devices = [device for device in preferences.devices if device.type == "OPTIX"]
        if devices:
            for device in preferences.devices:
                device.use = device in devices
            scene.cycles.device = "GPU"
    except (ValueError, TypeError, RuntimeError):
        pass
    scene.render.resolution_x, scene.render.resolution_y = 1250, 900
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    studio = bpy.data.collections.new("Orthographic model inspection")
    scene.collection.children.link(studio)
    world = bpy.data.worlds.new("Turntable neutral studio")
    world.use_nodes = True
    background = world.node_tree.nodes.get("Background")
    background.inputs["Color"].default_value = (.39, .44, .53, 1)
    background.inputs["Strength"].default_value = .67
    scene.world = world
    for name, xyz, rgb, energy in [
        ("Broad key", (1, -1.45, 1.36), (1, .92, .81), 8.4),
        ("Wide fill", (-1.21, -.79, .71), (.69, .83, 1), 3.6),
        ("Rim", (.27, .97, 1.22), (.90, .94, 1), 4.4),
    ]:
        data = bpy.data.lights.new(name, "AREA")
        data.color = rgb
        data.energy = energy * scale ** 2
        data.size = scale * .9
        obj = bpy.data.objects.new(name, data)
        studio.objects.link(obj)
        obj.location = center + scale * Vector(xyz)
        obj.rotation_euler = (center - obj.location).to_track_quat("-Z", "Y").to_euler()
    cam = bpy.data.cameras.new("Glass-free mesh inspection camera")
    cam.type = "ORTHO"
    vertical = (hi[2] - lo[2] + (hi[1] - lo[1]) * .10) * (1250 / 900)
    cam.ortho_scale = max(scale, vertical) * 1.15
    cam.clip_end = scale * 15
    holder = bpy.data.objects.new("Orthographic turntable", cam)
    studio.objects.link(holder)
    scene.camera = holder
    angles = [("south", 10, .12), ("east", 84, .12), ("north", 181, .12), ("west", 271, .12)]
    if sized:
        angles += [("south-arch-detail", 0, .025)]
    for label, angle, elevate in angles:
        t = math.radians(angle)
        offset = 1.64 * scale
        aim = center
        if label == "south-arch-detail":
            aim = Vector((0, (lo[1] + hi[1]) / 2, 10.3))
            cam.ortho_scale = 25.0
        holder.location = aim + Vector((math.sin(t) * offset, -math.cos(t) * offset, offset * elevate))
        holder.rotation_euler = (aim - holder.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(out / (prefix + "-" + label + ".png"))
        bpy.ops.render.render(write_still=True)
    for node in list(studio.objects):
        bpy.data.objects.remove(node, do_unlink=True)
    bpy.data.collections.remove(studio)


def limit_triangles(objects, maximum):
    triangles = []
    for obj in objects:
        obj.data.calc_loop_triangles()
        triangles.append(len(obj.data.loop_triangles))
    original = sum(triangles)
    if original > maximum:
        ratio = maximum / original
        for obj, count in zip(objects, triangles):
            bpy.context.view_layer.objects.active = obj
            modifier = obj.modifiers.new("Measured browser mesh budget", "DECIMATE")
            modifier.decimate_type = "COLLAPSE"
            modifier.ratio = max(32 / max(count, 32), ratio)
            modifier.use_collapse_triangulate = True
            bpy.ops.object.modifier_apply(modifier=modifier.name)
    return {"triangleLimit": maximum, "trianglesBeforeReduction": original}


def runtime_maps(objects, texture_size, directory):
    replacements = {}
    for mat in {mat for obj in objects for mat in obj.data.materials if mat and mat.use_nodes}:
        for node in mat.node_tree.nodes:
            if node.type != "TEX_IMAGE" or node.image is None:
                continue
            image = node.image
            dimensions = tuple(image.size)
            if max(dimensions) <= texture_size:
                continue
            if image not in replacements:
                width, height = dimensions
                dst = bpy.data.images.new("Web_" + image.name, width, height, alpha=image.channels == 4)
                dst.colorspace_settings.name = image.colorspace_settings.name
                values = np.empty(width * height * 4, dtype=np.float32)
                image.pixels.foreach_get(values)
                dst.pixels.foreach_set(values)
                ratio = texture_size / max(dimensions)
                new_width, new_height = (max(1, round(value * ratio)) for value in dimensions)
                dst.scale(new_width, new_height)
                extension = "jpg" if image.file_format == "JPEG" else "png"
                tmp = Path(directory) / (bpy.path.clean_name(image.name) + "." + extension)
                dst.filepath_raw = str(tmp)
                dst.file_format = "JPEG" if extension == "jpg" else "PNG"
                dst.save()
                derivative = bpy.data.images.load(str(tmp), check_existing=False)
                derivative.colorspace_settings.name = image.colorspace_settings.name
                derivative.pack()
                replacements[image] = derivative
                bpy.data.images.remove(dst)
            node.image = replacements[image]
    return [{"image": old.name, "sourcePixels": list(old.size), "browserPixels": list(new.size)}
            for old, new in replacements.items()]


def save(source, scene, objects, out, report, texture_size):
    asset_path = out / "gate-tripo-refined.glb"
    blend_path = out / "gate-tripo-editable.blend"
    scene.name = "Twilight Park — original Tripo gate refinement"
    bpy.ops.object.select_all(action="DESELECT")
    for index, obj in enumerate(objects):
        obj.select_set(True)
        obj.name = "Tripo Eclipse Gate / shell " + str(index + 1)
        obj["source_file"] = source.name
        obj["source_sha256"] = report["input"]["sha256"]
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)
    with TemporaryDirectory(prefix="twilight-gate-pbr-") as temporary:
        report["textureReduction"] = runtime_maps(objects, texture_size, temporary)
        bpy.ops.export_scene.gltf(filepath=str(asset_path), use_selection=True, export_format="GLB", export_animations=False,
                                  export_cameras=False, export_lights=False, export_extras=True,
                                  export_meshopt_compression_enable=True, export_jpeg_quality=91)
    return {name: fingerprint(path) for name, path in (("glb", asset_path), ("blend", blend_path))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--yaw", type=float, help="rotation in degrees around the native model vertical; omit for inspection only")
    parser.add_argument("--front-native", type=float, help="after yaw, use this native Y coordinate as the entry plane")
    parser.add_argument("--strip-ground", action="store_true", help="remove detached full-width ground slabs detected near the base")
    parser.add_argument("--cut-vault", action="store_true", help="physically cut the scaled generated model to the approved opening")
    parser.add_argument("--render", action="store_true")
    parser.add_argument("--raw-audit", type=Path, help="reuse an audit of the identical input, instead of reading the whole source twice")
    parser.add_argument("--weld-seams", action="store_true")
    parser.add_argument("--fit-crown", action="store_true")
    parser.add_argument("--triangle-limit", type=int, default=140000)
    parser.add_argument("--runtime-texture-size", type=int, default=2048)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    source, out = args.input.resolve(strict=True), args.out.resolve()
    if source in (out / "gate-tripo-editable.blend", out / "gate-tripo-refined.glb"):
        parser.error("A source asset may never be overwritten")
    if (args.cut_vault or args.strip_ground or args.weld_seams or args.fit_crown) and args.yaw is None:
        parser.error("mesh edits require a measured --yaw")
    out.mkdir(parents=True, exist_ok=True)
    scene, objects = take_model(source)
    raw_audit = args.raw_audit or out / "raw-gate-audit.json"
    report = {}
    if args.yaw is not None and raw_audit.exists():
        previous = json.loads(raw_audit.read_text(encoding="utf-8"))
        if previous["input"] == fingerprint(source):
            report = previous
    if not report:
        report = {"input": fingerprint(source), "originalGeometry": inspect(objects), "openingScanByYaw": source_opening(objects)}
    if args.yaw is None:
        report_path = out / "raw-gate-audit.json"
        report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        if args.render:
            render_turntable(scene, objects, out, "tripo-raw")
    else:
        report["strippedGroundIslands"] = strip_ground_islands(objects) if args.strip_ground else []
        kept = [obj for obj in objects if len(obj.data.polygons)]
        for obj in objects:
            if obj not in kept:
                bpy.data.objects.remove(obj, do_unlink=True)
        objects = kept
        report["calibration"] = transform_opening(objects, args)
        report["beforeReduction"] = construction_aperture(objects)
        if args.weld_seams:
            report["preReductionSeamWeld"] = weld_tripo_uv_boundaries(objects)
            print("Gate UV seam weld:", report["preReductionSeamWeld"], flush=True)
        if args.fit_crown:
            report["localCrownFit"] = smooth_crown_relief(objects, report["beforeReduction"])
        report["reduction"] = limit_triangles(objects, args.triangle_limit)
        report["cleanup"] = clean_geometry(objects)
        report["beforeVaultCut"] = construction_aperture(objects)
        if args.cut_vault:
            cut_archway(scene, objects)
        report["vaultCut"] = args.cut_vault
        report["aperture"] = construction_aperture(objects)
        report["finalGeometry"] = inspect(objects)
        report["outputs"] = save(source, scene, objects, out, report, args.runtime_texture_size)
        report_path = out / "refined-gate-audit.json"
        report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        if args.render:
            render_turntable(scene, objects, out, "tripo-refined", sized=True)
    print("Gate QA:", report_path, flush=True)


if __name__ == "__main__":
    main()
