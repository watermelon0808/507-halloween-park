"""Export the eight authored highland mechanisms as one browser asset."""
import hashlib
import json
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'assets/world-v1/main-park-construction/highland'
OUTPUT.mkdir(parents=True, exist_ok=True)
IDS = ['pendulum', 'carpet', 'octopus', 'jets', 'tower', 'balloon', 'ghostcar', 'glider']
CENTERS = [(x, 4.064, z) for z in (-144, -196) for x in (-81, -28, 28, 81)]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(ROOT/'assets/park/expanded-rides.glb'))
for obj in list(bpy.context.scene.objects):
    top = obj
    while top.parent:
        top = top.parent
    if not any(top.name.startswith(f'expanded-{ride}-') for ride in IDS):
        bpy.data.objects.remove(obj, do_unlink=True)
target = OUTPUT/'highland.glb'
bpy.ops.export_scene.gltf(filepath=str(target), export_format='GLB', export_animations=False)
objects = [o for o in bpy.context.scene.objects if o.type == 'MESH']
for obj in objects:
    obj.data.calc_loop_triangles()
    assert obj.data.materials and obj.data.uv_layers, obj.name
layout = {'asset': {'id': 'construction-highland', 'kind': 'ride',
    'url':'/assets/world-v1/main-park-construction/highland/highland.glb',
    'bytes':target.stat().st_size, 'sha256':hashlib.sha256(target.read_bytes()).hexdigest()},
    'source':'assets/production/expanded-rides-v1/editable.blend',
    'centers':dict(zip(IDS,CENTERS)), 'meshes':len(objects),
    'triangles':sum(len(o.data.loop_triangles) for o in objects)}
(OUTPUT/'layout.json').write_text(json.dumps(layout, indent=2), encoding='utf-8')
print(json.dumps(layout))
