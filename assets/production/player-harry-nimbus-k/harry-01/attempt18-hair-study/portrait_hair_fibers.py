"""Harry18 revision 2: editable Cycles strand groom, not a game export asset.

Call apply(scene, report_path=None) in the independent Harry18 review scene.
Creates real CURVES fibers with 50--90 micrometre root diameters; hides the
earlier coarse volumetric study in this scene. Does not change the face, rig,
lights, renderer, camera, source files, animation or game runtime.
"""

import json
import math
import random
from array import array
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

VERSION = "harry18-fiber-groom-study-02"
EYE_Z = 1.4674198627471924


def _set(node, name, value):
    socket = node.inputs.get(name)
    if socket is not None:
        socket.default_value = value


def _hair_material(index):
    mat = bpy.data.materials.new("Harry18_Fiber_Melanin_%02d" % index)
    mat.use_nodes = True
    mat.diffuse_color = (.024 + index * .008, .010 + index * .004, .004, 1)
    nodes = mat.node_tree.nodes
    for node in list(nodes):
        nodes.remove(node)
    output = nodes.new("ShaderNodeOutputMaterial")
    hair = nodes.new("ShaderNodeBsdfHairPrincipled")
    if hasattr(hair, "parametrization"):
        hair.parametrization = "MELANIN"
    # Melanin gives warm brown transmitted light rather than white plastic
    # highlights painted onto thick geometry. Every actual fiber has a round
    # sub-pixel cross-section; this is deliberately a Cycles authoring groom.
    _set(hair, "Melanin", (.91, .87, .83)[index])
    _set(hair, "Melanin Redness", (.30, .34, .40)[index])
    _set(hair, "Roughness", (.56, .59, .62)[index])
    _set(hair, "Radial Roughness", .58)
    _set(hair, "Coat", .04)
    _set(hair, "IOR", 1.55)
    _set(hair, "Random Color", .10)
    _set(hair, "Random Roughness", .07)
    mat.node_tree.links.new(hair.outputs[0], output.inputs["Surface"])
    mat["harry18_fiber_groom"] = VERSION
    mat["purpose"] = "Cycles high-detail groom; material bake/export adaptation pending"
    return mat


def _bone_parent(ob, rig):
    # Hair CURVES do not have legacy mesh vertex groups. A rigid head-bone
    # parent is appropriate for a non-simulated groom and follows the exact
    # same head transform without modifying the existing skeleton.
    ob.parent = rig
    ob.parent_type = "BONE"
    ob.parent_bone = "HARRY_Head"
    ob.matrix_parent_inverse = Matrix.Identity(4)
    bpy.context.view_layer.update()
    ob.matrix_world = rig.matrix_world.copy()
    bpy.context.view_layer.update()


def _make_curves(collection, name, strands, material, rig):
    if not hasattr(bpy.data, "hair_curves"):
        raise RuntimeError("This groom requires Blender's native hair_curves data API")
    data = bpy.data.hair_curves.new(name + "_Data")
    data.add_curves([len(points) for points, _ in strands])
    positions = array("f")
    radii = array("f")
    for points, root_radius in strands:
        last = len(points) - 1
        for j, point in enumerate(points):
            t = j / last
            positions.extend(point)
            # The final 15% softens into an actual hair tip, not a fat capsule.
            taper = max(.045, (1 - t ** 2.8) ** .70)
            radii.append(root_radius * taper)
    data.position_data.foreach_set("vector", positions)
    radius = data.attributes.get("radius")
    if radius is None:
        radius = data.attributes.new("radius", "FLOAT", "POINT")
    radius.data.foreach_set("value", radii)
    data.materials.append(material)
    ob = bpy.data.objects.new(name, data)
    collection.objects.link(ob)
    ob["harry18_fiber_groom"] = VERSION
    ob["strandCount"] = len(strands)
    ob["pointCount"] = len(radii)
    ob["rootDiameterMicrometres"] = [50, 90]
    ob["purpose"] = "High-detail editable true hair curves; not approved or game-ready"
    _bone_parent(ob, rig)
    # Numeric validation complements mesh QA, whose MESH filter intentionally
    # skips CURVES. Do not report the mesh checker as validating these fibers.
    if not all(math.isfinite(x) for x in positions):
        raise RuntimeError("Non-finite fiber control point")
    if min(radii) <= 0 or max(radii) > 45.0001e-6:
        raise RuntimeError("Fiber radius outside the planned physical range")
    return ob


