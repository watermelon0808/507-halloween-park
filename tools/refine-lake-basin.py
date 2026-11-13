"""Deepen only the authored lake basin in a separate editable Blender asset.

Run with the installed Blender, not the master scene generator. The original
master and production-scenery.glb are read-only inputs, checked by SHA256.
"""
import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

BASE = Path(__file__).resolve().parents[1]
SOURCE = BASE / 'assets/production/entrance-lake-v1/entrance-lake-v1.blend'
BASELINE = BASE / 'assets/park/production-scenery.glb'
OUT = BASE / 'assets/production/lake-basin-v2'
RUNTIME = BASE / 'assets/park/lake-basin-v2.glb'
RINGS = (.30, .60, .84, .87, .90, .93, .96, .98, 1.0)
FLOOR = -9.0

parser = argparse.ArgumentParser()
parser.add_argument('--render', action='store_true')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

baseline_hashes = {str(path.relative_to(BASE)): sha(path) for path in (SOURCE, BASELINE)}
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.name = 'Lake_Basin_V2_Review'
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1

with bpy.data.libraries.load(str(SOURCE), link=False) as (available, loaded):
    names = [name for name in available.objects if name == 'Shaped_lake_basin']
    if len(names) != 1:
        raise RuntimeError('The original master must contain one Shaped_lake_basin')
    loaded.objects = names
source_object = loaded.objects[0]
original = source_object.data
original.calc_loop_triangles()
positions = [source_object.matrix_world @ vertex.co for vertex in original.vertices]
center_index = min(range(len(positions)), key=lambda i: positions[i].z)
center = positions[center_index]
if abs(center.x) > 1e-4 or abs(center.y + 7) > 1e-4 or abs(center.z - FLOOR) > 1e-4:
    raise RuntimeError('Unexpected lake centre or source floor')
if len(original.vertices) != 129 or len(original.polygons) != 128:
    raise RuntimeError('Expected the original 128-sector basin fan; review newer source before editing')

vertices = [tuple(center)]
vertex_keys = {(center_index, 0): 0}
faces, face_uvs, material_indices = [], [], []
shore = []
original_uv = original.uv_layers.active
if original_uv is None:
    raise RuntimeError('Source basin has no UV layer')

def ring_vertex(index, radius):
    key = (index, radius)
    if key not in vertex_keys:
        endpoint = positions[index]
        point = center.lerp(endpoint, radius)
        # Horizontal coordinates and the complete original shoreline stay fixed.
        t = max(0.0, min(1.0, (radius - .84) / .16))
        blend = t * t * (3 - 2 * t)
        point.z = FLOOR + (endpoint.z - FLOOR) * blend
        vertex_keys[key] = len(vertices)
        vertices.append(tuple(point))
    return vertex_keys[key]

for polygon in original.polygons:
    indices = list(polygon.vertices)
    if len(indices) != 3 or center_index not in indices:
        raise RuntimeError('Source basin is no longer a centre fan')
    pivot = indices.index(center_index)
    a, b = indices[(pivot + 1) % 3], indices[(pivot + 2) % 3]
    uv = {original.loops[li].vertex_index: original_uv.data[li].uv.copy() for li in polygon.loop_indices}
    uv_center, uv_a, uv_b = uv[center_index], uv[a], uv[b]
    previous = 0.0
    for radius in RINGS:
        outer_a, outer_b = ring_vertex(a, radius), ring_vertex(b, radius)
        if previous == 0:
            face = (0, outer_a, outer_b)
            values = (uv_center, uv_center.lerp(uv_a, radius), uv_center.lerp(uv_b, radius))
        else:
            face = (ring_vertex(a, previous), outer_a, outer_b, ring_vertex(b, previous))
            values = (uv_center.lerp(uv_a, previous), uv_center.lerp(uv_a, radius), uv_center.lerp(uv_b, radius), uv_center.lerp(uv_b, previous))
        faces.append(face)
        face_uvs.append(values)
        material_indices.append(polygon.material_index)
        previous = radius

mesh = bpy.data.meshes.new('Lake_basin_v2_depth_only')
mesh.from_pydata(vertices, [], faces)
mesh.update()
for material in original.materials:
    mesh.materials.append(material)
layer = mesh.uv_layers.new(name=original_uv.name)
for polygon, values, material_index in zip(mesh.polygons, face_uvs, material_indices):
    polygon.use_smooth = True
    polygon.material_index = material_index
    for loop_index, value in zip(polygon.loop_indices, values):
        layer.data[loop_index].uv = value

collection = bpy.data.collections.new('ASSET_LAKE_BASIN_V2')
scene.collection.children.link(collection)
basin = bpy.data.objects.new('Lake_basin_v2', mesh)
collection.objects.link(basin)
basin['authoring'] = 'Blender'
basin['runtimeRole'] = 'lake-basin'
basin['source_name'] = 'Shaped_lake_basin'
basin['sourceBlend'] = str(SOURCE.relative_to(BASE)).replace('\\', '/')
basin['depthOnlyRevision'] = True
basin['innerFloorRadius'] = .84
basin['floorY'] = FLOOR
basin['coordinateSystem'] = 'Blender Z-up; glTF export is park Y-up'

