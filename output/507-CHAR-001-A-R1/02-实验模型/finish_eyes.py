"""Stage A R1 eye finish on the exact authored MPFB eye, brow and lash surfaces."""

import math

import bpy
import numpy as np
from mathutils import Vector


EYE_LIMITS = {"yawDeg": 12, "pitchDeg": 7}
EYE_BONES = ("eye_l", "eye_r")


def model_objects():
    objects = list(bpy.context.scene.objects)
    rig = next(obj for obj in objects if obj.type == "ARMATURE" and "head" in obj.data.bones)
    parts = {}
    for prefix in ("Eyes ", "Eyebrows ", "Eyelashes "):
        parts[prefix.strip()] = next(obj for obj in objects if obj.type == "MESH" and obj.name.startswith(prefix))
    return rig, parts


def image_used_by(obj):
    existing = next(material for material in obj.data.materials if material)
    return next(node.image for node in existing.node_tree.nodes if node.type == "TEX_IMAGE" and node.image)


def refined_iris(source, name):
    """Regrade the official CC0 iris atlas locally, preserving native UVs and pupil texture."""
    width, height = source.size
    values = np.empty(width * height * 4, dtype=np.float32)
    source.pixels.foreach_get(values)
    pixels = values.reshape(height, width, 4)
    rows, cols = np.ogrid[:height, :width]
    uvx, uvy = cols / width, rows / height
    radial = np.minimum(np.hypot(uvx - .708, uvy - .700), np.hypot(uvx - .292, uvy - .286))
    inside = np.clip((.121 - radial) / .026, 0, 1)
    inside = inside * inside * (3 - 2 * inside)
    channel = pixels[:, :, :3]
    luminance = channel[:, :, 0] * .24 + channel[:, :, 1] * .65 + channel[:, :, 2] * .11
    natural = np.stack((.57 * channel[:, :, 0] + .23 * luminance,
                        .91 * channel[:, :, 1] + .17 * luminance,
                        .91 * channel[:, :, 2] + .25 * luminance), axis=-1)
    channel[:] = np.clip(channel * (1 - inside[..., None]) + natural * inside[..., None], 0, 1)
    image = bpy.data.images.new(name + " CC0 iris grade", width=width, height=height, alpha=True)
    image.colorspace_settings.name = source.colorspace_settings.name
    image.pixels.foreach_set(values)
    image.update()
    image.pack()
    return image


def principled_photo_material(name, image, *, hair_color=None, cutoff=None):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    material.surface_render_method = "DITHERED"
    tree = material.node_tree
    shade = next(node for node in tree.nodes if node.type == "BSDF_PRINCIPLED")
    texture = tree.nodes.new("ShaderNodeTexImage")
    texture.name = "MakeHuman CC0 surface map"
    texture.image = image
    shade.inputs["Metallic"].default_value = 0

    if hair_color is None:
        tree.links.new(texture.outputs["Color"], shade.inputs["Base Color"])
        shade.inputs["Roughness"].default_value = .31
        shade.inputs["IOR"].default_value = 1.376
        shade.inputs["Specular IOR Level"].default_value = .28
        shade.inputs["Coat Weight"].default_value = .24
        shade.inputs["Coat Roughness"].default_value = .095
        shade.inputs["Coat IOR"].default_value = 1.376
    else:
        shade.inputs["Base Color"].default_value = (*hair_color, 1)
        shade.inputs["Roughness"].default_value = .72
        shade.inputs["Specular IOR Level"].default_value = .13
        threshold = tree.nodes.new("ShaderNodeMath")
        threshold.operation = "GREATER_THAN"
        threshold.inputs[1].default_value = cutoff
        tree.links.new(texture.outputs["Alpha"], threshold.inputs[0])
        tree.links.new(threshold.outputs[0], shade.inputs["Alpha"])
    return material


def replace_finish(obj, material):
    obj.data.materials.clear()
    obj.data.materials.append(material)
    for polygon in obj.data.polygons:
        polygon.material_index = 0


def original_eye_centres(globes):
    world = np.asarray([tuple(globes.matrix_world @ vertex.co) for vertex in globes.data.vertices])
    fits = {}
    for sign, name in ((1, "eye_l"), (-1, "eye_r")):
        indices = np.nonzero(world[:, 0] * sign > 0)[0]
        cloud = world[indices]
        system = np.column_stack((cloud * 2, np.ones(len(cloud))))
        solved = np.linalg.lstsq(system, (cloud * cloud).sum(axis=1), rcond=None)[0]
        center = Vector(tuple(solved[:3]))
        radius = math.sqrt(float(np.dot(solved[:3], solved[:3]) + solved[3]))
        fits[name] = {"center": center, "radius": radius, "indices": indices.tolist(),
                      "surfaceMin": Vector(cloud.min(axis=0)), "surfaceMax": Vector(cloud.max(axis=0))}
    return fits


