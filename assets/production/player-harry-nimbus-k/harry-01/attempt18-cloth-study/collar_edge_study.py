"""Opt-in collar edge study. Invoke only in the parent's HARRY18_REVIEW copy.

No loading, saving, exporting, posing, subdivision, rendering, or game changes.
The new mesh datablocks retain the old UVs and weights. Optional edge bevels
remain modifiers, so the authoring mesh topology/skin contract stays unchanged.
This is an unexecuted appearance experiment, not an accepted asset.
"""
import math

import bpy
from mathutils import Vector

SCENE = "HARRY18_REVIEW"
SHIRT = "Harry_Folded_Collar_Sewn_Stand_And_Leaves"
ROBE = "Harry_Connected_Tailored_Robe"
MARK = "h18_collar_edge_study"


def _smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)


def _get(name):
    if bpy.context.scene.name != SCENE:
        raise RuntimeError("Only execute in the independent " + SCENE + " scene")
    obj = bpy.data.objects.get(name)
    if obj is None or obj.type != "MESH":
        raise RuntimeError("Missing authored mesh: " + name)
    if obj.data.shape_keys:
        raise RuntimeError("Shape keys require a separate key-preserving edit")
    error = max(abs(obj.matrix_world[r][c] - float(r == c))
                for r in range(4) for c in range(4))
    if error > 1e-5:
        raise RuntimeError("Expected +Y front / +Z up identity mesh: " + name)
    return obj


def _paired_shell(mesh):
    """Verify, rather than assume, the old applied-Solidify vertex ordering."""
    count = len(mesh.vertices)
    if count % 2:
        return None
    half = count // 2
    pairs = [(i, i + half) for i in range(half)]
    good = 0
    for a, b in pairs:
        outer, inner = mesh.vertices[a], mesh.vertices[b]
        delta = inner.co - outer.co
        if .00015 < delta.length < .006 and delta.dot(outer.normal) < -.00010:
            good += 1
    # Shell endpoints at complex folds can have averaged normals. Require a
    # very strong global correspondence and recheck every edited local pair.
    return pairs if good / max(1, half) > .97 else None


def _leaf_target(p):
    # The stand is at Z1.360..1.371. Protect it and the pointed outer seam.
    # Source leaves fall to about Z1.325. Existing middle rows receive a
    # small curved roll while the original seam and silhouette tips stay put.
    down = 1.371 - p.z
    interior = _smooth(.010, .021, down) * (1 - _smooth(.035, .048, down))
    front = _smooth(.032, .063, p.y)
    throat = _smooth(.007, .019, abs(p.x))
    amount = interior * front * throat
    return p + Vector((0, .00065 * amount, .00115 * amount))


def _neck_amount(p):
    return _smooth(1.292, 1.335, p.z) * (1 - _smooth(1.363, 1.374, p.z))


def _rim_edges(mesh, which):
    edge_faces = [[] for _ in mesh.edges]
    for poly in mesh.polygons:
        for loop_index in poly.loop_indices:
            edge_faces[mesh.loops[loop_index].edge_index].append(poly)
    chosen = []
    for edge, faces in zip(mesh.edges, edge_faces):
        a, b = (mesh.vertices[i] for i in edge.vertices)
        p = (a.co + b.co) * .5
        if len(faces) != 2 or (a.co - b.co).length < .0025:
            continue
        if faces[0].normal.angle(faces[1].normal, 0.0) < math.radians(42):
            continue
        if which == "shirt":
            selected = p.z < 1.358 and p.z > 1.309 and p.y > .033
        else:
            selected = 1.300 < p.z < 1.366 and abs(p.x) < .115
        if selected:
            chosen.append(edge.index)
    return chosen


