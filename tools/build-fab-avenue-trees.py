"""Blender reduction of two acquired CC BY Nicholas 3D park trees."""

import collections
import json
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree


SOURCE, OUTPUT, WORK = [Path(item).resolve() for item in sys.argv[sys.argv.index("--") + 1:]]
HEIGHTS = {"Tree_0": ("fab_wide_crown", 6.4), "Tree.001_1": ("fab_upright_crown", 6.8)}
TIERS = {"near": (610, 3000, 220, .63), "far": (270, 1050, 78, .84)}


def vertices(obj):
    coords = np.empty(len(obj.data.vertices) * 3, dtype=np.float32)
    obj.data.vertices.foreach_get("co", coords)
    mat = np.array(obj.matrix_world, dtype=np.float32)
    return coords.reshape(-1, 3) @ mat[:3, :3].T + mat[:3, 3]


def islands(mesh):
    parents = list(range(len(mesh.vertices)))

    def root(index):
        while index != parents[index]:
            parents[index] = parents[parents[index]]
            index = parents[index]
        return index

    for edge in mesh.edges:
        a, b = edge.vertices
        parents[root(a)] = root(b)

    parts = collections.defaultdict(list)
    for face in mesh.polygons:
        parts[root(face.vertices[0])].append(face.index)
    return parts.values()


def raw_parts(objs, origin, scale):
    for obj in objs:
        mesh = obj.data
        pos = (vertices(obj) - origin) * scale
        uv = np.empty(len(mesh.loops) * 2, dtype=np.float32)
        mesh.uv_layers.active.uv.foreach_get("vector", uv)
        uv = uv.reshape(-1, 2)
        for part in islands(mesh):
            faces = [(tuple(mesh.polygons[i].vertices), mesh.polygons[i].loop_start) for i in part]
            verts = sorted({v for face, _ in faces for v in face})
            points = pos[verts]
            dimensions = points.max(axis=0) - points.min(axis=0)
            yield pos, uv, faces, points.mean(axis=0), float(np.linalg.norm(dimensions))


def make_bark_mesh(name, parts, material, parent):
    points, faces, uvs = [], [], []
    for coords, tex, source_faces, _, _ in parts:
        remap = {}
        for triangle, start in source_faces:
            vert_ids = []
            for index in triangle:
                if index not in remap:
                    remap[index] = len(points)
                    points.append(coords[index])
                vert_ids.append(remap[index])
            faces.append(vert_ids)
            uvs.extend(tex[start:start+len(triangle)])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.uv_layers.new().uv.foreach_set("vector", np.array(uvs, dtype=np.float32).ravel())
    mesh.materials.append(material)
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    return obj