def bind_gaze_joints(globes, rig, fits):
    if any(name in rig.data.bones for name in EYE_BONES):
        raise RuntimeError("Run the eye finish once on a fresh A candidate.")
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    matrix = rig.matrix_world.inverted()
    up = rig.matrix_world.to_3x3().inverted() @ Vector((0, 0, 1))
    bpy.ops.object.mode_set(mode="EDIT")
    try:
        head = rig.data.edit_bones["head"]
        for name, fit in fits.items():
            bone = rig.data.edit_bones.new(name)
            bone.head = matrix @ fit["center"]
            bone.tail = matrix @ (fit["center"] + Vector((0, -.025, 0)))
            bone.align_roll(up)
            bone.parent = head
            bone.use_deform = True
    finally:
        bpy.ops.object.mode_set(mode="OBJECT")
    globes.vertex_groups.clear()
    for name, fit in fits.items():
        group = globes.vertex_groups.new(name=name)
        group.add(fit["indices"], 1.0, "REPLACE")
        pose = rig.pose.bones[name]
        pose.rotation_mode = "XYZ"
        # Zero poses remain identical to the existing A rest shape.
        pose.lock_rotation[1] = True
        pose.lock_scale = (True, True, True)
        pose.lock_location = (True, True, True)
        # Enforce the proven range in Blender. Browser clients clamp the same values.
        limits = pose.constraints.new("LIMIT_ROTATION")
        limits.name = "A-R1 design gaze envelope"
        limits.owner_space = "LOCAL"
        for axis, maximum in (("x", EYE_LIMITS["pitchDeg"]), ("y", 0), ("z", EYE_LIMITS["yawDeg"])):
            setattr(limits, "use_limit_" + axis, True)
            setattr(limits, "min_" + axis, -math.radians(maximum))
            setattr(limits, "max_" + axis, math.radians(maximum))
        pose["review_pitch_max_deg"] = EYE_LIMITS["pitchDeg"]
        pose["review_yaw_max_deg"] = EYE_LIMITS["yawDeg"]
    rig["a_r1_eye_joints"] = "eye_l / eye_r, local +Y forward; X pitch, Z yaw"


def apply_eye_finish(variant):
    """Change only the three visible ocular objects and append two small deform bones."""
    if variant not in {"male", "female"}:
        raise ValueError("Expected the male or female Stage A candidate.")
    rig, parts = model_objects()
    bpy.context.view_layer.update()
    eyes, brows, lashes = (parts[name] for name in ("Eyes", "Eyebrows", "Eyelashes"))
    fits = original_eye_centres(eyes)
    positions = [tuple(eyes.matrix_world @ vertex.co) for vertex in eyes.data.vertices]
    replace_finish(eyes, principled_photo_material(
        "AR1 eye (physical tear-film finish)", refined_iris(image_used_by(eyes), variant.title())))
    eyebrows_color = (.038, .025, .019) if variant == "male" else (.055, .033, .022)
    replace_finish(brows, principled_photo_material(
        "AR1 brow hair", image_used_by(brows), hair_color=eyebrows_color, cutoff=.49))
    lash_color = (.047, .031, .023) if variant == "male" else (.035, .023, .017)
    replace_finish(lashes, principled_photo_material(
        "AR1 fine lashes", image_used_by(lashes), hair_color=lash_color,
        cutoff=.65 if variant == "male" else .58))
    bind_gaze_joints(eyes, rig, fits)
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eye_rest = eyes.evaluated_get(depsgraph)
    rigid_rest_error = max((eye_rest.matrix_world @ v.co - Vector(positions[v.index])).length
                           for v in eye_rest.data.vertices)
    if rigid_rest_error > 1e-5:
        raise RuntimeError(f"Rest eye geometry changed by {rigid_rest_error:.6f} m")
    return {
        "variant": variant, "rig": rig.name, "boneCount": len(rig.data.bones), "eyeMesh": eyes.name,
        "browMesh": brows.name, "lashMesh": lashes.name, "safeGaze": EYE_LIMITS.copy(),
        "axis": {"forward": "bone +Y", "pitch": "bone local X", "yaw": "bone local Z"},
        "retainedGlobeVertices": len(positions), "restVertexErrorMetres": rigid_rest_error,
        "eyelids": "Retained original anatomy and morphs; eye rotation isolated from eyelid weights.",
        "fitsBlenderWorldAxesMetres": {
            name: {"pivot": list(fit["center"]), "measuredRadius": fit["radius"],
                   "surfaceMin": list(fit["surfaceMin"]), "surfaceMax": list(fit["surfaceMax"]),
                   "vertexCount": len(fit["indices"])}
            for name, fit in fits.items()
        },
    }