def _undercoat(scene, collection, rig):
    old = next((ob for ob in scene.objects if ob.type == "MESH" and
                ob.name.startswith("Harry18_Hair_Closed_Scalp")), None)
    if old is None:
        return None
    mat = bpy.data.materials.new("Harry18_Matte_Follicular_Undercoat")
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    # This dark matte backing sits underneath thousands of crossing strands.
    # It has no glossy highlight and is not the visible groom silhouette.
    _set(bsdf, "Base Color", (.007, .003, .0018, 1))
    _set(bsdf, "Roughness", .92)
    _set(bsdf, "Specular IOR Level", .08)
    mat.diffuse_color = (.007, .003, .0018, 1)
    data = old.data.copy()
    data.materials.clear()
    data.materials.append(mat)
    ob = bpy.data.objects.new("Harry18_Follicular_Undercoat", data)
    collection.objects.link(ob)
    ob["harry18_fiber_groom"] = VERSION
    group = ob.vertex_groups.new(name="HARRY_Head")
    group.add(list(range(len(data.vertices))), 1, "REPLACE")
    ob.parent = rig
    ob.matrix_parent_inverse = Matrix.Identity(4)
    modifier = ob.modifiers.new("Harry18 existing head skin", "ARMATURE")
    modifier.object = rig
    return ob


