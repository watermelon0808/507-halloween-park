"""Derive the main park drop tower from the editable expanded-rides source.

Run Blender in background with expanded-rides-v1/editable.blend, then run this
script. The original .blend and the other thirteen rides are left intact.
"""

import gzip
import hashlib
import json
import math
import struct
import subprocess
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'assets/production/expanded-rides-v1/editable.blend'
EDITABLE = ROOT / 'assets/production/world-v1/drop-tower-main'
OUTPUT = ROOT / 'assets/world-v1/rides'
REVIEW = ROOT / '.runtime/drop-tower-main-review'
CENTER = (54, 4, -88)
SAMPLE_RATE = 24


def native(point):
    x, y, z = point
    return Vector((x, -z, y))


def game(v):
    return (float(v.x), float(v.z), float(-v.y))


def point(values):
    return dict(zip('xyz', (round(float(value), 6) for value in values)))


def world_point(x, y, z):
    return point((CENTER[0] + x, CENTER[1] + y, CENTER[2] + z))


def mesh_bounds(obj):
    corners = [game(obj.matrix_world @ Vector(corner)) for corner in obj.bound_box]
    limits = {}
    for axis, name in enumerate('XYZ'):
        limits['min' + name] = min(p[axis] for p in corners)
        limits['max' + name] = max(p[axis] for p in corners)
    return limits


def choose_objects(objects):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def cut_annular_platform(deck):
    # The legacy full disk intersects the tower. Leave a clear shaft through
    # the carriage and retain the outer lip, aged material and atlas tile.
    material = deck.data.materials[0]
    profile = [(2.56, -.16), (3.79, -.16), (3.95, -.10), (3.95, .05),
               (3.83, .12), (2.56, .12), (2.52, .07), (2.52, -.11)]
    count = 64
    vertices = [native((math.cos(i * math.tau / count) * r, y,
                        math.sin(i * math.tau / count) * r))
                for r, y in profile for i in range(count)]
    faces = []
    for row in range(len(profile)):
        next_row = (row + 1) % len(profile)
        for i in range(count):
            j = (i + 1) % count
            faces.append((row * count + i, row * count + j,
                          next_row * count + j, next_row * count + i))
    mesh = bpy.data.meshes.new('Annular_carriage_deck')
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(material)
    deck.data = mesh
    deck.name = 'Annular_carriage_deck'
    uv = mesh.uv_layers.new(name='UVMap')
    for polygon in mesh.polygons:
        for corner in polygon.loop_indices:
            # Project each profile strip into its own atlas strip. The top and
            # bottom faces still read as broad metal, with no degenerate UVs.
            strip = polygon.index // count
            angular_index = mesh.loops[corner].vertex_index % count
            if polygon.index % count == count - 1 and angular_index == 0:
                angular_index = count
            radial_side = int(mesh.loops[corner].vertex_index // count != strip)
            uv.data[corner].uv = ((.035 + .93 * angular_index / count) / 3,
                                  (.035 + .93 * (strip + .15 + .7 * radial_side) / len(profile)) / 2)
        polygon.use_smooth = False


def clean_mesh(obj):
    # Only modify the standalone derivative. The editable master remains intact.
    data = obj.data.copy()
    data.transform(Matrix.Diagonal((*obj.scale, 1)))
    obj.scale = (1, 1, 1)
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=0.00001)
    bmesh.ops.dissolve_degenerate(bm, edges=list(bm.edges), dist=0.00001)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(data)
    bm.free()
    data.update()
    obj.data = data