def reduce_bark(tree, parts, material, parent, budget, extant):
    obj = make_bark_mesh(tree + "_bark", parts[:extant], material, parent)
    data = bmesh.new()
    data.from_mesh(obj.data)
    bmesh.ops.remove_doubles(data, verts=list(data.verts), dist=0.00007)
    bmesh.ops.dissolve_degenerate(data, edges=list(data.edges), dist=0.00006)
    bmesh.ops.recalc_face_normals(data, faces=list(data.faces))
    data.to_mesh(obj.data)
    data.free()
    before = len(obj.data.polygons)
    if before > budget:
        modifier = obj.modifiers.new("Branch topology LOD", "DECIMATE")
        modifier.ratio = budget / before
        modifier.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    data = bmesh.new()
    data.from_mesh(obj.data)
    bmesh.ops.dissolve_degenerate(data, edges=list(data.edges), dist=0.00006)
    wire = [e for e in data.edges if not e.link_faces]
    if wire:
        bmesh.ops.delete(data, geom=wire, context="EDGES")
    loose = [v for v in data.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(data, geom=loose, context="VERTS")
    data.to_mesh(obj.data)
    data.free()
    discard_disconnected_branches(obj)
    return obj


def discard_disconnected_branches(obj):
    mesh = obj.data
    parts = list(islands(mesh))
    vertices = [v.co.copy() for v in mesh.vertices]
    faces = [list(f.vertices) for f in mesh.polygons]
    bvh = BVHTree.FromPolygons(vertices, faces, all_triangles=True)
    by_face = {face: group for group, part in enumerate(parts) for face in part}
    neighbours = [set() for part in parts]
    groups = [set(i for face in part for i in faces[face]) for part in parts]
    for group, part in enumerate(parts):
        part_bvh = BVHTree.FromPolygons(vertices, [faces[i] for i in part], all_triangles=True)
        for _, hit in part_bvh.overlap(bvh):
            neighbours[group].add(by_face[hit])
        for i in groups[group]:
            for _, _, hit, _ in bvh.find_nearest_range(vertices[i], .008):
                neighbours[group].add(by_face[hit])
    trunk = max(range(len(parts)), key=lambda i: max(vertices[v].z for v in groups[i]) - min(vertices[v].z for v in groups[i]))
    connected, to_check = {trunk}, [trunk]
    while to_check:
        group = to_check.pop()
        joined = neighbours[group] - connected
        connected.update(joined)
        to_check.extend(joined)
    data = bmesh.new()
    data.from_mesh(mesh)
    data.verts.ensure_lookup_table()
    bmesh.ops.delete(data, geom=[data.verts[v] for i, group in enumerate(groups) if i not in connected for v in group], context="VERTS")
    data.to_mesh(mesh)
    data.free()


def select_leaves(parts, count, seed):
    bins = collections.defaultdict(list)
    rand = random.Random(seed)
    for part in parts:
        if .04 < part[-1] < 0.65:
            key = tuple(math.floor(float(n) / .47) for n in part[-2])
            bins[key].append(part)
    eligible = [part for cell in bins.values() for part in cell]
    # Weight by original leaf-card density but leave at least one silhouette
    # card in every nontrivial crown cell where the original tree has foliage.
    occupied = [cell for cell in bins.values() if len(cell) >= 3]
    rand.shuffle(occupied)
    chosen = [rand.choice(cell) for cell in occupied[:count]]
    taken = {id(part) for part in chosen}
    remaining = [p for p in eligible if id(p) not in taken]
    chosen.extend(rand.sample(remaining, min(count-len(chosen), len(remaining))))
    return chosen


def make_branchlet_atlas(material, path):
    shader = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    image_node = shader.inputs["Base Color"].links[0].from_node
    source = image_node.image
    w, h = source.size
    pixels = np.empty(w * h * 4, dtype=np.float32)
    source.pixels.foreach_get(pixels)
    pixels = pixels.reshape(h, w, 4)
    tile = 512
    result = np.zeros((tile * 2, tile * 2, 4), dtype=np.float32)
    result[:, :, :3] = [.23, .32, .086]
    y, x = np.mgrid[:tile, :tile] / tile
    rand = random.Random(509)
    for variant in range(4):
        u, v = variant % 2, variant // 2
        card = result[tile*v:tile*(v+1), tile*u:tile*(u+1)]
        for i in range(23):
            a = i * 2.39996 + rand.uniform(-.28, .28)
            radius = .38 * math.sqrt((i+.8) / 23)
            px = .50 + radius*math.cos(a)
            py = .50 + radius*math.sin(a)
            spin = a + rand.uniform(-1.0, 1.0)
            cx, cy = x-px, y-py
            sx = .5 + (cx*math.cos(spin)+cy*math.sin(spin)) / rand.uniform(.105, .19)
            sy = .5 + (-cx*math.sin(spin)+cy*math.cos(spin)) / rand.uniform(.175, .295)
            region = (sx>=0) & (sx<=1) & (sy>=0) & (sy<=1)
            left, right = (.025, .55) if (i+variant)%2 else (.561, .974)
            leaf = pixels[(h*(.08 + sy[region]*.84)).astype(int), (w*(left + sx[region]*(right-left))).astype(int)]
            ink = leaf[:, 3] > .37
            chosen = np.flatnonzero(region)[ink]
            sheet = card.reshape(tile*tile, 4).copy()
            sheet[chosen, :3] = leaf[ink, :3] * rand.uniform(.55, .89)
            sheet[chosen, 3] = leaf[ink, 3]
            card[:] = sheet.reshape(tile, tile, 4)
    atlas = bpy.data.images.new("Fab leaf branchlet atlas", width=2*tile, height=2*tile, alpha=True)
    atlas.pixels.foreach_set(result.ravel())
    atlas.filepath_raw = str(path)
    atlas.file_format = "PNG"
    atlas.save()
    atlas.pack()
    image_node.image = atlas
    for link in list(shader.inputs["Normal"].links):
        material.node_tree.links.remove(link)


def make_leaf_cards(name, parts, material, parent, width, seed):
    verts, faces, uv = [], [], []
    rand = random.Random(seed)
    for _, _, _, center, _ in parts:
        theta = rand.uniform(0, math.tau)
        a = np.array([math.cos(theta), math.sin(theta), rand.uniform(-.12,.12)])
        b = np.array([-math.sin(theta)*.56, math.cos(theta)*.56, rand.choice([-1,1]) * .83])
        scale = width * rand.uniform(.40, .63)
        base = len(verts)
        verts.extend([center+(a*p+b*q)*scale for p,q in [(-1,-1),(1,-1),(1,1),(-1,1)]])
        faces.extend([(base, base+1, base+2), (base, base+2, base+3)])
        u, v = rand.randrange(2)*.5, rand.randrange(2)*.5
        uv.extend([(u+p,v+q) for p,q in [(.005,.005),(.495,.005),(.495,.495),(.005,.005),(.495,.495),(.005,.495)]])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.uv_layers.new().uv.foreach_set("vector", np.array(uv,dtype=np.float32).ravel())
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    return obj


def empty(name, parent=None, **extras):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    for name, value in extras.items():
        obj[name] = value
    return obj


def metadata(obj):
    obj.data.calc_loop_triangles()
    return {
        "triangles": len(obj.data.loop_triangles),
        "vertices": len(obj.data.vertices),
        "dimensions_m": [round(d, 3) for d in obj.dimensions],
        "minimum_z_m": round(min(v.co.z for v in obj.data.vertices), 3),
    }


def set_tree_height(stem, leaves, height):
    bottom = min(v.co.z for v in stem.data.vertices)
    top = max(v.co.z for obj in (stem, leaves) for v in obj.data.vertices)
    resize = height / (top - bottom)
    for obj in (stem, leaves):
        for vert in obj.data.vertices:
            vert.co.z = (vert.co.z - bottom) * resize
        obj.data.update()


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(SOURCE))
originals = list(bpy.context.scene.objects)
leaf_mat = bpy.data.materials["Tree_leaf"]
bark_mat = bpy.data.materials["Bark_C"]
leaf_mat["tissue"] = "foliage"
bark_mat["tissue"] = "bark"
leaf_mat.surface_render_method = "DITHERED"
leaf_mat.use_backface_culling = False
bark_mat.use_backface_culling = True
WORK.mkdir(parents=True, exist_ok=True)
make_branchlet_atlas(leaf_mat, WORK / "fab-leaf-atlas.png")
for index, size in enumerate((512, 512, 512)):
    image = bpy.data.images[f"Image_{index}"]
    image.scale(size, size)
    image.pack()

