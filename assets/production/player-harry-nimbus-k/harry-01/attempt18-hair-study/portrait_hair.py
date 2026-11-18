"""Editable volumetric portrait hair study for the independent Harry18 draft.

Call apply(scene, report_path=None) from the live Blender working-copy scene.
No file loading, scene clearing, rendering, export, or old source edits occur.
The only old objects hidden are the legacy hair in the supplied scene. Existing
Harry18 hair is preserved on repeat calls, including any manual refinements.
Geometry: author +Z up / +Y front; all new hair is weighted to HARRY_Head.
"""

import json
import math
import random
from array import array
from pathlib import Path

import bpy
import bmesh
from mathutils import Matrix, Vector

VERSION = "harry18-volume-hair-study-01"
EYE_Z = 1.4674198627471924


def _principled(material):
    return next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def _material():
    mat = bpy.data.materials.new("Harry18_Deep_Brown_Hair_Study")
    mat.use_nodes = True
    mat.diffuse_color = (.035, .016, .008, 1)
    bsdf = _principled(mat)
    bsdf.inputs["Base Color"].default_value = (.035, .016, .008, 1)
    bsdf.inputs["Roughness"].default_value = .47
    bsdf.inputs["IOR"].default_value = 1.55
    bsdf.inputs["Specular IOR Level"].default_value = .36
    anisotropic = bsdf.inputs.get("Anisotropic")
    if anisotropic is not None:
        anisotropic.default_value = .28
    # Two packed image maps, shared by the whole groom; no procedural-only
    # shading chain is required for subsequent glTF material translation.
    size = 512
    base = array("f")
    normal = array("f")
    rng = random.Random(1819)
    for row in range(size):
        v = row / (size - 1)
        for col in range(size):
            u = col / (size - 1)
            phase = math.tau * (u * 77 + .16 * math.sin(v * math.tau * 2.2))
            fine = math.sin(phase) * .16 + math.sin(phase * 2.71) * .06
            variation = fine + rng.uniform(-.035, .035)
            factor = 1 + variation
            base.extend((.035 * factor, .016 * factor, .008 * factor, 1))
            normal.extend((.5 + .065 * math.cos(phase), .5, .995, 1))
    for suffix, pixels, data in (("BaseColor", base, False), ("Normal", normal, True)):
        image = bpy.data.images.new("Harry18_Hair_512_" + suffix, width=size,
                                    height=size, alpha=True)
        image.colorspace_settings.name = "Non-Color" if data else "sRGB"
        image.pixels.foreach_set(pixels)
        image.update()
        image.pack()
        tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = image
        if data:
            mapping = mat.node_tree.nodes.new("ShaderNodeNormalMap")
            mapping.inputs["Strength"].default_value = .28
            mat.node_tree.links.new(tex.outputs["Color"], mapping.inputs["Color"])
            mat.node_tree.links.new(mapping.outputs["Normal"], bsdf.inputs["Normal"])
        else:
            mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    mat["harry18_portrait_hair"] = VERSION
    return mat


