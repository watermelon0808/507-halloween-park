"""Author the main-park track around the preserved boarding station in Blender.

Run with the common rides master as the input blend. The route JSON contains
game-space position, quaternion and arc length. Foundation coordinates come
from the same terrain surfaces used for game collision.
"""

import argparse
import hashlib
from importlib import import_module
import json
import math
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Quaternion, Vector


def blender_position(game):
    x, y, z = game
    return Vector((x, -z, y))


def basis(quaternion, local):
    x, y, z, w = quaternion
    return blender_position(Quaternion((w, x, y, z)) @ Vector(local))


def make_material(name, colour, metallic, roughness, emission=0):
    material = bpy.data.materials.new(name)
    material.diffuse_color = (*colour, 1)
    node = next(n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    node.inputs['Base Color'].default_value = (*colour, 1)
    node.inputs['Metallic'].default_value = metallic
    node.inputs['Roughness'].default_value = roughness
    if emission:
        node.inputs['Emission Color'].default_value = (*colour, 1)
        node.inputs['Emission Strength'].default_value = emission
    else:
        # Bake the subtle manufacturing marks into an image the browser can use.
        size = 128
        image = bpy.data.images.new(name + ' finish', width=size, height=size, alpha=False)
        pixels = []
        for v in range(size):
            for u in range(size):
                a, b = u * math.tau / size, v * math.tau / size
                wear = 1 + .084 * math.sin(a * 3 + math.cos(b * 5))
                wear += .06 * math.cos(b * 9 + a * 2) + .04 * math.sin(a * 19 - b * 20)
                pixels.extend([min(1, c * wear) for c in colour] + [1])
        image.pixels.foreach_set(pixels)
        image.pack()
        texture = material.node_tree.nodes.new('ShaderNodeTexImage')
        texture.image = image
        material.node_tree.links.new(texture.outputs['Color'], node.inputs['Base Color'])
    return material


class MeshBatch:
    def __init__(self, name, material, collection):
        self.name, self.material, self.collection = name, material, collection
        self.vertices, self.faces, self.uv_sets = [], [], []

    def round_sections(self, centres, widths, heights, radii, distances, sides=10, closed=False):
        first = len(self.vertices)
        for centre, right, up, radius in zip(centres, widths, heights, radii):
            for side in range(sides):
                angle = math.tau * side / sides
                self.vertices.append(centre + radius * (math.cos(angle) * right + math.sin(angle) * up))
        for i in range(len(centres) if closed else len(centres) - 1):
            j = (i + 1) % len(centres)
            u, v = distances[i] / 3.7, distances[i + 1] / 3.7
            for s in range(sides):
                t = (s + 1) % sides
                self.faces.append((first + i * sides + s, first + j * sides + s,
                                   first + j * sides + t, first + i * sides + t))
                self.uv_sets.append(((u, s / sides), (v, s / sides), (v, (s + 1) / sides), (u, (s + 1) / sides)))
        if not closed:
            for end, centre in [(0, centres[0]), (len(centres) - 1, centres[-1])]:
                origin = len(self.vertices)
                self.vertices.append(centre)
                for s in range(sides):
                    a, b = first + end * sides + s, first + end * sides + (s + 1) % sides
                    self.faces.append((origin, a, b) if end == 0 else (origin, b, a))
                    self.uv_sets.append(((0, 0), (.03, 0), (0, .03)))

    def beam(self, start, end, radius, end_radius=None, sides=8):
        axis = (end - start).normalized()
        right = axis.cross(Vector((0, 0, 1) if abs(axis.z) < .85 else (0, 1, 0))).normalized()
        up = right.cross(axis)
        self.round_sections([start, end], [right] * 2, [up] * 2, [radius, end_radius or radius], [0, (end - start).length], sides)

    def finish(self):
        if not self.faces:
            return None
        mesh = bpy.data.meshes.new(self.name + ' geometry')
        mesh.from_pydata(self.vertices, [], self.faces)
        uv = mesh.uv_layers.new(name='Finish')
        for face, coordinates in zip(mesh.polygons, self.uv_sets):
            for index, coordinate in zip(face.loop_indices, coordinates):
                uv.uv[index].vector = coordinate
            face.use_smooth = len(face.vertices) == 4
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        if any(not e.is_manifold for e in bm.edges):
            raise ValueError(f'{self.name} has an open seam')
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        obj = bpy.data.objects.new(self.name, mesh)
        self.collection.objects.link(obj)
        obj.data.materials.append(self.material)
        return obj


def retain_station():
    markers = ('W1 coaster passenger station', 'W1 grounded coaster boarding stair',
               'W1 true elevated station connecting gangway', 'W1 station gangway connected handrail')
    roots = [obj for obj in bpy.data.objects if obj.name.startswith(markers)]
    if len(roots) != 5:
        raise ValueError('Original Blender station and stair pieces were not found')
    bpy.context.view_layer.update()
    keep = set(roots)
    for obj in roots:
        transform = obj.matrix_world.copy()
        obj.parent = None
        obj.matrix_world = transform
        keep.update(obj.children_recursive)
    for obj in list(bpy.data.objects):
        if obj not in keep:
            bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.orphans_purge(do_recursive=True)
    return keep


def make_review_scene(centre, night):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 920
    scene.render.resolution_y = 576
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = 'AgX'
    world = bpy.data.worlds.new('Track inspection sky')
    sky = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
    sky.inputs['Color'].default_value = (.11, .15, .29, 1) if night else (.46, .60, .74, 1)
    sky.inputs['Strength'].default_value = .45 if night else .7
    scene.world = world
    camera = bpy.data.objects.new('Track inspection', bpy.data.cameras.new('Track inspection'))
    scene.collection.objects.link(camera)
    camera.location = centre + Vector((210, -229, 127))
    camera.rotation_euler = (centre - camera.location).to_track_quat('-Z', 'Y').to_euler()
    camera.data.lens = 40
    scene.camera = camera
    for name, angle, colour, power in [
        ('Key', (.52, -.51, -.4), (.58, .70, 1) if night else (1, .81, .65), 1.75 if night else 3.7),
        ('Fill', (.72, .55, .81), (1, .53, .28) if night else (.63, .75, 1), .7 if night else .54),
    ]:
        light = bpy.data.lights.new(name, 'SUN')
        light.energy, light.color = power, colour
        obj = bpy.data.objects.new(name, light)
        scene.collection.objects.link(obj)
        obj.rotation_euler = angle
    return scene


def compact_station_textures(station):
    materials = {slot.material for obj in station for slot in obj.material_slots if slot.material}
    images = {node.image for material in materials if material.node_tree for node in material.node_tree.nodes
              if node.type == 'TEX_IMAGE' and node.image}
    for image in images:
        width, height = image.size
        if max(width, height) > 1024:
            scale = 1024 / max(width, height)
            image.scale(round(width * scale), round(height * scale))
            image.update()
            image.pack()


def build(options):
    route = json.loads(options.route.read_text())
    footings = json.loads(options.footings.read_text())
    original = json.loads(options.layout.read_text(encoding='utf-8-sig'))['rides']['coaster']
    if len(route) < 30 or (Vector(route[0]['position']) - Vector(route[-1]['position'])).length > .001:
        raise ValueError('The track must form one closed route')
    station = retain_station()
    station_offset = blender_position(options.offset)
    for obj in station:
        if obj.parent not in station:
            obj.location += station_offset
    bpy.context.view_layer.update()
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    collection = bpy.data.collections.new('Twilight Park | Dark Forest Coaster')
    scene.collection.children.link(collection)
    rails = MeshBatch('Polished running rails', make_material('Cold rolled steel', (.56, .60, .65), 1, .28), collection)
    spine = MeshBatch('Oxide maroon box spine', make_material('Enamel oxide maroon', (.19, .042, .044), 0, .51), collection)
    ties = MeshBatch('Fastened rail saddles', make_material('Cast saddle steel', (.09, .13, .19), 0, .48), collection)
    spans = MeshBatch('Riveted tower supports', make_material('Painted graphite columns', (.059, .081, .107), 0, .49), collection)
    pads = MeshBatch('Aggregate foundation blocks', make_material('Warm cast concrete', (.27, .24, .20), 0, .84), collection)
    gold = MeshBatch('Amber approach markers', make_material('Sealed bronze marker glass', (.83, .39, .10), 0, .33, emission=.63), collection)
    positions = [blender_position(row['position']) for row in route[:-1]]
    rights = [basis(row['quaternion'], (1, 0, 0)) for row in route[:-1]]
    ups = [basis(row['quaternion'], (0, 1, 0)) for row in route[:-1]]
    distance = [row['distance'] for row in route]
    for sign in (-1, 1):
        rails.round_sections([p + sign * .57 * r for p, r in zip(positions, rights)], rights, ups, [.082] * len(positions), distance, 10, True)
    spine.round_sections([p - .47 * u for p, u in zip(positions, ups)], rights, ups, [.176] * len(positions), distance, 8, True)
    last_tie = last_marker = -math.inf
    for i, (p, r, u, meters) in enumerate(zip(positions, rights, ups, distance)):
        if meters - last_tie < 1.58:
            continue
        left, right, bottom = p - .60 * r - .056 * u, p + .60 * r - .056 * u, p - .49 * u
        ties.beam(left, right, .061)
        ties.beam(left, bottom, .045)
        ties.beam(right, bottom, .045)
        last_tie = meters
        if meters - last_marker > 7.2:
            gold.beam(bottom + .14 * r, bottom + .22 * r, .067, sides=8)
            gold.beam(bottom - .14 * r, bottom - .22 * r, .067, sides=8)
            last_marker = meters
    colliders = [row for row in original['staticColliders'] if not row['id'].startswith(('ride:coaster:Concrete pier footing', 'ride:coaster:Coaster braced support'))]
    for row in footings:
        endpoints = []
        for index, leg in enumerate(row['legs']):
            base, attach = blender_position(leg['base']), blender_position(leg['attach'])
            vertical = Vector((0, 0, 1))
            bottom = base + .47 * vertical
            pads.beam(base - .15 * vertical, bottom, .96, .79, 8)
            spans.beam(bottom, attach, .29, .21, 8)
            spans.beam(bottom - .04 * vertical, bottom + .16 * vertical, .45, .38, 8)
            endpoints.append((bottom, attach))
            # Runtime translates the entire station collision contract. Keep
            # these rebuilt footing bounds in that contract's source frame.
            x, y, z = (coordinate - offset for coordinate, offset in zip(leg['base'], options.offset))
            colliders.append({'id': f"coaster-main-foundation:{row['index']}:{index}", 'gameBounds':
                              {'minX': x-.70, 'maxX': x+.70, 'minY': y-.13, 'maxY': y+.53, 'minZ': z-.70, 'maxZ': z+.70}})
        if len(endpoints) == 2:
            (left, left_top), (right, right_top) = endpoints
            # Vertically stagger neighbouring cross-braces. At the folded
            # turn their planes would otherwise coincide across nearby legs.
            stagger = .025 if row['index'] % 2 else -.025
            for u in (.23 + stagger, .48 + stagger, .72 + stagger):
                if (left_top - left).length < 5.6:
                    break
                spans.beam(left.lerp(left_top, u), right.lerp(right_top, u + .15), .093, sides=6)
                spans.beam(right.lerp(right_top, u), left.lerp(left_top, u + .15), .093, sides=6)
    track_objects = {b.finish() for b in (rails, spine, ties, spans, pads, gold)}
    bpy.ops.file.pack_all()
    review_centre = Vector((-254, 345, 24)) + station_offset
    review = make_review_scene(review_centre, False)
    options.blend.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(options.blend), copy=True)
    compact_station_textures(station)
    export_objects = station | track_objects
    bpy.ops.object.select_all(action='DESELECT')
    for obj in export_objects:
        obj.select_set(True)
    options.glb.parent.mkdir(parents=True, exist_ok=True)
    # The stock meshopt filter at 12 bits can shift exterior track vertices
    # by centimetres because the mesh stores full park coordinates.
    import_module('io_scene_gltf2.io.exp.meshopt').EXP_FILTER_BITS = 22
    exported = bpy.ops.export_scene.gltf(filepath=str(options.glb), export_format='GLB', use_selection=True,
                                         export_animations=False, export_extras=True, export_meshopt_compression_enable=True)
    if exported != {'FINISHED'}:
        raise ValueError('Track export did not complete')
    content = options.glb.read_bytes()
    asset = {'id': 'ride-coaster-track-main', 'kind': 'ride', 'url': '/assets/world-v1/rides/coaster-track-main.glb',
             'bytes': len(content), 'sha256': hashlib.sha256(content).hexdigest()}
    override = {'trackAssetId': asset['id'], 'staticColliders': colliders,
                'description': '低空直冲，两次垂直倒挂和一次斜向翻转，自动进入第一视角。'}
    options.glb.with_suffix('.layout.json').write_text(json.dumps({'schemaVersion': 1, 'asset': asset,
        'rides': {'coaster': override}}, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
    if options.views:
        options.views.mkdir(parents=True, exist_ok=True)
        for mode in ('day', 'night'):
            if mode == 'night':
                for obj in list(scene.objects):
                    if obj.type in ('LIGHT', 'CAMERA'):
                        bpy.data.objects.remove(obj, do_unlink=True)
                review = make_review_scene(review_centre, True)
            review.render.filepath = str(options.views / f'track-{mode}.png')
            bpy.ops.render.render(write_still=True)
    geometry = {}
    for obj in sorted(track_objects, key=lambda item: item.name):
        obj.data.calc_loop_triangles()
        geometry[obj.name] = len(obj.data.loop_triangles)
    print(json.dumps({'bytes': len(content), 'meshes': geometry, 'piers': sum(len(row['legs']) for row in footings)}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    for arg in ('route', 'footings', 'layout', 'glb', 'blend'):
        parser.add_argument('--' + arg, required=True, type=Path)
    parser.add_argument('--views', type=Path)
    parser.add_argument('--offset', nargs=3, default=(0, 0, 0), type=float, metavar=('X', 'Y', 'Z'))
    options = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    for key, value in vars(options).items():
        if isinstance(value, Path):
            setattr(options, key, value.resolve())
    build(options)
