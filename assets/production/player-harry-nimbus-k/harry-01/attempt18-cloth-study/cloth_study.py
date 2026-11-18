"""Optional neutral-pose tailoring study for the parent's HARRY18_REVIEW copy.

This file never loads a blend, renders, saves, exports, changes bones, or edits
the live game. Import it through the official Blender Lab MCP. Geometry changes
retain all existing vertex indices/UVs/skin groups; this is not a replacement for
a later clothing rebuild or a claim that the broom deformation is fixed.
"""
import math

import bpy
from mathutils import Vector

ROBE = "Harry_Connected_Tailored_Robe"
RIG = "HARRY_PLAYER_RIG"
SCENE = "HARRY18_REVIEW"


def smooth(a, b, value):
    value = max(0.0, min(1.0, (value - a) / (b - a)))
    return value * value * (3.0 - 2.0 * value)


def bounds(points):
    return {
        "min": [min(p[i] for p in points) for i in range(3)],
        "max": [max(p[i] for p in points) for i in range(3)],
    }


def inspect():
    obj = bpy.data.objects.get(ROBE)
    if obj is None or obj.type != "MESH":
        raise RuntimeError("Expected the separate authored robe mesh: " + ROBE)
    points = [v.co.copy() for v in obj.data.vertices]
    return {
        "scene": bpy.context.scene.name,
        "object": obj.name,
        "vertices": len(points),
        "polygons": len(obj.data.polygons),
        "boundsLocal": bounds(points),
        "matrixIdentityMaximumError": max(
            abs(obj.matrix_world[r][c] - (1.0 if r == c else 0.0))
            for r in range(4) for c in range(4)
        ),
        "shapeKeys": [k.name for k in obj.data.shape_keys.key_blocks]
        if obj.data.shape_keys else [],
        "materials": [m.name if m else None for m in obj.data.materials],
        "modifiers": [{"name": m.name, "type": m.type} for m in obj.modifiers],
        "skinGroups": len(obj.vertex_groups),
        "rigBones": len(bpy.data.objects[RIG].data.bones),
        "alreadyApplied": bool(obj.get("cloth18_neutral_study_applied", False)),
    }


def _tailored(point):
    p = point.copy()
    ax = abs(p.x)
    # The old upper shell stayed broad until Z1.315 then collapsed into the
    # neck in 45mm. Lower and soften only its outer shoulder shelf, preserving
    # the throat, sleeve cuff, elbow, underlying uniform and body.
    lateral = smooth(.070, .135, ax) * (1.0 - smooth(.215, .250, ax))
    vertical = smooth(1.190, 1.285, p.z) * (1.0 - smooth(1.335, 1.363, p.z))
    shelf = lateral * vertical
    p.x -= math.copysign(.010 * shelf, p.x)
    p.z -= .012 * shelf

    if p.z < .830:
        # Small unequal gathers rather than identical ruler-straight columns.
        # Offsets are continuous, shared by inner and outer shell surfaces.
        t = smooth(.0, .25, .830 - p.z)
        angle = math.atan2(p.x, p.y)
        depth = t * (
            .0040 * math.sin(10.0 * angle + .26 * math.sin(3.0 * angle) + p.z)
            + .0015 * math.sin(17.0 * angle - 1.7 * p.z)
        )
        # Most extra cloth is on the sides/back. Keep the two front opening
        # edges quiet so they do not turn into a wavy decorative ribbon.
        front = max(0.0, math.cos(angle))
        depth *= 1.0 - .45 * front ** 6
        rx = .21 + .05 * smooth(.0, .59, .83 - p.z)
        ry = .15 + .03 * smooth(.0, .59, .83 - p.z)
        normal = Vector((p.x / (rx * rx), p.y / (ry * ry), 0.0))
        if normal.length > 1e-8:
            p += normal.normalized() * depth
        hem = 1.0 - smooth(.24, .36, p.z)
        p.z += hem * .0020 * math.sin(3.0 * angle + .3)
    return p


