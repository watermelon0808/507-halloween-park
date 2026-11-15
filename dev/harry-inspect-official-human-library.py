"""Read an official source library inventory without running or saving its data."""
from pathlib import Path
import datetime
import hashlib
import json

import bpy

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'assets/production/player-harry-nimbus-k/third-party/blender-human-base-v1.4.1/extracted/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend'
OUTPUT = ROOT / 'output/harry-official-human-library-inventory-01.json'
if not bpy.app.background or bpy.context.preferences.filepaths.use_scripts_auto_execute:
    raise RuntimeError('Requires an isolated background process with automatic scripts disabled')
if OUTPUT.exists():
    raise FileExistsError(OUTPUT)
digest = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
source_before = digest(SOURCE)
with bpy.data.libraries.load(str(SOURCE), link=False) as (available, requested):
    inventory = {key: list(getattr(available, key)) for key in
                 ['objects', 'meshes', 'armatures', 'collections', 'materials', 'texts', 'actions']}
    requested.texts = list(available.texts)
texts = []
for text in bpy.data.texts:
    body = text.as_string()
    texts.append({'name': text.name, 'characters': len(body),
                  'sha256': hashlib.sha256(body.encode('utf-8')).hexdigest(),
                  'mentionsLicense': any(term in body.lower() for term in ['license', 'cc0', 'creative commons']),
                  'preview': body[:12000]})
assert digest(SOURCE) == source_before
result = {'createdAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
          'blender': bpy.app.version_string, 'source': SOURCE.relative_to(ROOT).as_posix(),
          'sourceSha256': source_before, 'sourceUnchanged': True, 'autoExecuteDisabled': True,
          'objectsAppended': False, 'sourceOpenedAsMainfile': False, 'sourceScriptsExecuted': False,
          'inventory': inventory, 'embeddedTexts': texts,
          'scope': 'Library name and embedded text inventory only; no mesh, rig, likeness or material quality acceptance.'}
with OUTPUT.open('x', encoding='utf-8') as file:
    json.dump(result, file, ensure_ascii=False, indent=2)
    file.write('\n')
print(json.dumps({'output': OUTPUT.relative_to(ROOT).as_posix(),
                  'counts': {key: len(value) for key, value in inventory.items()}, 'sourceUnchanged': True}))