def inspect():
    result = {"scene": bpy.context.scene.name, "objects": {}}
    for name, which in [(SHIRT, "shirt"), (ROBE, "robe")]:
        obj = _get(name)
        pairs = _paired_shell(obj.data)
        result["objects"][name] = {
            "vertices": len(obj.data.vertices),
            "uvLayers": [uv.name for uv in obj.data.uv_layers],
            "rigidBone": obj.get("rigidBone"),
            "verifiedOuterInnerPairs": len(pairs) if pairs else 0,
            "candidateRimEdges": len(_rim_edges(obj.data, which)),
            "alreadyApplied": bool(obj.get(MARK)),
            "modifiers": [(m.name, m.type) for m in obj.modifiers],
        }
    result["saved"] = result["rendered"] = result["assetQaAccepted"] = False
    return result


def _bevel(obj, which, width):
    ids = _rim_edges(obj.data, which)
    if not ids:
        return {"edges": 0, "note": "No rim passed the local angle guard"}
    attr = obj.data.attributes.get("bevel_weight_edge")
    if attr is None:
        attr = obj.data.attributes.new("bevel_weight_edge", "FLOAT", "EDGE")
    for item in attr.data:
        item.value = 0.0
    for index in ids:
        attr.data[index].value = 1.0
    mod = obj.modifiers.new("H18 local sewn edge rounding", "BEVEL")
    mod.limit_method = "WEIGHT"
    if hasattr(mod, "edge_weight"):
        mod.edge_weight = attr.name
    mod.width = width
    mod.segments = 2
    mod.affect = "EDGES"
    mod.profile = .5
    mod.use_clamp_overlap = True
    mod.loop_slide = True
    # Keep the modifier unapplied at the stack end for this neutral portrait.
    # Before engine export, bake the chosen topology in rest pose and validate
    # skin weights. Do not pretend evaluated bevel geometry has passed rig QA.
    return {"edges": len(ids), "widthMeters": width,
            "segments": 2, "appliedToMesh": False}


def refine(dry_run=True, thin_black=True, roll_white=True, bevel_edges=True):
    report = inspect()
    objects = [_get(SHIRT), _get(ROBE)]
    if any(obj.get(MARK) for obj in objects):
        raise RuntimeError("Already applied. Use the retained mesh datablock to compare/reset.")
    robe = objects[1]
    pairs = _paired_shell(robe.data)
    if thin_black and pairs is None:
        raise RuntimeError("Could not verify paired Solidify topology; use thin_black=False")
    collar_moves = sum((_leaf_target(v.co) - v.co).length > 1e-8
                       for v in objects[0].data.vertices) if roll_white else 0
    local_pairs = []
    for a, b in pairs or []:
        outer, inner = robe.data.vertices[a], robe.data.vertices[b]
        amount = _neck_amount(outer.co)
        delta = inner.co - outer.co
        if amount > 0 and .0005 < delta.length < .006 and delta.dot(outer.normal) < -.0001:
            local_pairs.append((a, b, amount))
    report["plan"] = {"whiteRolledVertices": collar_moves,
                      "blackNeckPairs": len(local_pairs),
                      "targetLocalShellThicknessMeters": .0016,
                      "whiteRimBevelMeters": .00025,
                      "blackRimBevelMeters": .00035,
                      "dryRun": dry_run}
    if dry_run:
        return report
    for obj in objects:
        old = obj.data
        obj.data = old.copy()
        obj.data.name = old.name + "_H18_CollarStudy"
        obj[MARK + "_old_mesh"] = old.name
    if roll_white:
        for v in objects[0].data.vertices:
            v.co = _leaf_target(v.co)
    if thin_black:
        for a, b, amount in local_pairs:
            outer, inner = robe.data.vertices[a], robe.data.vertices[b]
            delta = inner.co - outer.co
            target = outer.co + delta * min(1.0, .0016 / delta.length)
            inner.co = inner.co.lerp(target, amount)
    for obj, which, width in [(objects[0], "shirt", .00025), (robe, "robe", .00035)]:
        obj.data.update()
        # Existing smoothing is retained. Geometry roll and edge rounding do
        # the work; never soften the pointed collar via global subdivision.
        if bevel_edges:
            report["objects"][obj.name]["bevel"] = _bevel(obj, which, width)
        obj[MARK] = True
    report["appearanceReviewRequired"] = True
    report["broomDrapeAccepted"] = False
    report["assetQaAccepted"] = False
    return report
