"""Refine the actual Tripo flight-ring mesh to the approved layout and clearance."""
import argparse
import importlib.util
import json
import math
from pathlib import Path
from tempfile import TemporaryDirectory
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
TARGET_INNER = 4.616
TARGET_OUTER = 4.997
POINT_COUNT = 360
TRIANGLE_LIMIT = 44000


def sibling(filename, alias):
    spec = importlib.util.spec_from_file_location(alias, HERE / filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


qa = sibling("check-tripo-flight-ring.py", "flight_qa")
mesh_tools = sibling("refine-main-park-tripo-gate.py", "flight_mesh_tools")


def shell_objects():
    return [obj for obj in bpy.context.scene.objects if obj.type == "MESH" and not any(
        group.name.startswith("glTF_not_exported") for group in obj.users_collection)]


def smoothstep(low, high, scale):
    t = np.clip((scale - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def boundary_at(hit, angle):
    dx, dz = math.cos(angle), math.sin(angle)

    def occupied(radius):
        return hit(qa.CENTER.x + radius * dx, qa.CENTER.z + radius * dz)

    radii = np.arange(4.06, 5.24, .012)
    flags = [occupied(r) for r in radii]
    hits = [index for index, flag in enumerate(flags) if flag]
    if not hits:
        raise ValueError("Missing physical rim near angle " + str(math.degrees(angle)))
    low, high = radii[hits[0] - 1], radii[hits[0]]
    for _ in range(13):
        middle = (low + high) / 2
        if occupied(middle):
            high = middle
        else:
            low = middle
    inner = high
    last = hits[-1]
    if last == len(radii) - 1:
        # A support is welded into the lower arc; continue the band inferred on each side.
        return inner, math.nan
    low, high = radii[last], radii[last + 1]
    for _ in range(13):
        middle = (low + high) / 2
        if occupied(middle):
            low = middle
        else:
            high = middle
    return inner, low


def profiles(points, triangles):
    hit = qa.view_of(points, triangles)
    theta = np.linspace(0, math.tau, POINT_COUNT, endpoint=False)
    inner, outer = np.transpose([boundary_at(hit, a) for a in theta])
    valid = np.isfinite(outer)
    if np.count_nonzero(~valid) > POINT_COUNT / 3:
        raise ValueError("Support overlap left too little traceable outer arc")
    outer = np.interp(theta, theta[valid], outer[valid], period=math.tau)
    # The smoothed radial field leaves individual fasteners in the original topology.
    kernel = [(1, 0), (.72, 1), (.44, 2), (.21, 3)]
    scale = sum(weight * (1 if not count else 2) for weight, count in kernel)
    smooth_outer = sum(weight * (outer if count == 0 else np.roll(outer, count) + np.roll(outer, -count))
                       for weight, count in kernel) / scale
    smooth_inner = sum(weight * (inner if count == 0 else np.roll(inner, count) + np.roll(inner, -count))
                       for weight, count in kernel) / scale
    if np.min(smooth_outer - smooth_inner) < .34:
        raise ValueError("The fitted ring thickness is inconsistent")
    return theta, smooth_inner, smooth_outer


def correct_ring(points, triangles):
    theta, inner, outer = profiles(points, triangles)
    xz = points[:, [0, 2]] - np.array((qa.CENTER.x, qa.CENTER.z))
    r = np.linalg.norm(xz, axis=1)
    angle = np.mod(np.arctan2(xz[:, 1], xz[:, 0]), math.tau)
    native_inner = np.interp(angle, theta, inner, period=math.tau)
    native_outer = np.interp(angle, theta, outer, period=math.tau)
    u = (r - native_inner) / (native_outer - native_inner)
    mapped = TARGET_INNER + (TARGET_OUTER - TARGET_INNER) * np.clip(u, 0, 1)
    # Small isolated rivet bevel excursions remain finite, with total outer radius
    # guarded against interpolation overshoot. Supports further down keep their depth.
    mapped += np.where(u < 0, -.008 * np.tanh((native_inner - r) / .026), 0)
    upper = np.sin(angle) >= -.48
    excess = np.maximum(r - native_outer, 0)
    below = r + (TARGET_OUTER - native_outer) * (1 - smoothstep(.12, 2.35, excess))
    mapped = np.where(u > 1, np.where(upper, TARGET_OUTER + .012 * np.tanh(excess / .065), below), mapped)
    result = points.copy()
    result[:, [0, 2]] = np.array((qa.CENTER.x, qa.CENTER.z)) + xz * (mapped / r)[:, None]
    return result, {"sourceInnerRadii": [float(inner.min()), float(inner.max())],
                    "sourceOuterRadii": [float(outer.min()), float(outer.max())],
                    "targetInnerRadius": TARGET_INNER, "targetOuterRadius": TARGET_OUTER,
                    "perimeterProfileSamples": POINT_COUNT,
                    "shapeBasis": "Moved original Tripo vertices in their radial directions; depth unchanged"}


def seat_foundations(original, refined):
    feet = []
    for sign in (-1, 1):
        side = original[:, 0] * sign > .5
        lowest = original[side, 2].min()
        contact = original[(original[:, 2] <= lowest + .06) & side]
        old = (contact.max(axis=0) + contact.min(axis=0)) / 2
        target = np.asarray((sign * qa.FOOT_SPACING / 2, qa.CENTER.y, qa.FLOOR))
        delta = target - np.asarray((old[0], old[1], lowest))
        fade = 1 - smoothstep(5.10, 10.5, original[:, 2])
        refined[side] += fade[side, None] * delta
        feet.append({"side": "west" if sign < 0 else "east", "translationM": delta.tolist(),
                     "targetContactXYZ": target.tolist(), "bottomRigidThroughZ": 5.10, "rootFixedAboveZ": 10.5})
    return feet


def stone_and_bronze(obj):
    """Use the physical rivet relief to split stone and metal on existing faces."""
    stone = bpy.data.materials.new("Honed warm limestone")
    stone.use_nodes = True
    stone.diffuse_color = (.45, .32, .204, 1)
    sm = stone.node_tree.nodes.get("Principled BSDF")
    sm.inputs["Base Color"].default_value = stone.diffuse_color
    sm.inputs["Roughness"].default_value = .77
    sm.inputs["Metallic"].default_value = 0
    bronze = bpy.data.materials.new("Aged brushed bronze • rivets and inlay")
    bronze.use_nodes = True
    bronze.diffuse_color = (.40, .24, .103, 1)
    bm = bronze.node_tree.nodes.get("Principled BSDF")
    bm.inputs["Base Color"].default_value = bronze.diffuse_color
    bm.inputs["Roughness"].default_value = .39
    bm.inputs["Metallic"].default_value = .78

    # Tileable local stone grain, never a projection of the conceptual ring image.
    dim = 256
    rng = np.random.default_rng(507)
    yy, xx = np.indices((dim, dim))
    wave = .13 * np.cos(2 * math.pi * (xx + 2 * yy) / dim) + .18 * np.cos(2 * math.pi * yy / dim)
    wave += .075 * np.sin(2 * math.pi * (5 * xx + 3 * yy) / dim)
    grain = rng.normal(0, 1, (dim, dim))
    intensity = np.clip(1 + wave * .13 + grain * .031, .79, 1.14)
    height = wave * .044 + grain * .0097
    ddx = 1.10 * (np.roll(height, 1, axis=1) - np.roll(height, -1, axis=1))
    ddy = 1.10 * (np.roll(height, 1, axis=0) - np.roll(height, -1, axis=0))
    normal = np.stack((.5 + ddx, .5 + ddy, .5 + .5*np.sqrt(np.maximum(0.5, 1 - 4 * (ddx**2 + ddy**2)))), axis=-1)
    color_linear = np.clip(intensity[:, :, None] * np.array([.41,.326,.228]), 0, 1)
    color = np.where(color_linear < .0031308, 12.92 * color_linear, 1.055 * color_linear ** (1 / 2.4) - .055)

    def packed(name, values, space, folder):
        image = bpy.data.images.new(name, dim, dim, alpha=False, float_buffer=False)
        image.colorspace_settings.name = space
        rgba = np.ones((dim, dim, 4), dtype=np.float32)
        rgba[:, :, :3] = values
        image.pixels.foreach_set(rgba.ravel())
        image.filepath_raw = str(Path(folder) / (name + ".png"))
        image.file_format = "PNG"
        image.save()
        image.pack()
        return image

    with TemporaryDirectory(prefix="flight-ring-stone-") as folder:
        albedo = stone.node_tree.nodes.new("ShaderNodeTexImage")
        albedo.image = packed("Twilight Flight limestone albedo", color, "sRGB", folder)
        normals = stone.node_tree.nodes.new("ShaderNodeTexImage")
        normals.image = packed("Twilight Flight limestone normal", normal, "Non-Color", folder)
        strength = stone.node_tree.nodes.new("ShaderNodeNormalMap")
        strength.inputs["Strength"].default_value = .32
        stone.node_tree.links.new(albedo.outputs["Color"], sm.inputs["Base Color"])
        stone.node_tree.links.new(normals.outputs["Color"], strength.inputs["Color"])
        stone.node_tree.links.new(strength.outputs["Normal"], sm.inputs["Normal"])

    mesh = obj.data
    mesh.materials.clear()
    mesh.materials.append(stone)
    mesh.materials.append(bronze)
    positions = np.array([v.co for v in mesh.vertices], dtype=np.float32)
    ring_d = np.hypot(positions[:, 0], positions[:, 2] - qa.CENTER.z)
    core = positions[(ring_d > 4.68) & (ring_d < 4.95)]
    # Front relief limit is sampled from the Tripo patches away from the raised bolts.
    front = np.quantile(core[:, 1], .075)
    back = np.quantile(core[:, 1], .925)
    metal = 0
    for face in mesh.polygons:
        x, n, h = face.center
        r = math.hypot(x, h - qa.CENTER.z)
        # The visible raised bolt caps project beyond the original ring face.
        if 4.665 < r < 4.913 and (n < front - .020 or n > back + .020) and abs(face.normal.y) > .45:
            face.material_index = 1
            metal += 1
    return {"sourceMaterial": "Neutral Tripo surface with UV and no supplied textures",
            "newMaterials": [stone.name, bronze.name], "solidReliefMetalFaces": metal,
            "preservedSourceUV": bool(mesh.uv_layers), "textures": ["256px generated stone albedo", "256px stone normal"]}


def color_render(scene, obj, out):
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 14
    scene.cycles.use_denoising = True
    try:
        compute = bpy.context.preferences.addons["cycles"].preferences
        compute.compute_device_type = "OPTIX"
        compute.refresh_devices()
        if any(device.type == "OPTIX" for device in compute.devices):
            for device in compute.devices:
                device.use = device.type == "OPTIX"
            scene.cycles.device = "GPU"
    except (KeyError, ValueError, TypeError, RuntimeError):
        pass
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 1300, 1150, 100
    scene.view_settings.view_transform = "AgX"
    scene.render.image_settings.file_format = "PNG"
    world = bpy.data.worlds.new("Quiet daylight model studio")
    world.use_nodes = True
    world.node_tree.nodes.get("Background").inputs["Color"].default_value = (.55,.62,.72,1)
    world.node_tree.nodes.get("Background").inputs["Strength"].default_value = .57
    scene.world = world
    direction = bpy.data.lights.new("Soft afternoon key", "SUN")
    direction.energy = 2.1
    direction.color = (1,.9,.77)
    sun = bpy.data.objects.new("Soft afternoon key", direction)
    sun.rotation_euler = (math.radians(48), math.radians(-23), math.radians(-27))
    scene.collection.objects.link(sun)
    plane = bpy.data.meshes.new("Paving datum for review shadows")
    plane.from_pydata([(-40,15,qa.FLOOR-.003),(40,15,qa.FLOOR-.003),(40,100,qa.FLOOR-.003),
                      (-40,100,qa.FLOOR-.003)], [], [(0,1,2,3)])
    plane.update()
    material = bpy.data.materials.new("Neutral review paving")
    material.diffuse_color = (.23,.24,.246,1)
    plane.materials.append(material)
    floor = bpy.data.objects.new("Paving datum for review shadows",plane)
    scene.collection.objects.link(floor)
    views = [("front-day", (0,56,12.57), (0,-61,.5), 22.9),
             ("three-quarter-day", (0,56,12.76), (22,-56,5.7), 23.0),
             ("rivets-detail", (2.4,55.8,19.93),(6,-25,3.3),4.8)]
    for label, at, offset, width in views:
        scene.camera = qa.camera(scene,label,Vector(at),offset,width)
        scene.render.filepath = str(out / (label + ".png"))
        bpy.ops.render.render(write_still=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw", type=Path, required=True)
    parser.add_argument("--alignment", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--render", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    source = args.raw.resolve(strict=True)
    alignment = json.loads(args.alignment.read_text(encoding="utf-8"))
    if alignment["inputSha256"] != qa.sha256(source):
        raise ValueError("Raw GLB differs from alignment inspection")
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.import_scene.gltf(filepath=str(source))
    objects = shell_objects()
    if len(objects) != 1:
        raise ValueError("Expected one Tripo mesh")
    obj = objects[0]
    bpy.context.view_layer.update()
    points, triangles = qa.geometry(objects)
    aligned = qa.transform(points, Matrix(alignment["transformRows"]))
    points, radial = correct_ring(aligned, triangles)
    feet = seat_foundations(aligned, points)
    obj.parent = None
    obj.matrix_world = Matrix.Identity(4)
    obj.data.vertices.foreach_set("co", np.asarray(points.ravel(), dtype=np.float32))
    obj.data.update()
    obj.name = "Tripo Twilight Flight Ring — refined physical mesh"
    obj["source_sha256"] = qa.sha256(source)
    obj["construction_role"] = "flight-ring"
    obj["cast_shadow"] = False
    geometry_before = mesh_tools.weld_tripo_uv_boundaries(objects)
    reduced = mesh_tools.limit_triangles(objects, TRIANGLE_LIMIT)
    mesh_tools.clean_geometry(objects)
    p, tri = qa.geometry(objects)
    measurements = qa.measure(p, tri)
    materials = stone_and_bronze(obj)
    health = qa.mesh_health(objects)
    for source_obj in list(bpy.context.scene.objects):
        if source_obj != obj:
            bpy.data.objects.remove(source_obj, do_unlink=True)
    bpy.context.scene.name = "Twilight Park Flight Ring — original Tripo sculpt geometry"
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    blend = out / "flight-ring-editable.blend"
    glb = out / "flight-ring-refined.glb"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend), compress=True)
    bpy.ops.export_scene.gltf(filepath=str(glb), export_format="GLB", use_selection=True,
                              export_extras=True, export_meshopt_compression_enable=False,
                              export_animations=False, export_cameras=False, export_lights=False)
    report = {"source": mesh_tools.fingerprint(source), "radialRefine": radial, "foundationRefine": feet,
              "afterWeld": geometry_before, "reduction": reduced, "geometry": measurements,
              "meshHealth": health, "materials": materials,
              "outputs": {file.suffix: mesh_tools.fingerprint(file) for file in (blend, glb)}}
    (out / "refinement-audit.json").write_text(json.dumps(report, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    print("Flight ring geometry:", json.dumps(measurements), flush=True)
    if args.render:
        scene = bpy.context.scene
        guides = qa.group(scene, "Measured dimensions • not exported")
        qa.build_guides(guides,float(p[:,1].min()-.1))
        qa.render_previews(scene,p,guides,out)
        bpy.data.collections.remove(guides)
        color_render(scene,obj,out)


if __name__ == "__main__":
    main()
