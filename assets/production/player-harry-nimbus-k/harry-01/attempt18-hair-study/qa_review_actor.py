"""Explicit review-scene actor QA wrapper; no rendering or file loading.

run('HARRY18_REVIEW', '/absolute/new/report.json') invokes the unmodified local
blender-asset-qa checker on visible, renderable actor meshes only. Native hair
CURVES receive separate numeric checks; never claim mesh QA covered them.
"""

import importlib.util
import json
import math
from array import array
from pathlib import Path

import bpy

CHECKER = Path(r"C:\Users\ROG\Desktop\GPT SKILL LIST\skills\blender-asset-qa\scripts\qa_check.py")


def _belongs_to_rig(ob, rig):
    parent = ob.parent
    while parent is not None:
        if parent == rig:
            return True
        parent = parent.parent
    return any(mod.type == "ARMATURE" and mod.object == rig for mod in ob.modifiers)


def run(scene_name="HARRY18_REVIEW", report_path=None):
    scene = bpy.data.scenes.get(scene_name)
    if scene is None:
        raise ValueError("Review scene not found: " + scene_name)
    view_layer = scene.view_layers[0]
    rig = next((ob for ob in scene.objects if ob.type == "ARMATURE" and
                ob.name.startswith("HARRY_PLAYER_RIG")), None)
    if rig is None:
        raise ValueError("No Harry player rig in the review scene")
    actor = [ob for ob in scene.objects if _belongs_to_rig(ob, rig)]
    visible = [ob for ob in actor if not ob.hide_render and
               not ob.hide_get(view_layer=view_layer) and
               ob.visible_get(view_layer=view_layer)]
    meshes = [ob.name for ob in visible if ob.type == "MESH"]
    if not meshes:
        raise ValueError("No visible actor meshes; refusing a studio/all-scenes fallback")
    spec = importlib.util.spec_from_file_location("harry18_upstream_asset_qa", str(CHECKER))
    qa = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(qa)
    # _mesh_world() asks the current context for a depsgraph. The override is
    # therefore essential when another scene is open in the Blender window.
    with bpy.context.temp_override(scene=scene, view_layer=view_layer):
        mesh_result = qa.run(objects=meshes, profile="game", eps=.001,
                             tol=.002, no_modifiers=False, max_tris=300000, uv=True)
    curves = []
    curve_errors = []
    for ob in visible:
        if ob.type != "CURVES":
            continue
        data = ob.data
        xyz = array("f", [0]) * (len(data.points) * 3)
        data.position_data.foreach_get("vector", xyz)
        finite = all(math.isfinite(value) for value in xyz)
        radius = data.attributes.get("radius")
        values = array("f", [0]) * len(data.points)
        if radius is not None:
            radius.data.foreach_get("value", values)
        valid_radii = bool(values) and all(math.isfinite(v) and 0 < v <= 45.0001e-6 for v in values)
        correct_parent = ob.parent == rig and ob.parent_type == "BONE" and ob.parent_bone == "HARRY_Head"
        if not finite:
            curve_errors.append(ob.name + ": non-finite control points")
        if not valid_radii:
            curve_errors.append(ob.name + ": missing or invalid physical hair radii")
        if not correct_parent:
            curve_errors.append(ob.name + ": unexpected head-bone attachment")
        curves.append({"object": ob.name, "pointCount": len(data.points),
                       "strandCount": len(data.curves), "finiteControlPoints": finite,
                       "minRadiusMetres": min(values) if values else None,
                       "maxRadiusMetres": max(values) if values else None,
                       "validRadii": valid_radii, "headBoneAttachment": correct_parent,
                       "materialCount": len(data.materials),
                       "meshTopologyQaApplicable": False})
    report = {"scene": scene.name, "rig": rig.name,
              "meshSelection": meshes, "excludedHiddenActorObjects":
              [ob.name for ob in actor if ob not in visible],
              "excludedStudioAndUnrelatedObjects":
              [ob.name for ob in scene.objects if ob.type in ("MESH", "CURVES") and ob not in actor],
              "upstreamChecker": str(CHECKER), "meshQa": mesh_result,
              "nativeCurvesChecks": curves, "nativeCurvesErrors": curve_errors,
              "pass": bool(mesh_result.get("pass")) and not curve_errors,
              "visualApproval": False,
              "notes": ["Whole visible actor was checked together for attachment/contact",
                        "Hidden legacy hair and studio geometry were excluded explicitly",
                        "No tolerance weakening or upstream checker edits were used",
                        "Curves require actual shaded/silhouette render inspection",
                        "This author groom still requires separate game bake/export validation"]}
    if report_path:
        path = Path(report_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return report