def apply(scene, report_path=None):
    existing = [ob for ob in scene.objects if ob.get("harry18_fiber_groom") == VERSION]
    if existing:
        return {"version": VERSION, "alreadyApplied": True,
                "objects": [ob.name for ob in existing], "manualChangesPreserved": True}
    body = next((ob for ob in scene.objects if ob.type == "MESH" and
                 ob.name.startswith("Harry_Continuous_Body")), None)
    rig = next((ob for ob in scene.objects if ob.type == "ARMATURE" and
                ob.name.startswith("HARRY_PLAYER_RIG")), None)
    if body is None or rig is None or "HARRY_Head" not in rig.data.bones:
        raise RuntimeError("Harry18 body and existing head skeleton must be in the supplied scene")
    skull = [v.co.copy() for v in body.data.vertices if v.co.z > EYE_Z + .035]
    center = Vector((0, (max(p.y for p in skull) + min(p.y for p in skull)) / 2,
                     max(p.z for p in skull) - .088))
    radii = Vector((max(abs(p.x) for p in skull) + .0035,
                    (max(p.y for p in skull) - min(p.y for p in skull)) / 2 + .004,
                    .099))
    old_objects = [ob for ob in scene.objects if ob.name.startswith(
        ("Harry_Messy_Hair_Base", "Harry_Hair_Clump_", "Harry18_Hair_"))]
    collection = bpy.data.collections.new("Harry18_True_Fiber_Groom_02")
    scene.collection.children.link(collection)
    rng = random.Random(181902)
    groups = [[] for _ in range(3)]
    plan = [("Fringe", 2800, 22), ("Crown", 5800, 24),
            ("Sides", 1700, 24), ("Flyaway", 300, 28)]

    def surface(theta, phi, puff):
        return center + Vector(((radii.x + puff) * math.sin(theta) * math.sin(phi),
                                (radii.y + puff) * math.sin(theta) * math.cos(phi),
                                (radii.z + puff) * math.cos(theta)))

    for style, count, samples in plan:
        for index in range(count):
            if style == "Fringe":
                # Strong asymmetry at the part, with many slightly diverging
                # fibers. Front endings vary above the eyebrows, not one rim.
                theta0 = rng.uniform(.12, .96)
                phi0 = rng.gauss(-.30, .56)
                phi1 = phi0 + rng.uniform(-.24, .42)
                theta1 = rng.uniform(1.22, 1.52)
                lift = rng.uniform(.005, .017)
            elif style == "Crown":
                theta0 = math.acos(1 - rng.random() * .80)
                phi0 = rng.uniform(-math.pi, math.pi)
                theta1 = theta0 + rng.uniform(.48, 1.05)
                phi1 = phi0 + rng.uniform(-.45, .42)
                theta1 = min(theta1, 1.46 if math.cos(phi1) > .55 else 2.02)
                lift = rng.uniform(.005, .019)
            elif style == "Sides":
                theta0 = rng.uniform(.55, 1.52)
                phi0 = rng.choice([-1, 1]) * rng.uniform(.95, 2.95)
                phi1 = phi0 + rng.uniform(-.22, .24)
                theta1 = min(2.10, theta0 + rng.uniform(.34, .68))
                lift = rng.uniform(.003, .014)
            else:
                theta0 = rng.uniform(.23, 1.40)
                phi0 = rng.uniform(-math.pi, math.pi)
                phi1 = phi0 + rng.uniform(-.72, .72)
                theta1 = min(theta0 + rng.uniform(.42, .95), 1.45 if math.cos(phi1) > .6 else 2.08)
                lift = rng.uniform(.014, .032)
            diameter = rng.uniform(50e-6, 90e-6)
            # Per-fiber waves are submillimetre and do not form giant braids.
            wave = rng.uniform(.00010, .00065)
            phase = rng.uniform(0, math.tau)
            bend = rng.uniform(-.16, .16)
            points = []
            for k in range(samples):
                t = k / (samples - 1)
                theta = theta0 + (theta1 - theta0) * t
                phi = phi0 + (phi1 - phi0) * t + bend * math.sin(t * math.pi)
                puff = .0006 + lift * math.sin(t * math.pi) ** .90
                p = surface(theta, phi, puff)
                fade = math.sin(t * math.pi)
                p.x += wave * math.sin(t * math.tau * 1.8 + phase) * fade
                p.y += wave * .60 * math.cos(t * math.tau * 1.2 + phase) * fade
                p.z += wave * .50 * math.sin(t * math.tau * 2.1 + phase) * fade
                points.append(tuple(p))
            tone = rng.choices([0, 1, 2], weights=[.54, .35, .11])[0]
            groups[tone].append((points, diameter / 2))
    materials = [_hair_material(i) for i in range(3)]
    objects = [_make_curves(collection, "Harry18_True_Fibers_%02d" % i,
                            strands, materials[i], rig)
               for i, strands in enumerate(groups)]
    undercoat = _undercoat(scene, collection, rig)
    if undercoat is not None:
        objects.append(undercoat)
    for ob in old_objects:
        ob.hide_render = True
        for view_layer in scene.view_layers:
            if ob.name in view_layer.objects:
                ob.hide_set(True, view_layer=view_layer)
    report = {"version": VERSION, "scene": scene.name,
              "createdObjects": [ob.name for ob in objects],
              "hiddenCoarseOrLegacyHair": [ob.name for ob in old_objects],
              "nativeCurvesObjects": 3, "strandCount": sum(len(s) for s in groups),
              "pointCount": sum(ob.get("pointCount", 0) for ob in objects),
              "rootDiametersMicrometres": [50, 90],
              "shading": "Principled Hair BSDF; melanin dark/brown variants",
              "parentRig": rig.name, "parentBone": "HARRY_Head",
              "bodyVerticesChanged": 0, "oldFilesOverwritten": False,
              "meshQaDoesNotValidateCurves": True,
              "finiteControlPoints": True, "positivePhysicalRadii": True,
              "visualApproval": False, "gameExportReady": False,
              "notes": ["Requires actual Cycles close and three-quarter renders",
                        "Author groom prioritizes visible fine fibers over game triangle budget",
                        "Future game cards/mesh bake is a separate asset production step"]}
    if report_path:
        path = Path(report_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return report