report = {}
for index, (source_id, (name, height)) in enumerate(HEIGHTS.items()):
    source = bpy.data.objects[source_id]
    meshes = [o for o in source.children if o.type == "MESH"]
    bark = [o for o in meshes if o.data.materials[0] == bark_mat]
    foli = [o for o in meshes if o.data.materials[0] == leaf_mat]
    trunk = np.concatenate([vertices(o) for o in bark])
    bottom = float(trunk[:, 2].min())
    highest = max(float(vertices(o)[:, 2].max()) for o in meshes)
    foot = trunk[trunk[:, 2] < bottom + .17]
    origin = np.median(foot, axis=0)
    origin[2] = bottom
    factor = height / (highest - bottom)
    bark_parts = sorted(raw_parts(bark, origin, factor), key=lambda part: part[-1], reverse=True)
    leaf_parts = list(raw_parts(foli, origin, factor))
    tree = empty(name, species=name)
    report[name] = {}
    for tier, (leaf_cards, trunk_tris, branches, width) in TIERS.items():
        branch = empty(name + "_" + tier, tree, tier=tier)
        stem = reduce_bark(branch.name, bark_parts, bark_mat, branch, trunk_tris, branches)
        leaves = make_leaf_cards(branch.name+"_leaves", select_leaves(leaf_parts, leaf_cards, 22+index), leaf_mat, branch, width, 42+index)
        set_tree_height(stem, leaves, height)
        bpy.context.view_layer.update()
        report[name][tier] = {"bark": metadata(stem), "foliage": metadata(leaves)}

for obj in originals:
    bpy.data.objects.remove(obj, do_unlink=True)
for mesh in list(bpy.data.meshes):
    if not mesh.users:
        bpy.data.meshes.remove(mesh)
WORK.mkdir(parents=True, exist_ok=True)
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.file.pack_all()
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(WORK / "fab-avenue-trees.blend"), compress=True)
bpy.ops.export_scene.gltf(filepath=str(OUTPUT), export_format="GLB", export_extras=True, export_image_format="AUTO")
(WORK / "mesh-report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
