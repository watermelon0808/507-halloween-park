"""Fit a small 3D night emitter to the existing Tripo crescent, preserving the v02 structure."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import struct
import sys
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


SOUTH_PROBE_PATH = [(610, 471), (621, 497), (622, 524), (615, 549),
                    (597, 571), (582, 591), (562, 606), (541, 622), (516, 636), (491, 650),
                    (464, 658), (438, 661), (414, 659)]
GLOW_NAME = "Eclipse crescent inset — 2400 K night only"
STRENGTH = 6.0
TONE = (.97, .46, .205, 1)
FIT_OFFSET_M = .014
MAX_HALF_WIDTH = .075


def gate_module():
    path = Path(__file__).with_name("refine-main-park-tripo-gate.py")
    spec = importlib.util.spec_from_file_location("twilight_gate", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def curve(samples=8):
    """Cubic interpolation in the measured front orthographic view."""
    points = [Vector((x, y)) for x, y in SOUTH_PROBE_PATH]
    padded = [points[0], *points, points[-1]]
    result = []
    for index in range(len(points) - 1):
        p0, p1, p2, p3 = padded[index:index + 4]
        for t in np.linspace(0, 1, samples, endpoint=False):
            result.append(.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t ** 2 +
                                (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    return result + [points[-1]]


def fit_emitter(module, gate):
    vertices, triangles = module.model_triangles(gate)
    tree = BVHTree.FromPolygons(vertices, triangles, all_triangles=True)
    points = curve()
    shell = []
    source_triangles = set()
    widths = []
    for i, point in enumerate(points):
        tangent = points[min(i + 1, len(points) - 1)] - points[max(0, i - 1)]
        across = Vector((-tangent.y, tangent.x)).normalized()
        extent = min(i, len(points) - i - 1)
        half_width = .012 + (MAX_HALF_WIDTH - .012) * min(1.0, (extent / 13) ** 1.18)
        widths.append(half_width * 2)
        strip = []
        for sign in (-1, 1):
            probe = point + across * (sign * half_width / .014)
            x, h = (probe.x - 500) * .014, 23 - (probe.y - 500) * .014
            location, normal, face, _ = tree.ray_cast((x, -45, h), (0, 1, 0), 48)
            if location is None or normal.y >= -.20 or not (-28.0 < location.y < -21.8):
                raise RuntimeError(f"Crescent sample {i}/{sign} not on forward relief: {location}, {normal}")
            source_triangles.add(face)
            surface = location + FIT_OFFSET_M * normal
            strip.append(tuple(surface))
        if abs(strip[0][1] - strip[1][1]) > .23:
            raise RuntimeError(f"Crescent sample {i} crosses a discontinuous bevel")
        shell += strip
    for i in range(len(points) - 1):
        if any((Vector(shell[2 * i + j]) - Vector(shell[2 * (i + 1) + j])).length > .18 for j in (0, 1)):
            raise RuntimeError(f"Unexpected gap on crescent between curve samples {i} and {i+1}")
    faces = []
    for i in range(len(points) - 1):
        left, right = 2 * i, 2 * i + 1
        candidate = (left, left + 2, right + 2, right)
        p, q, r = [Vector(shell[j]) for j in candidate[:3]]
        if (q - p).cross(r - p).y > 0:
            candidate = tuple(reversed(candidate))
        faces.append(candidate)
    geometry = bpy.data.meshes.new("Conformal measured copper arc")
    geometry.from_pydata(shell, [], faces)
    geometry.update()
    glow = bpy.data.objects.new("Night crescent thin inset surface", geometry)
    glow["season"] = "night"
    glow["source_basis"] = "Tripo v02 existing crescent, projected to physical front surface"
    bpy.context.scene.collection.objects.link(glow)
    mat = bpy.data.materials.new(GLOW_NAME)
    mat["night_glow"] = True
    mat["night_emissive_strength"] = STRENGTH
    mat.use_nodes = True
    core = mat.node_tree.nodes.get("Principled BSDF")
    core.inputs["Base Color"].default_value = (.225, .086, .044, 1)
    core.inputs["Roughness"].default_value = .39
    core.inputs["Metallic"].default_value = .53
    core.inputs["Emission Color"].default_value = TONE
    # Export the actual color and reset just the intensity in the GLB header afterwards.
    core.inputs["Emission Strength"].default_value = STRENGTH
    geometry.materials.append(mat)
    lo, hi = module.model_bounds([glow])
    return glow, core.inputs["Emission Strength"], {
        "shapeSource": "Existing Tripo relief",
        "surfaceRayHits": len(shell), "distinctTripoTriangles": len(source_triangles),
        "surfaceTrianglesSampled": sorted(source_triangles), "meterOffset": FIT_OFFSET_M,
        "minimumWidthM": min(widths), "maximumWidthM": max(widths),
        "triangles": len(faces) * 2, "bounds": {"lo": lo, "hi": hi},
        "dayEmissiveStrength": 0, "nightEmissiveStrength": STRENGTH, "orientation": "Front, -Y in Blender",
    }


def set_glb_default_dark(glb):
    content = glb.read_bytes()
    size, chunk_type = struct.unpack_from("<II", content, 12)
    if chunk_type != 0x4E4F534A:
        raise RuntimeError("Missing glTF JSON chunk")
    table = json.loads(content[20:20 + size])
    emitter = next((mat for mat in table["materials"] if mat.get("extras", {}).get("night_glow")), None)
    assert emitter and emitter.get("emissiveFactor"), "Night emitter missing from exported glTF"
    emitter.setdefault("extensions", {})["KHR_materials_emissive_strength"] = {"emissiveStrength": 0.0}
    used = table.setdefault("extensionsUsed", [])
    if "KHR_materials_emissive_strength" not in used:
        used.append("KHR_materials_emissive_strength")
    encoded = json.dumps(table, separators=(",", ":"), ensure_ascii=False).encode()
    encoded += b" " * (-len(encoded) % 4)
    tail = content[20 + size:]
    glb.write_bytes(content[:8] + struct.pack("<III", 20 + len(encoded) + len(tail),
                                               len(encoded), 0x4E4F534A) + encoded + tail)
    return {"emissiveFactor": emitter["emissiveFactor"], "extensions": emitter["extensions"], "extras": emitter["extras"]}


def preview(scene, root, glow, emissive, out):
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = True
    compute = bpy.context.preferences.addons["cycles"].preferences
    try:
        compute.compute_device_type = "OPTIX"
        compute.refresh_devices()
        devices = [device for device in compute.devices if device.type == "OPTIX"]
        if devices:
            for device in compute.devices:
                device.use = device in devices
            scene.cycles.device = "GPU"
    except (TypeError, ValueError, RuntimeError):
        pass
    scene.view_settings.view_transform = "AgX"
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 1400, 1000, 100
    scene.render.image_settings.file_format = "PNG"
    world = bpy.data.worlds.new("Security non-production lookdev cold fill")
    world.use_nodes = True
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    cam = bpy.data.cameras.new("Crescent body matched views")
    cam.type, cam.ortho_scale, cam.clip_end = "ORTHO", 61.6, 350
    photo = bpy.data.objects.new("Matched camera", cam)
    scene.collection.objects.link(photo)
    scene.camera = photo
    photo.location = (3.8, -92, 28)
    aim = Vector((.5, -22, 20.25))
    photo.rotation_euler = (aim - photo.location).to_track_quat("-Z", "Y").to_euler()
    sun = bpy.data.lights.new("Studio key", "SUN")
    sun.color = (1, .91, .8)
    src = bpy.data.objects.new("Studio key", sun)
    scene.collection.objects.link(src)
    src.rotation_euler = (.86, -.47, -.8)
    for state in ("day", "night"):
        day = state == "day"
        emissive.default_value = 0 if day else STRENGTH
        glow.hide_render = day
        bg.inputs["Color"].default_value = (.53, .60, .72, 1) if day else (.071, .144, .31, 1)
        bg.inputs["Strength"].default_value = .44 if day else .47
        sun.color = (1, .94, .86) if day else (.56, .69, 1)
        sun.energy = 1.4 if day else .43
        scene.render.filepath = str(out / ("gate-emitter-" + state + ".png"))
        bpy.ops.render.render(write_still=True)
    scene.render.resolution_x, scene.render.resolution_y = 950, 950
    cam.ortho_scale = 14
    photo.location = (0, -62, 23)
    photo.rotation_euler = (Vector((0, -25, 23)) - photo.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = str(out / "gate-emitter-night-detail.png")
    bpy.ops.render.render(write_still=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--v02", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    source, out = args.v02.resolve(strict=True), args.out.resolve()
    if source.parent == out:
        parser.error("The reference version must not be overwritten")
    out.mkdir(parents=True, exist_ok=True)
    module = gate_module()
    bpy.ops.wm.open_mainfile(filepath=str(source))
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    gate = [obj for obj in scene.objects if obj.type == "MESH" and obj.get("tripo_processed")]
    if len(gate) != 1:
        raise RuntimeError("Expected one authenticated Tripo v02 geometry shell")
    glow, emission, measurements = fit_emitter(module, gate)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in [*gate, glow]:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = gate[0]
    edited, runtime = out / "gate-tripo-editable.blend", out / "gate-tripo-refined.glb"
    emission.default_value = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(edited), compress=True)
    emission.default_value = STRENGTH
    with TemporaryDirectory(prefix="twilight-gate-light-") as temporary:
        reduction = module.runtime_maps(gate, 2048, temporary)
        bpy.ops.export_scene.gltf(filepath=str(runtime), export_format="GLB", use_selection=True,
                                  export_animations=False, export_cameras=False, export_lights=False,
                                  export_extras=True, export_meshopt_compression_enable=True, export_jpeg_quality=91)
    settings = set_glb_default_dark(runtime)
    result = {"source": module.fingerprint(source), "meshAperture": module.construction_aperture([*gate, glow]),
              "emitter": measurements, "embeddedDefault": settings, "runtimeMaps": reduction,
              "output": {f.suffix: module.fingerprint(f) for f in (edited, runtime)}}
    (out / "crescent-light-audit.json").write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    preview(scene, gate, glow, emission, out)
    print("Moon crescent verification:", out, flush=True)


if __name__ == "__main__":
    main()
