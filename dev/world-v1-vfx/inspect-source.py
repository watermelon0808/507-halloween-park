"""Reopen the saved source, inspect mesh/UV/material contracts, never save it."""
import bpy, math, json, hashlib, struct
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
path=ROOT/'assets/production/world-v1/vfx/editable.blend';before=hashlib.sha256(path.read_bytes()).hexdigest()
bpy.ops.wm.open_mainfile(filepath=str(path))
source=[o for o in bpy.data.collections['WORLD_V1_VFX_TEMPLATES'].objects if o.type=='MESH'and not o.name.startswith('VFX_RACK_')]
checks={
 'sourceMeshCount':len(source),'allUv':all(bool(o.data.uv_layers)for o in source),
 'allVerticesFinite':all(all(math.isfinite(v)for v in vertex.co)for o in source for vertex in o.data.vertices),
 'allFacesNonzero':all(p.area>1e-10 for o in source for p in o.data.polygons),
 'packedMaps':[{'name':im.name,'size':list(im.size),'packed':bool(im.packed_file),'colorSpace':im.colorspace_settings.name}for im in bpy.data.images if im.type=='IMAGE'and im.size[0]>0],
 'originalRackComponents':len(bpy.data.objects['SOURCE_LAUNCH_RACK'].children),
 'exportRackMaterialBatches':len(bpy.data.objects['VFX_LAUNCH_RACK'].children),
}
blob=(ROOT/'assets/world-v1/vfx.glb').read_bytes();size=struct.unpack_from('<I',blob,12)[0];gltf=json.loads(blob[20:20+size])
checks['glbMeshCount']=len(gltf['meshes']);checks['glbImageCount']=len(gltf['images']);checks['glbAllNormalUv']=all('NORMAL'in p['attributes']and'TEXCOORD_0'in p['attributes']for m in gltf['meshes']for p in m['primitives'])
checks['glbGenerator']=gltf['asset'].get('generator');checks['sourceHashUnchanged']=before==hashlib.sha256(path.read_bytes()).hexdigest()
assert checks['allUv']and checks['allVerticesFinite']and checks['allFacesNonzero']and checks['glbAllNormalUv']and checks['sourceHashUnchanged']
assert checks['originalRackComponents']==32 and checks['exportRackMaterialBatches']==3
(ROOT/'output/playwright/world-v1-vfx/source-verification.json').write_text(json.dumps(checks,indent=2),encoding='utf-8')
print('VFX_SOURCE_VERIFIED',json.dumps(checks),flush=True)