# The imported original is not linked or exported. Preserve the exact edge list
# for independent export checks, including per-loop UV seams.
for index, point in enumerate(positions):
    if index == center_index:
        continue
    expected = vertices[vertex_keys[(index, 1.0)]]
    assert max(abs(point[axis] - expected[axis]) for axis in range(3)) < 1e-7
    shore.append({'position': [point.x, point.z, -point.y], 'vertex': vertex_keys[(index, 1.0)]})
assert all(abs(v[2] - FLOOR) < 1e-7 for key, i in vertex_keys.items() if key[1] <= .84 for v in [vertices[i]])
assert [m.name for m in mesh.materials] == [m.name for m in original.materials]
mesh.calc_loop_triangles()

manifest = {
    'schemaVersion': 1,
    'assetId': 'environment:lake-bed-v2',
    'status': 'export-verified',
    'styleReview': 'pending',
    'userApproved': False,
    'authoring': 'Blender',
    'sourceBlend': 'assets/production/lake-basin-v2/editable.blend',
    'derivedFrom': str(SOURCE.relative_to(BASE)).replace('\\', '/'),
    'baselineHashes': baseline_hashes,
    'replacementSourceName': 'Shaped_lake_basin',
    'lake': {'x': 0, 'z': 7, 'radiusX': 13, 'radiusZ': 16, 'bottom': FLOOR},
    'geometryRim': {'radiusX': 13.05, 'radiusZ': 16.05, 'height': -.65},
    'flatFloorThroughNormalizedRadius': .84,
    'transition': 'Original shoreline polygon and UVs retained; inner r<=.84 is -9m, outer 16% joins the untouched shore using sampled smoothstep height.',
    'unchanged': ['original master bytes', 'production-scenery.glb bytes', 'shore XZ and Y', 'UV interpolation', 'materials', 'water surface', 'water volume', 'gameplay bottom', 'colliders', 'docks'],
    'vertices': len(mesh.vertices),
    'triangles': len(mesh.loop_triangles),
    'materials': [m.name for m in mesh.materials],
    'shore': shore,
    'sourceFan': {'vertices': len(original.vertices), 'triangles': len(original.loop_triangles)},
}
scene['lakeBasinManifest'] = manifest

# Retain cameras and lights in the editable source, but never in the game GLB.
world = bpy.data.worlds.new('Basin_review_world')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (.12, .19, .22, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = .75
scene.world = world
sun_data = bpy.data.lights.new('Review_soft_key', 'AREA')
sun_data.energy = 2400
sun_data.shape = 'DISK'
sun_data.size = 17
sun = bpy.data.objects.new('Review_soft_key', sun_data)
scene.collection.objects.link(sun)
sun.location = (2, 6, 10)
sun.rotation_euler = (Vector((0, -7, -5)) - sun.location).to_track_quat('-Z', 'Y').to_euler()
camera_data = bpy.data.cameras.new('CAM_basin_close')
camera = bpy.data.objects.new('CAM_basin_close', camera_data)
scene.collection.objects.link(camera)
camera.location = (17, -28, 15)
camera.rotation_euler = (Vector((0, -7, -4.5)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
camera_data.lens = 43
scene.camera = camera
scene.render.engine = 'CYCLES'
scene.cycles.samples = 24
scene.render.resolution_x = 1280
scene.render.resolution_y = 900
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = 'AgX'
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = str(OUT / 'basin-close.png')

for image in bpy.data.images:
    if image.source == 'FILE' and not image.packed_file:
        image.pack()
bpy.ops.object.select_all(action='DESELECT')
basin.select_set(True)
bpy.context.view_layer.objects.active = basin
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'editable.blend'), compress=False)
bpy.ops.export_scene.gltf(filepath=str(RUNTIME), export_format='GLB', use_selection=True, export_apply=True, export_texcoords=True, export_normals=True, export_materials='EXPORT', export_extras=True, export_cameras=False, export_lights=False, export_yup=True)
manifest.update({'runtime': str(RUNTIME.relative_to(BASE)).replace('\\', '/'), 'runtimeBytes': RUNTIME.stat().st_size, 'runtimeSha256': sha(RUNTIME), 'sourceSha256': sha(OUT / 'editable.blend')})
for relative, before in baseline_hashes.items():
    assert sha(BASE / relative) == before, f'Read-only baseline changed: {relative}'
manifest['baselinesUnchanged'] = True
(OUT / 'production-report.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
if args.render:
    bpy.ops.render.render(write_still=True)
print('LAKE_BASIN_V2', json.dumps({key: value for key, value in manifest.items() if key != 'shore'}), flush=True)
