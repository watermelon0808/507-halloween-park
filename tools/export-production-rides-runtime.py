"""Derive material-batched rig parts; never save or modify the editable source."""
import bpy
import hashlib
import json
import struct
import shutil
from pathlib import Path
from mathutils import Matrix, Vector

BASE = Path(__file__).resolve().parents[1]
SOURCE = BASE / 'assets/production/rides-v1/rides-v1.blend'
OUT = BASE / 'assets/production/rides-v1/runtime'
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
bpy.context.view_layer.update()
source_hash = hashlib.sha256(SOURCE.read_bytes()).hexdigest()
source_collection = bpy.data.collections['ASSET_RIDES']
runtime = bpy.data.collections.new('RUNTIME_RIDES')
bpy.context.scene.collection.children.link(runtime)
MASTER = BASE / 'assets/production/entrance-lake-v1/entrance-lake-v1.blend'
master_hash = hashlib.sha256(MASTER.read_bytes()).hexdigest()
# These small authored lights belong to moving rides, not to the static scenery
# export. Read their existing mesh/material instead of inventing another style.
with bpy.data.libraries.load(str(MASTER), link=False) as (source, loaded):
    loaded.objects = [name for name in source.objects if name.startswith(('Wheel_rim_practical', 'Carousel_eave_practical'))]
practicals = [obj for obj in loaded.objects if obj is not None]
for obj in practicals:
    bpy.context.scene.collection.objects.link(obj)
bpy.context.view_layer.update()
depsgraph = bpy.context.evaluated_depsgraph_get()


def meshes(parent):
    return [o for o in parent.children_recursive if o.type == 'MESH']


def node(name):
    return source_collection.objects[name]


ferris, wheel, cabin = node('ride-ferris'), node('ferris-wheel-pivot'), node('ferris-cabin-0')
carousel, rotor, horse = node('ride-carousel'), node('carousel-rotor'), node('carousel-horse-0')
pirate, swing, hull = node('ride-pirate'), node('pirate-swing'), node('pirate-hull')
coaster, cart = node('ride-coaster'), node('coaster-cart-0')
cabins = [node('ferris-cabin-' + str(i)) for i in range(8)]
horses = [node('carousel-horse-' + str(i)) for i in range(8)]
carts = [node('coaster-cart-' + str(i)) for i in range(4)]
yokes = [o for o in meshes(ferris) if o.name.startswith('Ferris_hanging_yoke')]
# Each yoke follows its upright cabin instead of remaining at the style-pose angle.
cabin_yoke = min(yokes, key=lambda o: (o.matrix_world.translation - cabin.matrix_world.translation).length)


def exclude(objects, roots, extra=()):
    excluded = set(extra)
    for root in roots:
        excluded.update(meshes(root))
    return [o for o in objects if o not in excluded]


