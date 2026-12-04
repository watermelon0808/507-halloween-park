"""Rebuild the playable Explorer from its character source, preserving atlas and rig."""

import argparse
from bisect import bisect_right
from collections import Counter, defaultdict
import hashlib
import json
import struct
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree


def topology(bm):
    return {
        'vertices': len(bm.verts),
        'triangles': sum(len(face.verts) - 2 for face in bm.faces),
        'openEdges': sum(edge.is_boundary for edge in bm.edges),
        'overconnectedEdges': sum(len(edge.link_faces) > 2 for edge in bm.edges),
    }


def weld_surface(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    original = topology(bm)
    target_map = bmesh.ops.find_doubles(bm, verts=list(bm.verts), dist=.000015)['targetmap']
    face_uses = Counter()
    for edge in bm.edges:
        a, b = (target_map.get(vertex, vertex) for vertex in edge.verts)
        if a != b:
            face_uses[frozenset((a, b))] += len(edge.link_faces)
    contacts = {vertex for edge, count in face_uses.items() if count > 2 for vertex in edge}
    bmesh.ops.weld_verts(bm, targetmap={source: target for source, target in target_map.items() if target not in contacts})
    welded = topology(bm)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return original, welded


def clean_simplified_surface(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    wire = [edge for edge in bm.edges if not edge.link_faces]
    bmesh.ops.delete(bm, geom=wire, context='EDGES')
    loose = [vert for vert in bm.verts if not vert.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    atlas = bm.loops.layers.uv.active
    corrected = 0
    for face in bm.faces:
        loops = list(face.loops)
        uv = [loop[atlas].uv.copy() for loop in loops]
        if abs((uv[1] - uv[0]).cross(uv[2] - uv[0])) >= 1e-10:
            continue
        # A collapsed UV edge can leave a valid triangle sampling one line or
        # texel. Keep its original atlas address and give it a subpixel span.
        a, b = max(((0, 1), (1, 2), (2, 0)), key=lambda pair: (uv[pair[1]] - uv[pair[0]]).length_squared)
        c = 3 - a - b
        direction = uv[b] - uv[a]
        if direction.length < .00015:
            uv[b] = uv[a] + Vector((.00015 if uv[a].x < .9998 else -.00015, 0))
            direction = uv[b] - uv[a]
        perpendicular = Vector((-direction.y, direction.x)).normalized() * .00015
        offset = uv[c] + perpendicular
        if not all(0 <= axis <= 1 for axis in offset):
            offset = uv[c] - perpendicular
        if not all(0 <= axis <= 1 for axis in offset):
            offset = uv[c].lerp(Vector((.5, .5)), .0005) + perpendicular * .3
        uv[c] = offset
        for loop, point in zip(loops, uv):
            loop[atlas].uv = point
        corrected += 1
    finished = topology(bm)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return finished, corrected, len(wire)


SLEEVE_INNER_X = [(2.55, .795), (2.79, .675), (3.13, .670), (3.58, .642),
                  (3.98, .595), (4.39, .530), (4.75, .435), (5.05, .446)]


def smoothstep(low, high, value):
    t = min(1, max(0, (value - low) / (high - low)))
    return t * t * (3 - 2 * t)


def sleeve_mask(point):
    x, y, height = point
    side = 'L' if x > 0 else 'R'
    z = min(SLEEVE_INNER_X[-1][0], max(SLEEVE_INNER_X[0][0], height))
    step = max(1, min(len(SLEEVE_INNER_X) - 1, bisect_right(SLEEVE_INNER_X, (z, float('inf')))))
    (z0, inner0), (z1, inner1) = SLEEVE_INNER_X[step - 1:step + 1]
    inner = inner0 + (inner1 - inner0) * ((z - z0) / (z1 - z0))
    # Limit the sleeve region to the physical arm. In bind pose the forearm
    # touches the cargo pouch and the machinery, which use the torso's bones.
    rear_edge = (.105 if side == 'L' else .210) + .055 * smoothstep(3.2, 4.48, height)
    front_edge = -.755 if side == 'L' else -.66
    mask = smoothstep(inner - .045, inner + .065, abs(x))
    mask *= (1 - smoothstep(rear_edge - .055, rear_edge + .055, y))
    mask *= smoothstep(front_edge - .045, front_edge + .075, y)
    mask *= 1 - smoothstep(1.02, 1.13, abs(x))
    mask *= smoothstep(2.57, 2.72, height) * (1 - smoothstep(4.94, 5.17, height))
    return mask


def remove_sleeve_islands(bm):
    remaining = set(bm.verts)
    discard = []
    while remaining:
        vertex = remaining.pop()
        part = [vertex]
        for vertex in part:
            for edge in vertex.link_edges:
                neighbor = edge.other_vert(vertex)
                if neighbor in remaining:
                    remaining.remove(neighbor)
                    part.append(neighbor)
        if len(part) > 64:
            continue
        center = sum((vert.co for vert in part), Vector()) / len(part)
        # Only fragments left on the human sleeve and glove cut are removed.
        # Keep the small bolted parts on the backpack and mechanical hands.
        if .180 < abs(center.x) < .329 and -.230 < center.y < -.026 and .69 < center.z < 1.15:
            discard.extend(part)
    bmesh.ops.delete(bm, geom=discard, context='VERTS')


def fit_jacket_lining(body):
    clavicles = ('upper_arm.', 'forearm.', 'hand.', 'shoulder.')
    for vertex in body.data.vertices:
        co = vertex.co
        if abs(co.x) > .511 or not 3.19 <= co.z <= 4.95:
            continue
        if any(body.vertex_groups[g.group].name.startswith(clavicles) for g in vertex.groups):
            continue
        toward_side = smoothstep(.20, .51, abs(co.x))
        expansion = .13 + .025 * smoothstep(3.85, 4.57, co.z)
        co.x += expansion * toward_side * (1 if co.x > 0 else -1)
        # Close the lateral jacket where sleeves lift. Leave the front lapels
        # and zipper unaffected and taper the gusset toward the hem.
        co.y += ((co.y + .12) * .42 + .015) * toward_side
        # Keep the waist closed even when the thighs swing forward and the
        # outer coat lifts. The inner hem overlaps the trousers beneath it.
        co.z -= .24 * (1 - smoothstep(3.2, 3.78, co.z))
    body.data.update()


def add_textured_sleeves(path, target_rig, material):
    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    imported = set(bpy.data.objects) - existing
    sleeves = next(obj for obj in imported if obj.type == 'MESH' and obj.vertex_groups)
    sleeve_world = sleeves.matrix_world.copy()
    sleeves.parent = target_rig
    sleeves.matrix_parent_inverse = target_rig.matrix_world.inverted()
    sleeves.matrix_basis = sleeve_world
    next(mod for mod in sleeves.modifiers if mod.type == 'ARMATURE').object = target_rig
    bm = bmesh.new()
    bm.from_mesh(sleeves.data)
    bmesh.ops.delete(bm, geom=[face for face in bm.faces if face.material_index != 0], context='FACES')
    # Keep the textured yellow shell; continuous gloves carry the hand shape.
    bmesh.ops.delete(bm, geom=[face for face in bm.faces if all((sleeve_world @ v.co).z < 3.09 for v in face.verts)], context='FACES')
    bm.to_mesh(sleeves.data)
    bm.free()
    sleeves.data.materials.clear()
    sleeves.data.materials.append(material)
    sleeves.name = 'Explorer_TexturedSleeves'
    sleeves.data.update()
    for obj in imported - {sleeves}:
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.ops.object.select_all(action='DESELECT')
    sleeves.select_set(True)
    return sleeves


def bind_to_repaired_rig(body, prior_blend, scale, floor):
    # Keep the repaired action rig and transfer its smooth weight field to the
    # restored atlas surface. The source skin jumps between bones on adjoining
    # patches, which makes the jacket and knees tear under gameplay poses.
    with bpy.data.libraries.load(str(prior_blend)) as (source, matched):
        matched.objects = ['Hero_Rig', 'Hero_Body']
    donor_rig, donor_body = matched.objects
    for obj in (donor_rig, donor_body):
        bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    skin = bmesh.new()
    skin.from_mesh(body.data)

    # The verified sleeve and glove interiors follow their own deformation
    # rather than stretching the fragmented source geometry at the armpit.
    def sleeve_part(vert):
        position = (body.matrix_world @ vert.co) * scale
        position.z -= floor * scale
        x, y, z = position
        if .64 < abs(x) < 1.09 and y < -.10 and 2.38 < z < 3.25:
            return True
        return sleeve_mask(position) > .34

    bmesh.ops.delete(skin, geom=[face for face in skin.faces if all(sleeve_part(v) for v in face.verts)], context='FACES')
    remove_sleeve_islands(skin)
    skin.to_mesh(body.data)
    skin.free()
    body.data.update()
    outer = {vertex for face in donor_body.data.polygons if face.material_index == 0 for vertex in face.vertices}
    tree = KDTree(len(outer))
    donor_weights = {}
    for index in sorted(outer):
        vertex = donor_body.data.vertices[index]
        scores = [(donor_body.vertex_groups[entry.group].name, entry.weight) for entry in vertex.groups]
        base = [(name, weight) for name, weight in scores if not name.startswith(('upper_arm.', 'forearm.', 'hand.', 'shoulder.'))]
        total = sum(weight for _, weight in base)
        tree.insert(donor_body.matrix_world @ vertex.co, index)
        donor_weights[index] = [(name, weight / total) for name, weight in base] if total > .14 else []
    tree.balance()

    group_names = sorted({bone.name for bone in donor_rig.data.bones if bone.use_deform})
    body.vertex_groups.clear()
    groups = {name: body.vertex_groups.new(name=name) for name in group_names}
    for vertex in body.data.vertices:
        point = (body.matrix_world @ vertex.co) * scale
        point.z -= floor * scale
        candidates = tree.find_n(point, 18)
        scores = defaultdict(float)
        # Smooth beyond individual UV islands, while keeping narrow cuffs and
        # the original joint placement substantially local.
        closest_distance = candidates[0][2]
        for _, index, distance in candidates:
            if distance > closest_distance + .13:
                break
            factor = 1 / (.0036 + distance * distance)**1.5
            for name, value in donor_weights[index]:
                scores[name] += value * factor
        if not scores:
            scores['chest' if point.z > 3.45 else 'hips'] = 1
        base_total = sum(scores.values())
        combined = [(name, value / base_total) for name, value in scores.items()]
        influences = sorted(combined, key=lambda pair: pair[1], reverse=True)[:4]
        total = sum(value for _, value in influences)
        if total <= 0:
            raise RuntimeError(f'Missing repaired skin weights at vertex {vertex.index}')
        for name, value in influences:
            if value > 0:
                groups[name].add([vertex.index], value / total, 'REPLACE')

    # Preserve the unposed source coordinates in the same six-metre envelope
    # used by the existing first-person rig and wardrobe height fit.
    source_rig = body.parent
    world = body.matrix_world.copy()
    body.parent = None
    body.matrix_world = Matrix.Translation((0, 0, -floor * scale)) @ Matrix.Scale(scale, 4) @ world
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    donor_world = donor_rig.matrix_world.copy()
    bpy.context.view_layer.update()
    keep_world = body.matrix_world.copy()
    body.parent = donor_rig
    body.matrix_parent_inverse = donor_world.inverted()
    body.matrix_basis = keep_world
    armature = next(modifier for modifier in body.modifiers if modifier.type == 'ARMATURE')
    armature.object = donor_rig
    bpy.data.objects.remove(source_rig, do_unlink=True)
    lining = bmesh.new()
    lining.from_mesh(donor_body.data)
    bmesh.ops.delete(lining, geom=[face for face in lining.faces if face.material_index == 0], context='FACES')
    lining.to_mesh(donor_body.data)
    lining.free()
    donor_body.name = 'Explorer_SleeveAndBodyLining'
    fit_jacket_lining(donor_body)
    donor_body.select_set(True)
    donor_rig.name = 'Explorer_Rig'
    return donor_rig


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('source', type=Path)
    parser.add_argument('prior_blend', type=Path)
    parser.add_argument('prior_runtime', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--textured-sleeves', required=True, type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    args.output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(args.source))
    body = bpy.data.objects['Hero_Body']
    rig = bpy.data.objects['Hero_Rig']
    rig.animation_data_clear()
    for bone in rig.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    body.data.validate(clean_customdata=False)

    # The importer splits coincident points at atlas boundaries. Reconnect the
    # surface before collapsing edges, retaining the per-face-corner UV data.
    original, welded = weld_surface(body.data)

    bpy.context.view_layer.update()
    heights = [(body.matrix_world @ vertex.co).z for vertex in body.data.vertices]
    scale = 6 / (max(heights) - min(heights))

    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    reduction = body.modifiers.new('Continuous surface retopology', 'DECIMATE')
    reduction.ratio = .36
    reduction.use_collapse_triangulate = True
    bpy.ops.object.modifier_move_up(modifier=reduction.name)
    bpy.ops.object.modifier_apply(modifier=reduction.name)
    finished, corrected_uvs, removed_wires = clean_simplified_surface(body.data)
    rig = bind_to_repaired_rig(body, args.prior_blend, scale, min(heights))

    images = {}
    for material in body.data.materials:
        for node in material.node_tree.nodes:
            if node.type != 'TEX_IMAGE' or node.image is None:
                continue
            image = node.image
            size = 1024 if image.name.endswith('_rm') else 2048
            image.scale(size, size)
            image.file_format = 'PNG'
            image.pack()
            images[image.name] = list(image.size)

    rig['assetRole'] = 'playable-explorer'
    rig['role'] = 'wearable-character-rig'
    rig['sourceAtlas'] = 'Hero_rigged.glb'
    body['assetRole'] = 'character-and-mechanical-backpack'
    add_textured_sleeves(args.textured_sleeves, rig, body.data.materials[0])
    body.select_set(True)
    bpy.data.objects['Explorer_SleeveAndBodyLining'].select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=str(args.output / 'explorer-repair.blend'))
    glb = args.output / 'explorer-repair.glb'
    bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', use_selection=True,
                             export_animations=False, export_extras=True,
                             export_image_format='WEBP', export_image_quality=95,
                             export_meshopt_compression_enable=True)
    preserve_runtime_bind(glb, args.prior_runtime)
    document, _ = unpack_glb(glb)
    report = {
        'source': args.source.name,
        'sourceSha256': hashlib.sha256(args.source.read_bytes()).hexdigest(),
        'runtimeSha256': hashlib.sha256(glb.read_bytes()).hexdigest(),
        'runtimeBytes': glb.stat().st_size,
        'originalTopology': original,
        'weldedTopology': welded,
        'outputTopology': finished,
        'correctedCollapsedUvFaces': corrected_uvs,
        'removedNonrenderingEdges': removed_wires,
        'joints': len(rig.data.bones),
        'runtimeTriangles': sum(document['accessors'][primitive['indices']]['count'] // 3
                                for mesh in document['meshes'] for primitive in mesh['primitives']),
        'materials': len(document['materials']),
        'images': images,
    }
    (args.output / 'asset.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(report))


def unpack_glb(path):
    raw = path.read_bytes()
    json_size = struct.unpack_from('<I', raw, 12)[0]
    return json.loads(raw[20:20 + json_size]), raw[28 + json_size:]


def preserve_runtime_bind(glb, prior_glb):
    # Blender rolls some imported bone axes when it re-exports them. Reuse the
    # exact running bind and rest, since the existing palm/IK tune depends on
    # it. Both skinned surfaces use the same model-space six-metre coordinates.
    doc, buffer = unpack_glb(glb)
    prior, prior_buffer = unpack_glb(prior_glb)
    current_skin, prior_skin = doc['skins'][0], prior['skins'][0]
    names = lambda d, skin: [d['nodes'][i]['name'] for i in skin['joints']]
    if names(doc, current_skin) != names(prior, prior_skin):
        raise RuntimeError('The restored model must preserve the existing joint order')
    prior_bones = dict(zip(names(prior, prior_skin), (prior['nodes'][i] for i in prior_skin['joints'])))
    transforms = ('translation', 'rotation', 'scale', 'matrix')
    current_scene = doc['scenes'][doc['scene']]
    prior_scene = prior['scenes'][prior['scene']]
    nodes = [(doc['nodes'][i], prior_bones[doc['nodes'][i]['name']]) for i in current_skin['joints']]
    nodes.append((doc['nodes'][current_scene['nodes'][0]], prior['nodes'][prior_scene['nodes'][0]]))
    for node, old in nodes:
        for key in transforms:
            node.pop(key, None)
            if key in old:
                node[key] = old[key]
    accessor = doc['accessors'][current_skin['inverseBindMatrices']]
    old_accessor = prior['accessors'][prior_skin['inverseBindMatrices']]
    old_view = prior['bufferViews'][old_accessor['bufferView']]
    start = old_view.get('byteOffset', 0) + old_accessor.get('byteOffset', 0)
    joint_data = prior_buffer[start:start + len(current_skin['joints']) * 64]
    if len(joint_data) != len(current_skin['joints']) * 64 or old_view['buffer'] != 0:
        raise RuntimeError('Unexpected old skin buffer format')
    bind_view = {'buffer': 0, 'byteOffset': len(buffer), 'byteLength': len(joint_data)}
    buffer += joint_data
    accessor['bufferView'] = len(doc['bufferViews'])
    accessor.pop('byteOffset', None)
    doc['bufferViews'].append(bind_view)
    doc['buffers'][0]['byteLength'] = len(buffer)
    json_bytes = json.dumps(doc, separators=(',', ':'), ensure_ascii=False).encode()
    json_bytes += b' ' * (-len(json_bytes) % 4)
    glb.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(json_bytes) + len(buffer)) +
                    struct.pack('<I4s', len(json_bytes), b'JSON') + json_bytes +
                    struct.pack('<I4s', len(buffer), b'BIN\0') + buffer)


if __name__ == '__main__':
    main()
