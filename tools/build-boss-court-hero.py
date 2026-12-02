"""Place the approved 6 m hero where the normal main game can load it.

The boss court in the normal game loaded `hero-court.glb` (the retired 13 m
memorial statue) at the legacy `monumentPosition`, 17 m off the stage.  The
approved replacement — the producer's Hero_rigged derivative, 38,797 triangles,
1,024 textures — already exists as
`assets/world-v1/main-park-construction/dressing/boss-6m.glb`, but the main game
never referenced it.

This tool copies those approved bytes unchanged into the boss court's own asset
folder (so the same URL the packaging step already walks carries the model) and
writes a QA record measured from the file it just placed.  Nothing is
re-exported: the shipped model stays byte-identical to the approved derivative.

Note: importing a glTF into Blender creates an `Icosphere` bone-display helper
in the `glTF_not_exported` collection.  That object is importer furniture, not
model geometry, and is excluded from every measurement here.

Run:  blender.exe -b --factory-startup --python tools/build-boss-court-hero.py
"""
import hashlib
import json
import shutil
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'assets/world-v1/main-park-construction/dressing/boss-6m.glb'
OUTPUT = ROOT / 'assets/world-v1/main-park-boss/hero-court-6m.glb'
QA = ROOT / 'assets/world-v1/main-park-boss/hero-court-6m-qa.json'
EXPECTED_SHA = 'e40c64626f0380b649be4186e40cf3e5847b263258d4743e13a866def0c483b6'
EXPECTED_TRIANGLES = 38797
HEIGHT_TOLERANCE = 1e-3


def sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as handle:
        for block in iter(lambda: handle.read(1 << 20), b''):
            digest.update(block)
    return digest.hexdigest()


def measure():
    """World-space bounds of real model geometry, ignoring importer helpers."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    low = Vector((1e9, 1e9, 1e9))
    high = Vector((-1e9, -1e9, -1e9))
    triangles = 0
    parts = []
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
            point = ob.matrix_world @ vertex.co
            low = Vector((min(low.x, point.x), min(low.y, point.y), min(low.z, point.z)))
            high = Vector((max(high.x, point.x), max(high.y, point.y), max(high.z, point.z)))
            part_low = Vector((min(part_low.x, point.x), min(part_low.y, point.y), min(part_low.z, point.z)))
            part_high = Vector((max(part_high.x, point.x), max(part_high.y, point.y), max(part_high.z, point.z)))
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
        'triangles': triangles,
        'parts': parts,
    }


source_sha = sha256(SOURCE)
if source_sha != EXPECTED_SHA:
    raise SystemExit(f'Approved source model changed: {source_sha}')

OUTPUT.parent.mkdir(parents=True, exist_ok=True)
if not OUTPUT.exists() or sha256(OUTPUT) != EXPECTED_SHA:
    shutil.copyfile(SOURCE, OUTPUT)
placed_sha = sha256(OUTPUT)
if placed_sha != EXPECTED_SHA:
    raise SystemExit(f'Placed file is not the approved model: {placed_sha}')

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(OUTPUT))
model = measure()

height = model['size'][2]
if abs(height - 6.0) > HEIGHT_TOLERANCE:
    raise SystemExit(f'Approved hero must stay 6 m tall, measured {height}')
if abs(model['min'][2]) > HEIGHT_TOLERANCE:
    raise SystemExit(f'Feet must bind at local 0, measured {model["min"][2]}')
if model['triangles'] != EXPECTED_TRIANGLES:
    raise SystemExit(f'Triangle count changed: {model["triangles"]}')
if not any('emblem' in material for part in model['parts'] for material in part['materials']):
    raise SystemExit('Emblem material missing from the placed model')
front = {part['name']: part for part in model['parts']}
if not front['BossEyes']['min'][1] < front['BossCape']['min'][1]:
    raise SystemExit('Eyes are not in front of the cape: facing changed, re-check statueYaw')

record = {
    'tool': 'tools/build-boss-court-hero.py',
    'source': str(SOURCE.relative_to(ROOT)).replace('\\', '/'),
    'placed': str(OUTPUT.relative_to(ROOT)).replace('\\', '/'),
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