def _mesh(collection, name, vertices, faces, uv_faces, material, rig):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    if mesh.validate(verbose=False):
        raise RuntimeError("Hair geometry required automatic repair: " + name)
    if len(mesh.polygons) != len(uv_faces):
        raise RuntimeError("Hair UV face count mismatch: " + name)
    uv = mesh.uv_layers.new(name="UVMap")
    for polygon, values in zip(mesh.polygons, uv_faces):
        polygon.use_smooth = True
        if len(polygon.loop_indices) != len(values):
            raise RuntimeError("Hair UV corner count mismatch: " + name)
        for loop, value in zip(polygon.loop_indices, values):
            uv.data[loop].uv = value
    # Write UVs before normal repair so BMesh carries UV corner order along
    # when an inward face is reversed, rather than remapping it afterwards.
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if bm.calc_volume(signed=True) < 0:
        bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
    nonmanifold = sum(not e.is_manifold for e in bm.edges)
    degenerate = sum(f.calc_area() < 1e-12 for f in bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    if nonmanifold or degenerate:
        raise RuntimeError("Invalid closed hair volume %s: edges=%d, faces=%d" %
                           (name, nonmanifold, degenerate))
    mesh.update()
    mesh.materials.append(material)
    ob = bpy.data.objects.new(name, mesh)
    collection.objects.link(ob)
    ob["harry18_portrait_hair"] = VERSION
    ob["rigidBone"] = "HARRY_Head"
    ob["purpose"] = "Editable volumetric hair study; visual approval pending"
    if rig is not None:
        # Geometry is authored in armature object space, as in the original
        # retained character; no posed/evaluated geometry is double-transformed.
        ob.parent = rig
        ob.matrix_parent_inverse = Matrix.Identity(4)
        group = ob.vertex_groups.new(name="HARRY_Head")
        group.add(list(range(len(vertices))), 1.0, "REPLACE")
        modifier = ob.modifiers.new("Harry18 existing head skin", "ARMATURE")
        modifier.object = rig
    mesh.calc_loop_triangles()
    ob["triangles"] = len(mesh.loop_triangles)
    return ob


def _cap(collection, center, radii, material, rig):
    sectors, rows = 64, 11
    vertices, faces, uvs = [], [], []
    for inner in (False, True):
        # A closed scalp shell, with each pole a single vertex and a sewn rim.
        scale = .972 if inner else 1.0
        vertices.append(tuple(center + Vector((0, 0, radii.z * scale))))
        for row in range(1, rows + 1):
            t = row / rows
            for j in range(sectors):
                phi = math.tau * j / sectors
                front = max(0, math.cos(phi))
                end = 1.87 - .70 * front + .035 * math.sin(phi * 3 + .4)
                theta = end * t
                flutter = 1 + .012 * math.sin(phi * 7 + theta * 3)
                p = Vector((radii.x * math.sin(theta) * math.sin(phi),
                            radii.y * math.sin(theta) * math.cos(phi),
                            radii.z * math.cos(theta))) * scale
                p.x *= flutter
                vertices.append(tuple(center + p))
    half = 1 + rows * sectors
    for side in range(2):
        start = side * half
        for j in range(sectors):
            faces.append((start, start + 1 + j, start + 1 + (j + 1) % sectors))
            uvs.append(((.5, .5), (.5 + .46 * math.cos(j / sectors * math.tau),
                                    .5 + .46 * math.sin(j / sectors * math.tau)),
                        (.5 + .46 * math.cos((j + 1) / sectors * math.tau),
                         .5 + .46 * math.sin((j + 1) / sectors * math.tau))))
        for row in range(rows - 1):
            for j in range(sectors):
                a = start + 1 + row * sectors + j
                b = start + 1 + row * sectors + (j + 1) % sectors
                faces.append((a, b, b + sectors, a + sectors))
                uvs.append(((j / sectors, row / rows), ((j + 1) / sectors, row / rows),
                            ((j + 1) / sectors, (row + 1) / rows), (j / sectors, (row + 1) / rows)))
    for j in range(sectors):
        a = 1 + (rows - 1) * sectors + j
        b = 1 + (rows - 1) * sectors + (j + 1) % sectors
        faces.append((a, b, b + half, a + half))
        uvs.append(((j / sectors, 0), ((j + 1) / sectors, 0),
                    ((j + 1) / sectors, 1), (j / sectors, 1)))
    return _mesh(collection, "Harry18_Hair_Closed_Scalp", vertices, faces, uvs, material, rig)


def _tube(collection, name, points, width, thickness, center, material, rig, sectors=7):
    # Single apices avoid coincident zero-radius rings / zero-area tip faces.
    vertices = [tuple(points[0])]
    rings = len(points) - 2
    for k in range(1, len(points) - 1):
        t = k / (len(points) - 1)
        tangent = (points[k + 1] - points[k - 1]).normalized()
        radial = (points[k] - center).normalized()
        across = tangent.cross(radial)
        if across.length < 1e-5:
            across = tangent.cross(Vector((0, 1, 0)))
        if across.length < 1e-5:
            across = tangent.cross(Vector((1, 0, 0)))
        across.normalize()
        normal = across.cross(tangent).normalized()
        if normal.dot(radial) < 0:
            normal = -normal
        taper = (.23 + .77 * math.sin(math.pi * t) ** .5) * (1 - .77 * t ** 2)
        for j in range(sectors):
            angle = math.tau * j / sectors
            p = points[k] + across * math.cos(angle) * width * taper
            p += normal * math.sin(angle) * thickness * taper
            vertices.append(tuple(p))
    end = len(vertices)
    vertices.append(tuple(points[-1]))
    faces, uvs = [], []
    for j in range(sectors):
        a, b = 1 + j, 1 + (j + 1) % sectors
        faces.append((0, b, a))
        uvs.append((((j + .5) / sectors, 0), ((j + 1) / sectors, 1 / (rings + 1)),
                    (j / sectors, 1 / (rings + 1))))
    for row in range(rings - 1):
        for j in range(sectors):
            a = 1 + row * sectors + j
            b = 1 + row * sectors + (j + 1) % sectors
            faces.append((a, b, b + sectors, a + sectors))
            uvs.append(((j / sectors, (row + 1) / (rings + 1)),
                        ((j + 1) / sectors, (row + 1) / (rings + 1)),
                        ((j + 1) / sectors, (row + 2) / (rings + 1)),
                        (j / sectors, (row + 2) / (rings + 1))))
    for j in range(sectors):
        a = 1 + (rings - 1) * sectors + j
        b = 1 + (rings - 1) * sectors + (j + 1) % sectors
        faces.append((a, b, end))
        uvs.append(((j / sectors, rings / (rings + 1)),
                    ((j + 1) / sectors, rings / (rings + 1)), ((j + .5) / sectors, 1)))
    return _mesh(collection, name, vertices, faces, uvs, material, rig)


def apply(scene, report_path=None):
    existing = [ob for ob in scene.objects if ob.get("harry18_portrait_hair") == VERSION]
    if existing:
        return {"version": VERSION, "alreadyApplied": True,
                "objects": [ob.name for ob in existing], "manualChangesPreserved": True}
    body = next((ob for ob in scene.objects if ob.type == "MESH" and
                 ob.name.startswith("Harry_Continuous_Body")), None)
    rig = next((ob for ob in scene.objects if ob.type == "ARMATURE" and
                ob.name.startswith("HARRY_PLAYER_RIG")), None)
    if body is None or rig is None or "HARRY_Head" not in rig.data.bones:
        raise RuntimeError("Supply the new Harry working-copy scene with body and head rig")
    skull = [v.co.copy() for v in body.data.vertices if v.co.z > EYE_Z + .035]
    if len(skull) < 30:
        raise RuntimeError("Cannot measure the expected +Z-up portrait scalp")
    top = max(v.z for v in skull)
    center = Vector((0, (max(v.y for v in skull) + min(v.y for v in skull)) / 2,
                     top - .088))
    radii = Vector((max(abs(v.x) for v in skull) + .0035,
                    (max(v.y for v in skull) - min(v.y for v in skull)) / 2 + .004,
                    .099))
    collection = bpy.data.collections.new("Harry18_Portrait_Hair_Study")
    scene.collection.children.link(collection)
    material = _material()
    objects = [_cap(collection, center, radii, material, rig)]
    rng = random.Random(181901)

    def surface(theta, phi, lift=0):
        return center + Vector(((radii.x + lift) * math.sin(theta) * math.sin(phi),
                                (radii.y + lift) * math.sin(theta) * math.cos(phi),
                                (radii.z + lift) * math.cos(theta)))

    def flow(label, count, front=False, fine=False):
        for index in range(count):
            if front:
                # Off-centre part, alternating overlapping fringe directions,
                # with a deliberately uneven brow-level termination.
                sign = -1 if index % 3 else 1
                phi0 = -.34 + rng.uniform(-.28, .35)
                phi1 = sign * rng.uniform(.20, .90)
                theta0 = rng.uniform(.35, .72)
                theta1 = rng.uniform(1.33, 1.55)
            else:
                phi0 = rng.uniform(-math.pi, math.pi)
                phi1 = phi0 + rng.uniform(-.5, .5)
                theta0 = rng.uniform(.14, .86)
                theta1 = rng.uniform(1.23, 1.96)
                if math.cos(phi1) > .65:
                    theta1 = min(theta1, 1.38)
            lift = rng.uniform(.005, .014) if not fine else rng.uniform(.010, .020)
            bend = rng.uniform(-.19, .19)
            samples = 14 if not fine else 11
            points = []
            for k in range(samples):
                t = k / (samples - 1)
                theta = theta0 + (theta1 - theta0) * t
                phi = phi0 + (phi1 - phi0) * t + bend * math.sin(t * math.pi)
                puff = .0015 + lift * math.sin(t * math.pi) ** 1.3
                # Small spatial variations break the common radial strip look.
                p = surface(theta, phi, puff)
                p.x += math.sin(t * math.pi * 1.7 + index) * .0012 * math.sin(t * math.pi)
                points.append(p)
            width = rng.uniform(.0055, .0115) if front else rng.uniform(.0045, .009)
            if fine:
                width *= .34
            ob = _tube(collection, "Harry18_Hair_%s_%02d" % (label, index), points,
                       width, width * (.28 if fine else .36), center, material, rig,
                       sectors=6 if fine else 8)
            objects.append(ob)

    flow("Primary_Fringe", 18, front=True)
    flow("Primary_Crown_And_Sides", 38)
    flow("Secondary_Fringe", 18, front=True, fine=True)
    flow("Secondary_Crown", 35, fine=True)
    flow("Silhouette_Flyaways", 18, fine=True)
    hidden = []
    for ob in scene.objects:
        if ob.name.startswith(("Harry_Messy_Hair_Base", "Harry_Hair_Clump_")):
            ob.hide_render = True
            for view_layer in scene.view_layers:
                if ob.name in view_layer.objects:
                    ob.hide_set(True, view_layer=view_layer)
            hidden.append(ob.name)
    triangles = sum(int(ob["triangles"]) for ob in objects)
    report = {"version": VERSION, "scene": scene.name, "createdObjects": [ob.name for ob in objects],
              "legacyHairHiddenInWorkingScene": hidden, "triangles": triangles,
              "materialCount": 1, "packedImages": 2, "imageResolution": [512, 512],
              "headBone": "HARRY_Head", "rig": rig.name,
              "scalpCenter": list(center), "scalpRadii": list(radii),
              "bodyVerticesChanged": 0, "rootFilesOverwritten": False,
              "localClosedVolumeChecksPassed": True,
              "fullAssetQaExecuted": False, "visualApproval": False,
              "notes": ["Roots intentionally intersect the scalp shell for continuous attachment",
                        "Full actor QA, actual close views and silhouette review remain required",
                        "Repeat apply preserves manually edited study geometry"]}
    if not 15000 <= triangles <= 30000:
        raise RuntimeError("Hair triangle budget outside planned study range: " + str(triangles))
    scene["harry18_portrait_hair_version"] = VERSION
    if report_path:
        path = Path(report_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return report
