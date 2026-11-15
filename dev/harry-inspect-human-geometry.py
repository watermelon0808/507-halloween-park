"""Inspect a small approved subset without evaluating modifiers or rendering."""
from pathlib import Path
import hashlib
import json
import bpy

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'assets/production/player-harry-nimbus-k/third-party/blender-human-base-v1.4.1/extracted/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend'
OUTPUT = ROOT / 'output/harry-official-human-geometry-profile-01.json'
if not bpy.app.background or bpy.context.preferences.filepaths.use_scripts_auto_execute:
    raise RuntimeError('Use an isolated process with automatic scripts disabled')
if OUTPUT.exists():
    raise FileExistsError(OUTPUT)
before = hashlib.sha256(SOURCE.read_bytes()).hexdigest()
names = ['GEO-body_male_realistic', 'GEO-body_male_realistic.eye.L',
         'GEO-body_male_realistic.eye.R', 'GEO-head_animation_realistic',
         'GEO-head_animation_realistic.sclera.L', 'GEO-head_animation_realistic.sclera.R',
         'GEO-head_animation_realistic.iris.L', 'GEO-head_animation_realistic.iris.R']
with bpy.data.libraries.load(str(SOURCE), link=False) as (available, requested):
    if not set(names).issubset(available.objects):
        raise RuntimeError('Expected exact official object names')
    requested.objects = list(names)
rows = []
for obj in requested.objects:
    mesh = obj.data if obj.type == 'MESH' else None
    rows.append({'name': obj.name, 'type': obj.type, 'parent': obj.parent.name if obj.parent else None,
                 'matrixWorld': [list(row) for row in obj.matrix_world],
                 'location': list(obj.location), 'scale': list(obj.scale),
                 'vertices': len(mesh.vertices) if mesh else None,
                 'polygons': len(mesh.polygons) if mesh else None,
                 'localBounds': [[min(v.co[i] for v in mesh.vertices) for i in range(3)],
                                 [max(v.co[i] for v in mesh.vertices) for i in range(3)]] if mesh else None,
                 'uvLayers': [uv.name for uv in mesh.uv_layers] if mesh else None,
                 'attributes': [{'name': attr.name, 'type': attr.data_type, 'domain': attr.domain}
                                for attr in mesh.attributes] if mesh else None,
                 'vertexGroups': [group.name for group in obj.vertex_groups],
                 'modifiers': [{'name': mod.name, 'type': mod.type,
                                'levels': getattr(mod, 'levels', None),
                                'renderLevels': getattr(mod, 'render_levels', None)} for mod in obj.modifiers],
                 'shapeKeys': [key.name for key in mesh.shape_keys.key_blocks] if mesh and mesh.shape_keys else [],
                 'drivers': [d.data_path for d in obj.animation_data.drivers] if obj.animation_data else []})
assert hashlib.sha256(SOURCE.read_bytes()).hexdigest() == before
with OUTPUT.open('x', encoding='utf-8') as file:
    json.dump({'sourceSha256': before, 'sourceUnchanged': True, 'autoExecuteDisabled': True,
               'modifiersEvaluated': False, 'rendered': False, 'sourceSaved': False, 'objects': rows}, file, indent=2)
    file.write('\n')
print(json.dumps({'objects': len(rows), 'output': OUTPUT.relative_to(ROOT).as_posix(), 'sourceUnchanged': True}))
