"""Audit final binaries after encoding, including the real EXT_meshopt payloads via Blender import."""
from pathlib import Path
import bpy
import json
import struct
from hashlib import sha256

root = Path(__file__).resolve().parent
report = {}
for name in ['paving.glb', 'paving-b.glb']:
    data = (root / name).read_bytes()
    length, kind = struct.unpack_from('<I4s', data, 12)
    gltf = json.loads(data[20:20+length])
    prims = [prim for mesh in gltf['meshes'] for prim in mesh['primitives']]
    assert all('TEXCOORD_0' in prim['attributes'] and 'COLOR_0' in prim['attributes'] for prim in prims)
    assert len(prims) == 6
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(root / name))
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']
    for obj in meshes:
        obj.data.calc_loop_triangles()
    triangles = sum(len(obj.data.loop_triangles) for obj in meshes)
    declared = sum(gltf['accessors'][p['indices']]['count']//3 for p in prims)
    assert triangles == declared
    report[name] = {
        'sha256': sha256(data).hexdigest(), 'bytes': len(data),
        'glbTriangleCount': declared, 'blenderReimportedTriangles': triangles,
        'glbVertexCount': sum(gltf['accessors'][p['attributes']['POSITION']]['count'] for p in prims),
        'glbPrimitives': len(prims),
        'materials': [m['name'] for m in gltf['materials']],
        'embeddedImages': [(im['name'], im['mimeType']) for im in gltf['images']],
        'importedImageSizes': {im.name:list(im.size) for im in bpy.data.images if im.type == 'IMAGE' and im.size[0] > 0},
        'extensionsRequired': gltf.get('extensionsRequired', []),
    }
    assert len(meshes) == 6
master = root / 'paving.blend'
report['paving.blend'] = {'bytes': master.stat().st_size, 'sha256': sha256(master.read_bytes()).hexdigest()}
(root/'asset-record.json').write_text(json.dumps(report,indent=2),encoding='utf8')
