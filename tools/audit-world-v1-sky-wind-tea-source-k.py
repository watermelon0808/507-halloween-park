"""Read-only CPU comparison of the two actual editable Blender sources."""
from pathlib import Path
import array,ast,hashlib,json
import bpy
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/interior-fixes-k/sky-wind-tea-01'
read=lambda p:json.loads(Path(p).read_text(encoding='utf8'))
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
tree=ast.parse((ROOT/'tools/world-v1-build-sky-wind-tea-access-k.py').read_text(encoding='utf8'))
exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name in ['mesh_hash','snapshot']],type_ignores=[]),'source snapshot','exec'))
layout=read(OUT/'layout.json')
def materials():
 def value(v):
  if isinstance(v,(bool,str,int,float)):return v
  try:return list(v)
  except TypeError:return repr(v)
 result={}
 for m in bpy.data.materials:
  nodes=[];links=[]
  if m.node_tree:
   for n in m.node_tree.nodes:
    q={'name':n.name,'type':n.bl_idname,'inputs':[(s.identifier,value(s.default_value))for s in n.inputs if hasattr(s,'default_value')]}
    if hasattr(n,'image')and n.image:
     im=n.image;blob=bytes(im.packed_file.data)if im.packed_file else Path(bpy.path.abspath(im.filepath)).read_bytes();q['image']={'name':im.name,'bytesSha256':hashlib.sha256(blob).hexdigest(),'colorspace':im.colorspace_settings.name,'interpolation':n.interpolation,'extension':n.extension}
    nodes.append(q)
   links=[(l.from_node.name,l.from_socket.identifier,l.to_node.name,l.to_socket.identifier)for l in m.node_tree.links]
  result[m.name]={'nodes':nodes,'links':links,'diffuse':list(m.diffuse_color),'useNodes':m.use_nodes}
 return result
bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['originalSource']));old=snapshot();oldMaterials=materials()
bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']));new=snapshot();newMaterials=materials();kept=[n for n in old if n not in layout['removedSourceObjects']]
differences=[n for n in kept if new.get(n)!=old[n]];materialDifferences=[n for n in oldMaterials if newMaterials.get(n)!=oldMaterials[n]]
assert not differences,('Untargeted object data changed',differences)
assert not materialDifferences,('Original material/image semantics changed',materialDifferences)
report={'passed':True,'originalSource':layout['originalSource'],'originalSourceSha256':sha(ROOT/layout['originalSource']),'candidateSource':layout['source'],'candidateSourceSha256':sha(ROOT/layout['source']),
 'compressedSourceMagic':(ROOT/layout['source']).read_bytes()[:4].hex(),'originalObjectCount':len(old),'untargetedObjectsCompared':len(kept),'removedObjects':layout['removedSourceObjects'],'newGuardObjects':layout['newSourceObjects'],
 'originalMaterialsCompared':len(oldMaterials),'allOriginalMaterialNodeValuesLinksImageBytesAndSamplerSemanticsExact':True,'allUntargetedMeshTopologyVerticesUvMaterialSlotsParentsTransformsPropertiesExact':True,
 'untargetedObjects':kept,'originalMaterialNames':list(oldMaterials),'worldWritten':False,'sourceWritten':False,'gpuUsed':False}
(OUT/'source-conservation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8');print('K_SKY_SOURCE_EXACT',len(kept),'objects',len(oldMaterials),'materials')
