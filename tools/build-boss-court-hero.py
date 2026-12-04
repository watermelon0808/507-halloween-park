"""Build the 8 m court hero from the approved 6 m Hero_rigged derivative.

Only the glTF root transform changes, preserving the skin, morph targets, and
original texture bytes. Import the runtime derivative in Blender to validate
its evaluated dimensions and save the editable counterpart.

Note: importing a glTF into Blender creates an `Icosphere` bone-display helper
in the `glTF_not_exported` collection.  That object is importer furniture, not
model geometry, and is excluded from every measurement here.

Run:  blender.exe -b --factory-startup --python tools/build-boss-court-hero.py
"""
import hashlib
import json
import struct
import tempfile
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'assets/world-v1/main-park-construction/dressing/boss-6m.glb'
OUTPUT = ROOT / 'assets/world-v1/main-park-boss/hero-court-8m.glb'
QA = ROOT / 'assets/world-v1/main-park-boss/hero-court-8m-qa.json'
EDIT = ROOT / 'assets/production/main-park-boss-court/hero-court-8m.blend'
EXPECTED_SHA = 'e40c64626f0380b649be4186e40cf3e5847b263258d4743e13a866def0c483b6'
EXPECTED_TRIANGLES = 38797
HEIGHT_TOLERANCE = 1e-3
SOURCE_HEIGHT = 6.0
TARGET_HEIGHT = 8.0


def sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as handle:
        for block in iter(lambda: handle.read(1 << 20), b''):
            digest.update(block)
    return digest.hexdigest()


def scale_glb(source, factor):
    magic, version, total, chunk_len, kind = struct.unpack_from('<4sIII4s', source)
    if (magic, version, total, kind) != (b'glTF', 2, len(source), b'JSON'):
        raise ValueError('Expected a complete glTF 2.0 binary')
    json_end = 20 + chunk_len
    document = json.loads(source[20:json_end])
    scene = document['scenes'][document['scene']]
    # Scale mesh and rig together about local zero, including the small source
    # translation of the rig. Keep the source node indices and BIN untouched.
    children = scene['nodes']
    scene['nodes'] = [len(document['nodes'])]
    document['nodes'].append({
        'name': 'Court Hero Scale',
        'children': children,
        'scale': [factor] * 3,
    })
    data = json.dumps(document, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
    data += b' ' * (-len(data) % 4)
    binary = source[json_end:]
    return struct.pack('<4sIII4s', magic, version, 20 + len(data) + len(binary), len(data), kind) + data + binary


def measure():
    """World-space bounds of real model geometry, ignoring importer helpers."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    low = Vector((1e9, 1e9, 1e9))
    high = Vector((-1e9, -1e9, -1e9))
    triangles = 0
    parts = []
    foot_radius = 0
    for ob in bpy.context.scene.objects:
        if ob.type != 'MESH':
            continue
        if any(collection.name == 'glTF_not_exported' for collection in ob.users_collection):
            continue
        evaluated = ob.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh()
        tris = sum(len(polygon.vertices) - 2 for polygon in mesh.polygons)
        triangles += tris
        part_low = Vector((1e9, 1e9, 1e9))
        part_high = Vector((-1e9, -1e9, -1e9))
        for vertex in mesh.vertices:
            point = evaluated.matrix_world @ vertex.co
            low = Vector((min(low.x, point.x), min(low.y, point.y), min(low.z, point.z)))
            high = Vector((max(high.x, point.x), max(high.y, point.y), max(high.z, point.z)))
            part_low = Vector((min(part_low.x, point.x), min(part_low.y, point.y), min(part_low.z, point.z)))
            part_high = Vector((max(part_high.x, point.x), max(part_high.y, point.y), max(part_high.z, point.z)))
            if point.z < .12:
                foot_radius = max(foot_radius, point.xy.length)
        parts.append({
            'name': ob.name,
            'materials': [material.name for material in ob.data.materials if material],
            'min': [round(value, 4) for value in part_low],
            'max': [round(value, 4) for value in part_high],
            'triangles': tris,
        })
        evaluated.to_mesh_clear()
    return {
        'min': [round(value, 4) for value in low],
        'max': [round(value, 4) for value in high],
        'size': [round(value, 4) for value in (high - low)],
        'footRadiusAt12cm': round(foot_radius, 4),
        'triangles': triangles,
        'parts': parts,
    }


source_sha = sha256(SOURCE)
if source_sha != EXPECTED_SHA:
    raise SystemExit(f'Approved source model changed: {source_sha}')

derivative = scale_glb(SOURCE.read_bytes(), TARGET_HEIGHT / SOURCE_HEIGHT)
with tempfile.TemporaryDirectory() as temp:
    candidate = Path(temp) / OUTPUT.name
    candidate.write_bytes(derivative)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(candidate))
    bpy.ops.file.pack_all()
    model = measure()

height = model['size'][2]
if abs(height - TARGET_HEIGHT) > HEIGHT_TOLERANCE:
    raise SystemExit(f'Court hero must be {TARGET_HEIGHT:g} m tall, measured {height}')
if abs(model['min'][2]) > HEIGHT_TOLERANCE:
    raise SystemExit(f'Feet must bind at local 0, measured {model["min"][2]}')
if model['triangles'] != EXPECTED_TRIANGLES:
    raise SystemExit(f'Triangle count changed: {model["triangles"]}')
if not 0 < model['footRadiusAt12cm'] < 1.95:
    raise SystemExit(f'Feet exceed the safe plinth area: radius {model["footRadiusAt12cm"]} m')
if not any('emblem' in material for part in model['parts'] for material in part['materials']):
    raise SystemExit('Emblem material missing from the placed model')
front = {part['name']: part for part in model['parts']}
if not front['BossEyes']['min'][1] < front['BossCape']['min'][1]:
    raise SystemExit('Eyes are not in front of the cape: facing changed, re-check statueYaw')

bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(EDIT), compress=True)
OUTPUT.write_bytes(derivative)
placed_sha = sha256(OUTPUT)
record = {
    'tool': 'tools/build-boss-court-hero.py',
    'source': str(SOURCE.relative_to(ROOT)).replace('\\', '/'),
    'sourceSha256': source_sha,
    'placed': str(OUTPUT.relative_to(ROOT)).replace('\\', '/'),
    'editable': EDIT.relative_to(ROOT).as_posix(),
    'heightMeters': TARGET_HEIGHT,
    'sha256': placed_sha,
    'bytes': OUTPUT.stat().st_size,
    'measured': model,
    'facing': '+Z in game axes (eyes toward +Z, cape toward -Z); the avenue and its arrival point are +Z of the court',
    'socket': 'feet at local 0; court statueSocket is (0, 5.658, -197) in the main-park-boss layout',
    'importerNote': 'Blender shows an Icosphere bone-display helper in glTF_not_exported; it is excluded and never exported.',
}
QA.write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('BOSS_HERO_QA ' + json.dumps({
    'sha256': placed_sha,
    'bytes': record['bytes'],
    'size': model['size'],
    'triangles': model['triangles'],
}, ensure_ascii=False))