def place_tower_lamps(static, carriage):
    lamp = bpy.data.objects['Crown_small_amber_lens']
    lamp.location = native((0, 31.68, 0))
    diffuser = next(node for node in lamp.data.materials[0].node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    # Game lighting applies a continuous night gain. Preserve an amber lens
    # near the rider without pushing the whole bulb into the bloom threshold.
    diffuser.inputs['Emission Strength'].default_value = .54
    # Keep visual landmarks along the shaft and close to the entrance. The
    # same baked diffuser is shared across the fixed and moving light groups.
    def lens(name, parent, location, scale):
        obj = lamp.copy()
        obj.name = name
        lamp.users_collection[0].objects.link(obj)
        obj.parent = parent
        obj.location = native(location)
        obj.scale = (scale[0], scale[2], scale[1])
    for side in [-1, 1]:
        for height in [3, 7, 11, 15, 19, 23, 27]:
            lens('Guide_column_amber_lens', static, (side * 1.60, height, 1.71), (.18, .24, .13))
        lens('Nameboard_amber_lens', static, (side * 3.18, 2.86, 8.49), (.13, .15, .10))
    for i in range(8):
        angle = (i + .5) * math.tau / 8
        lens('Carriage_amber_marker', carriage,
             (3.88 * math.cos(angle), -.01, 3.88 * math.sin(angle)), (.085, .065, .085))


def runtime_group(source, collection):
    proxy = bpy.data.objects.new(source.name.replace('expanded-', 'Park_'), None)
    collection.objects.link(proxy)
    proxy.matrix_world = source.matrix_world.copy()
    baked = {}
    inverse = source.matrix_world.inverted()
    for obj in source.children_recursive:
        if obj.type != 'MESH':
            continue
        mesh = obj.data.copy()
        mesh.transform(inverse @ obj.matrix_world)
        item = bpy.data.objects.new('RuntimeRidePart', mesh)
        collection.objects.link(item)
        baked.setdefault(tuple(mat.name for mat in mesh.materials), []).append(item)
    for materials, objects in baked.items():
        choose_objects(objects)
        if len(objects) > 1:
            bpy.ops.object.join()
        item = bpy.context.object
        item.name = f'{proxy.name}_{materials[0]}'
        item.parent = proxy
        item.data.calc_loop_triangles()
    return proxy


def set_height_motion(carriage, motion):
    for i, height in enumerate(motion['heights']):
        carriage.location.z = CENTER[1] + height
        carriage.keyframe_insert(data_path='location', index=2, frame=i + 1, group='Cage lift axis')
    action = carriage.animation_data.action
    action.name = 'Moon_Drop_Three_Heights'
    for layer in action.layers:
        for strip in layer.strips:
            for channels in strip.channelbags:
                for curve in channels.fcurves:
                    for key in curve.keyframe_points:
                        key.interpolation = 'LINEAR'


def get_motion():
    script = """
import {dropMotion,DROP_RUN} from './src/ride-motion.js';
const fps=Number(process.argv[1]);
const heights=Array.from({length:DROP_RUN.duration*fps+1},(_,i)=>{
  const t=i/(DROP_RUN.duration*fps);
  return dropMotion(t*t*(3-2*t)).height;
});
console.log(JSON.stringify({...DROP_RUN,heights}));
"""
    subprocess_result = subprocess.check_output(
        ['node', '--input-type=module', '-e', script, str(SAMPLE_RATE)], cwd=ROOT, text=True)
    return json.loads(subprocess_result)


def physical_data(static, carriage, motion):
    height_at_station = motion['heights'][0]
    station = world_point(0, 0, 12)
    exit_point = world_point(-1.25, 0, 11.1)
    static_colliders = []
    for obj in static.children_recursive:
        if obj.type != 'MESH' or not obj.name.startswith((
                'Curved_entrance_guardrail', 'Queue_gate_stone_post', 'Nameboard_turned_post')):
            continue
        bounds = mesh_bounds(obj)
        if obj.name.startswith('Curved_entrance_guardrail'):
            bounds.update(minY=CENTER[1] + .24, maxY=CENTER[1] + 1.05)
        static_colliders.append({'id': 'ride:drop:' + obj.name, **bounds})
    static_colliders.append({'id': 'ride:drop:tower-shaft', 'minX': CENTER[0] - 1.79,
                             'maxX': CENTER[0] + 1.79, 'minY': CENTER[1] + .23,
                             'maxY': CENTER[1] + 30.48, 'minZ': CENTER[2] - 1.79,
                             'maxZ': CENTER[2] + 1.79})
    def floor(id, perimeter):
        return {'id': id, 'kind': 'walkable-polygon',
                'gameVertices': [[p['x'], p['y'], p['z']] for p in perimeter]}
    slab = floor('drop-stone-foundation', [world_point(math.cos(i * math.tau / 36) * 8.58,
                  .24, math.sin(i * math.tau / 36) * 8.58) for i in range(36)])
    first_step = floor('drop-shallow-entry-step', [world_point(x, .11, z)
                for x, z in [(-1.77, 9.25), (1.77, 9.25), (1.77, 9.72), (-1.77, 9.72)]])
    second_step = floor('drop-second-entry-step', [world_point(x, .20, z)
                for x, z in [(-1.77, 8.80), (1.77, 8.80), (1.77, 9.27), (-1.77, 9.27)]])
    basis = Quaternion((1, 0, 0), -math.pi / 2)
    seats, markers, paths, exit_paths = [], [], {}, {}
    for index in range(8):
        seat = bpy.data.objects[f'authored-seat-drop-{index}']
        hip = game(seat.matrix_world.translation)
        q = basis @ seat.matrix_world.to_quaternion() @ basis.inverted()
        face = q @ Vector((0, 0, -1))
        rotation = [round(v, 7) for v in (q.x, q.y, q.z, q.w)]
        heading = point(face)
        x, y, z = hip
        station_pose = {'time': 0, 'position': point(hip), 'rotation': rotation,
                        'forward': heading, 'up': {'x': 0, 'y': 1, 'z': 0},
                        'eye': point((x, y + .66, z)), 'foot': point((x, y - .94, z))}
        # Approach the outward-facing seats along the station ring. The direct
        # line to a rear seat would cross both riders and the central shaft.
        a = math.atan2(x - CENTER[0], z - CENTER[2])
        ring = [world_point(math.sin(a * i / 6) * 4.72, .24, math.cos(a * i / 6) * 4.72)
                for i in range(7)]
        front = point((x + face.x * .72, CENTER[1] + .24, z + face.z * .72))
        path = [station, world_point(0, .11, 9.45), world_point(0, .20, 9.06),
                world_point(0, .24, 8.46), *ring, front]
        paths[index] = path
        exit_paths[index] = [*path[1:][::-1], exit_point]
        seats.append({'id': f'seat-drop-{index:02}', 'index': index, 'samples': [station_pose]})
        markers.append({'id': f'seat-drop-{index:02}', 'role': 'seat', 'position': station_pose['position']})
    markers.extend([{'id': 'drop-entrance', 'role': 'entrance', 'position': station},
                    {'id': 'drop-exit', 'role': 'exit', 'position': exit_point}])
    boarding = {'entrance': station, 'exit': exit_point, 'path': paths[2], 'paths': paths,
                'exitPath': exit_paths[2], 'exitPaths': exit_paths, 'boardableSeatIndices': list(range(8)),
                'pathEndsBeforeSeatedBlend': True}
    duration = motion['duration']
    description = '升高约24米后悬停俯冲，半高短坠，再次快速升顶并制动回站。'
    return {'name': '月坠跳楼机', 'position': point(CENTER), 'description': description,
            'duration': duration, 'period': duration, 'cycles': motion['cycles'], 'sampleStep': 1 / SAMPLE_RATE,
            'fps': SAMPLE_RATE, 'seats': seats, 'markers': markers, 'boarding': boarding,
            'seatVerticalTrack': {'sampleStep': 1 / SAMPLE_RATE,
                'offsets': [round(height - height_at_station, 6) for height in motion['heights']]},
            'staticColliders': static_colliders, 'walkSurfaces': [slab, first_step, second_step],
            'animation': {'start': 0, 'end': duration, 'glTFStart': 0, 'clips': [
                {'name': 'Moon_Drop_Three_Heights', 'start': 0, 'end': duration, 'channels': 1}]}}


def main():
    if Path(bpy.data.filepath).resolve() != SOURCE:
        raise RuntimeError(f'Open original source first: {SOURCE}')
    EDITABLE.mkdir(exist_ok=True, parents=True)
    REVIEW.mkdir(exist_ok=True, parents=True)
    static = bpy.data.objects['expanded-drop-static']
    carriage = bpy.data.objects['expanded-drop-carriage']
    kept = set([static, carriage, *static.children_recursive, *carriage.children_recursive])
    for obj in list(bpy.data.objects):
        if obj not in kept:
            bpy.data.objects.remove(obj, do_unlink=True)
    static.location = native(CENTER)
    motion = get_motion()
    carriage.location = native((CENTER[0], CENTER[1] + motion['heights'][0], CENTER[2]))
    deck = next(obj for obj in carriage.children if obj.name.startswith('Chamfered_mechanical_deck'))
    cut_annular_platform(deck)
    # The continuous deck is now an annulus. The small redundant inward spokes
    # would sweep through the guide columns, and are covered by the deck lip.
    for obj in list(carriage.children):
        if obj.name.startswith('Carriage_radial_load_beam'):
            bpy.data.objects.remove(obj, do_unlink=True)
    for obj in static.children:
        if obj.name.startswith('Tower_bolted_base'):
            obj.location.z -= .018
    place_tower_lamps(static, carriage)
    for obj in [*static.children_recursive, *carriage.children_recursive]:
        if obj.type == 'MESH':
            clean_mesh(obj)
    scene = bpy.context.scene
    scene.render.fps = SAMPLE_RATE
    scene.frame_start = 1
    scene.frame_end = SAMPLE_RATE * motion['duration'] + 1
    scene.frame_set(1)
    bpy.context.view_layer.update()
    data = physical_data(static, carriage, motion)
    set_height_motion(carriage, motion)
    scene.frame_set(1)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(EDITABLE / 'editable.blend'))

    runtime = bpy.data.collections.new('Runtime drop tower')
    scene.collection.children.link(runtime)
    static_mesh = runtime_group(static, runtime)
    cage_mesh = runtime_group(carriage, runtime)
    set_height_motion(cage_mesh, motion)
    scene.frame_set(1)
    choose_objects([static_mesh, cage_mesh, *static_mesh.children, *cage_mesh.children])
    glb = OUTPUT / 'drop.glb'
    bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', use_selection=True,
        export_lights=False, export_cameras=False, export_animations=True, export_frame_range=True,
        export_animation_mode='ACTIONS', export_force_sampling=True, export_anim_slide_to_zero=True)
    raw = glb.read_bytes()
    header = json.loads(raw[20:20 + struct.unpack_from('<I', raw, 12)[0]])
    assert len(header.get('animations', [])) == 1, header.get('animations')
    assert all('NORMAL' in p['attributes'] and 'TEXCOORD_0' in p['attributes']
               for mesh in header['meshes'] for p in mesh['primitives'])
    assert len(header['images']) >= 3
    data['animation']['clips'][0]['name'] = header['animations'][0]['name']
    sha = hashlib.sha256(raw).hexdigest()
    data.update(path=glb.relative_to(ROOT).as_posix(), sha256=sha)
    catalog = {'id': 'ride-drop', 'kind': 'ride', 'url': '/' + data['path'], 'bytes': len(raw), 'sha256': sha}
    (OUTPUT / 'drop.layout.json').write_text(json.dumps({'schemaVersion': 1, 'asset': catalog,
        'rides': {'drop': data}}, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    glb.with_suffix('.glb.gz').write_bytes(gzip.compress(raw, compresslevel=6, mtime=0))
    stats = {'triangles': sum(len(o.data.loop_triangles) for group in [static_mesh, cage_mesh] for o in group.children),
             'meshes': len(header['meshes']), 'materials': len(header['materials']), 'images': len(header['images']),
             'assetBytes': len(raw), 'SHA256': sha, 'duration': motion['duration'],
             'travelHeights': [round(CENTER[1] + min(motion['heights']), 2),
                               round(CENTER[1] + max(motion['heights']), 2)]}
    print('DROP_TOWER_READY', json.dumps(stats), flush=True)


if __name__ == '__main__':
    main()