def _clone_cloth_material(material):
    cloned = material.copy()
    cloned.name = "H18_Study_" + material.name
    cloned["cloth18_study_material"] = True
    if not cloned.use_nodes:
        return cloned
    nodes, links = cloned.node_tree.nodes, cloned.node_tree.links
    shader = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
    if shader is None:
        return cloned
    robe = "Robe" in material.name
    lining = "Lining" in material.name
    if not (robe or lining):
        return cloned
    shader.inputs["Sheen Weight"].default_value = .24 if robe else .14
    # Reuse the existing image PBR chain. Do not add unbaked noise nodes that
    # would disappear during glTF export. No source image pixels are modified.
    normal = next((n for n in nodes if n.type == "NORMAL_MAP"), None)
    if normal:
        normal.inputs["Strength"].default_value = .40 if robe else .24
    if robe:
        base = shader.inputs["Base Color"]
        existing = list(base.links)
        if existing:
            source = existing[0].from_socket
            for link in existing:
                links.remove(link)
            tint = nodes.new("ShaderNodeMixRGB")
            tint.name = "H18_Charcoal_Cloth_Tint"
            tint.blend_type = "MULTIPLY"
            tint.inputs[0].default_value = 1.0
            tint.inputs[2].default_value = (.80, .88, .98, 1.0)
            links.new(source, tint.inputs[1])
            links.new(tint.outputs[0], base)
            # The tint must be baked if retained in an exported derivative.
            cloned["cloth18_basecolor_tint_requires_bake"] = True
    return cloned


def refine_neutral(dry_run=True, material_study=False):
    """Return measured deltas; mutate the dedicated working copy only on False.

    Parent must inspect standing front/side/back and raised-arm views afterward.
    A passed smoke import or reported displacement is not asset QA acceptance.
    """
    before = inspect()
    if bpy.context.scene.name != SCENE:
        raise RuntimeError("Only the parent's new HARRY18_REVIEW scene is allowed")
    if before["alreadyApplied"]:
        raise RuntimeError("Neutral tailoring was already applied; do not stack it")
    if before["matrixIdentityMaximumError"] > 1e-6:
        raise RuntimeError("Expected the confirmed Z-up authoring object space")
    if before["shapeKeys"]:
        raise RuntimeError("Existing shape keys need coordinated edits before tailoring")
    if before["rigBones"] != 56:
        raise RuntimeError("This study preserves the existing 56-bone contract")
    obj = bpy.data.objects[ROBE]
    original = [v.co.copy() for v in obj.data.vertices]
    if not (.23 < min(p.z for p in original) < .25 and 1.35 < max(p.z for p in original) < 1.38):
        raise RuntimeError("The current robe differs from the inspected 17c source")
    proposed = [_tailored(p) for p in original]
    report = {
        "before": before,
        "dryRun": bool(dry_run),
        "proposedBoundsLocal": bounds(proposed),
        "maximumVertexDisplacementMeters": max((a-b).length for a,b in zip(original, proposed)),
        "changedVertexCount": sum((a-b).length > 1e-7 for a,b in zip(original, proposed)),
        "topologyUvWeightsAndBonesChanged": False,
        "materialStudy": bool(material_study),
        "broomDrapeFixed": False,
        "armpitCoverageFixed": False,
        "assetQaAccepted": False,
        "visualApproval": False,
        "saved": False,
        "exported": False,
    }
    if not dry_run:
        obj.data = obj.data.copy()
        obj.data.name = "H18_Robe_Neutral_Study"
        for vertex, point in zip(obj.data.vertices, proposed):
            vertex.co = point
        obj.data.update()
        if material_study:
            for index, material in enumerate(list(obj.data.materials)):
                if material:
                    obj.data.materials[index] = _clone_cloth_material(material)
        obj["cloth18_neutral_study_applied"] = True
        bpy.context.view_layer.update()
    return report