# All local coordinates are Blender Z-up; glTF export converts both vertices and
# groups to park Y-up. Explicit frames avoid carrying the style-pose cart rotation.
identity = Matrix.Identity(4)
cabin_frame = Matrix.Translation(cabin.matrix_world.translation)
parts = [
    ('production-ferris-static', exclude(meshes(ferris), [wheel, *cabins], yokes), identity),
    ('production-ferris-wheel', meshes(wheel) + [o for o in practicals if o.name.startswith('Wheel_rim_practical')], wheel.matrix_world),
    ('production-ferris-cabin-template', meshes(cabin) + [cabin_yoke], cabin_frame),
    ('production-carousel-static', exclude(meshes(carousel), [rotor]), identity),
    ('production-carousel-rotor', exclude(meshes(rotor), horses) + [o for o in practicals if o.name.startswith('Carousel_eave_practical')], rotor.matrix_world),
    ('production-carousel-horse-template', meshes(horse), horse.matrix_world),
    ('production-pirate-static', exclude(meshes(pirate), [swing]), identity),
    ('production-pirate-swing', exclude(meshes(swing), [hull]), swing.matrix_world),
    ('production-pirate-hull', meshes(hull), hull.matrix_world),
    ('production-coaster-static', exclude(meshes(coaster), carts), identity),
    ('production-coaster-cart-template', meshes(cart), cart.matrix_world),
]
report_parts = []
for name, objects, frame in parts:
    parent = bpy.data.objects.new(name, None)
    runtime.objects.link(parent)
    buckets = {}
    for original in objects:
        evaluated = original.evaluated_get(depsgraph)
        mesh = bpy.data.meshes.new_from_object(evaluated, preserve_all_data_layers=True, depsgraph=depsgraph)
        mesh.transform(frame.inverted() @ original.matrix_world)
        mesh.update()
        assert mesh.uv_layers.active, original.name
        # Source objects have one atlas material. Keep any genuine multi-slot
        # object together so joining preserves polygon material assignments.
        key = tuple(m.name for m in mesh.materials)
        copied = bpy.data.objects.new(name + '-part', mesh)
        runtime.objects.link(copied)
        buckets.setdefault(key, []).append(copied)
    for key, objects_in_bucket in buckets.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in objects_in_bucket:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objects_in_bucket[0]
        if len(objects_in_bucket) > 1:
            bpy.ops.object.join()
        merged = bpy.context.view_layer.objects.active
        merged.name = name + '-' + key[0].removeprefix('Ride_')
        merged.parent = parent
        merged.data.calc_loop_triangles()
    merged_parts = meshes(parent)
    report_parts.append({'name': name, 'source_objects': len(objects), 'draws': sum(len(o.data.materials) for o in merged_parts),
                         'triangles': sum(len(o.data.loop_triangles) for o in merged_parts)})

bpy.ops.object.select_all(action='DESELECT')
for obj in runtime.all_objects:
    obj.select_set(True)
    if obj.type == 'MESH':
        for material in obj.data.materials:
            material.use_backface_culling = True
target = OUT / 'production-rides-runtime.glb'
bpy.ops.export_scene.gltf(filepath=str(target), export_format='GLB', use_selection=True, export_apply=True,
                         export_materials='EXPORT', export_texcoords=True, export_normals=True,
                         export_lights=False, export_cameras=False, export_animations=False)
raw = target.read_bytes()
shutil.copyfile(target, BASE / 'assets/park/production-rides.glb')
gltf = json.loads(raw[20:20 + struct.unpack_from('<I', raw, 12)[0]])
assert len(gltf['images']) == 3
assert all('TEXCOORD_0' in p['attributes'] and 'NORMAL' in p['attributes'] for m in gltf['meshes'] for p in m['primitives'])
assert hashlib.sha256(SOURCE.read_bytes()).hexdigest() == source_hash
assert hashlib.sha256(MASTER.read_bytes()).hexdigest() == master_hash
report = {'source': str(SOURCE.relative_to(BASE)).replace('\\', '/'), 'source_sha256': source_hash,
          'practical_source': str(MASTER.relative_to(BASE)).replace('\\', '/'), 'practical_source_sha256': master_hash,
          'runtime': target.name, 'public_runtime': 'assets/park/production-rides.glb', 'runtime_sha256': hashlib.sha256(raw).hexdigest(), 'bytes': len(raw),
          'materials': len(gltf['materials']), 'images': len(gltf['images']), 'parts': report_parts,
          'source_unchanged': True, 'motion': 'Existing world.js rig and seat math; no imported animation or seat replacement',
          'instantiated_triangles': sum(p['triangles'] * (8 if 'cabin-template' in p['name'] or 'horse-template' in p['name'] else 4 if 'cart-template' in p['name'] else 1) for p in report_parts),
          'instantiated_draws': sum(p['draws'] * (8 if 'cabin-template' in p['name'] or 'horse-template' in p['name'] else 4 if 'cart-template' in p['name'] else 1) for p in report_parts)}
(OUT / 'report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print(json.dumps(report, indent=2), flush=True)
