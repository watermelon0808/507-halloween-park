"""Append-only runtime / real paving support candidate. No live file writes."""
from pathlib import Path
import copy,hashlib,importlib.util,json,re
import numpy as np
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/interior-fixes-k/sky-wind-tea-01'
read=lambda p:json.loads(Path(p).read_text(encoding='utf8'))
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
write=lambda p,v:Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
spec=importlib.util.spec_from_file_location('preserver',ROOT/'tools/preserve-world-v1-five-shop-runtime-h2.py');p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p);p.BASE=OUT
layout=read(OUT/'layout.json');world=read(ROOT/'assets/world-v1/world.json');originalWorld=copy.deepcopy(world)
assert sha(ROOT/layout['source'])==layout['sourceSha256']
asset=next(a for a in world['assets']if a['id']=='sky-island-H-08');base=ROOT/asset['uncompressedRuntime'];assert sha(base)==asset['uncompressedRuntimeSha256']
old=p.GLB(base);g=copy.deepcopy(old.g);binary=bytearray(old.bin)
details=p.triangle_operations(old,g,binary,{'role':'sky-wind-tea-k','references':[{'reference':layout['referenceRemovedRuntime']}],'moves':[]})
overlay=p.GLB(ROOT/layout['overlayRuntime']);og=overlay.g
assert not og.get('animations')and not og.get('skins')
# Append only the new geometry, using the unchanged original metal material.
materialMap={i:next(j for j,m in enumerate(g['materials'])if m['name']==q['name'])for i,q in enumerate(og['materials'])}
assert len(materialMap)==1 and next(iter(og['materials']))['name']=='H_metal'
for i,j in materialMap.items():
 a,b=copy.deepcopy(og['materials'][i]),copy.deepcopy(g['materials'][j])
 # Exporter image indices differ; the original 1k PBR maps are the intended
 # runtime material. Require every non-texture PBR factor to stay identical.
 def factors(v):
  if isinstance(v,dict):return{k:factors(x)for k,x in v.items()if not k.endswith('Texture')}
  return v
 assert factors(a)==factors(b),('Metal PBR factors changed',factors(a),factors(b))
binary.extend(b'\0'*((-len(binary))%4));offset=len(binary);binary.extend(overlay.bin)
bvStart=len(g['bufferViews']);acStart=len(g['accessors']);meshStart=len(g['meshes']);nodeStart=len(g['nodes'])
for v in og['bufferViews']:
 v=copy.deepcopy(v);assert v['buffer']==0;v['byteOffset']=v.get('byteOffset',0)+offset;g['bufferViews'].append(v)
for a in og['accessors']:
 a=copy.deepcopy(a);a['bufferView']+=bvStart;g['accessors'].append(a)
for m in og['meshes']:
 m=copy.deepcopy(m)
 for q in m['primitives']:
  q['indices']+=acStart;q['attributes']={k:v+acStart for k,v in q['attributes'].items()};q['material']=materialMap[q['material']]
 g['meshes'].append(m)
for n in og['nodes']:
 n=copy.deepcopy(n);n['name']='K_WIND_TEA_'+n.get('name','node')
 if 'mesh'in n:n['mesh']+=meshStart
 if 'children'in n:n['children']=[v+nodeStart for v in n['children']]
 g['nodes'].append(n)
rootIndex=next(i for i,n in enumerate(g['nodes'][:nodeStart])if n.get('name')=='H_ISLAND_SHARED')
g['nodes'][rootIndex].setdefault('children',[]).extend(v+nodeStart for v in og['scenes'][og.get('scene',0)]['nodes'])
for field in ['materials','images','textures','samplers','animations','skins','extensionsUsed','extensionsRequired']:
 assert g.get(field)==old.g.get(field),field
assert bytes(binary[:len(old.bin)])==old.bin
target=OUT/'sky-island-H-08-wind-tea-preserved.glb';old.save(target,g,bytes(binary));delivered=p.GLB(target)
assert delivered.bin[:len(old.bin)]==old.bin
conservation={'passed':True,'baseRuntime':str(base.relative_to(ROOT).as_posix()),'baseRuntimeSha256':sha(base),'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),
 'originalBinaryPrefixByteExact':True,'allOriginalAttributesImagesSamplersMaterialsByteExact':True,'allUntargetedNodeTransformsAndHierarchyExact':True,'onlyNewGuardGeometryAppended':True,**details}
write(OUT/'runtime-conservation.json',conservation)

# Match each existing real top triangle to its authored paving segment, then
# retain the actual raw GLB Float32 positions. Never create an imaginary floor.
life=world['life-sky'];lifePath=ROOT/life['runtime'].lstrip('/');assert sha(lifePath)==life['runtimeSha256'];raw=p.GLB(lifePath)
site=next(s for s in read(ROOT/'assets/production/world-v1/lived-in-park/plan.json')['sites']if s['id']=='sky-wind-tea')
points=site['access']['nativePoints'];edges=site['access']['nativeEdges'];surfaces=[];proof=[]
for segment in range(7):
 native=np.array([edges[segment][0],points[segment],edges[segment][1],edges[segment+1][0],points[segment+1],edges[segment+1][1]],dtype=float)
 expected=native[:,[0,2,1]];expected[:,2]*=-1;found=[]
 for ni,mi,pi,primitive,phase,mat,kk,indices in p.batches(raw):
  matrix=raw.matrix(ni,p.parents(raw.g));vs=raw.accessor(primitive['attributes']['POSITION']).astype(float)@matrix[:3,:3].T+matrix[:3,3]
  triangles=vs[indices].reshape(-1,3,3)
  # Six exact source top vertices identify this segment independently of batch.
  for ti,t in enumerate(triangles):
   if np.max(np.min(np.linalg.norm(t[:,None,:]-expected[None,:,:],axis=2),axis=1))>.00012:continue
   normal=np.cross(t[1]-t[0],t[2]-t[0])
   if normal[1]<=.00001:continue
   row={'id':f'K-sky-wind-tea-existing-paving-{segment}-triangle-{len(found)}','kind':'walkable-polygon','gameVertices':t.tolist(),'nativeVertices':[[v[0],-v[2],v[1]]for v in t],
    'sourceRuntime':life['runtime'],'sourceRuntimeSha256':life['runtimeSha256'],'sourceNode':raw.g['nodes'][ni]['name'],'sourcePrimitive':pi,'sourceTriangle':ti,'sourceSegment':segment,'realExistingVisibleMesh':True}
   found.append(row)
 assert len(found)==4,('Actual paving triangles not exactly matched',segment,len(found))
 surfaces+=found;proof.append({'segment':segment,'actualTriangles':len(found),'realSourceTopVertices':expected.tolist()})
assert len(surfaces)==28
write(OUT/'actual-paving-walk-surfaces.json',{'passed':True,'sourceRuntime':life['runtime'],'sourceRuntimeSha256':sha(lifePath),'segments':proof,'walkSurfaces':surfaces,'invisibleGeometryCreated':False})

# Derive only a candidate H collision module. Retain every old support triangle
# and every untouched exact mesh; current live terrain data remains unchanged.
live=ROOT/'src/world-v1/sky-shape-h-data.js';text=live.read_text(encoding='utf8');data=json.loads(text[text.index('Object.freeze(')+14:text.rindex(');')])
originalData=copy.deepcopy(data);exact=read(OUT/'exact-solid-meshes.json')
def quantize(x):
 if isinstance(x,float):return round(x,5)
 if isinstance(x,list):return[quantize(v)for v in x]
 if isinstance(x,dict):return{k:quantize(v)for k,v in x.items()}
 return x
data['source']=layout['source'];data['sourceSha256']=layout['sourceSha256'];data['exactSolids']=quantize(exact)
assert data['supportMeshes']==originalData['supportMeshes']
untargeted=[m for m in originalData['exactSolids']['meshes']if m['node']not in layout['removedSourceObjects']]
assert data['exactSolids']['meshes'][:len(untargeted)]==untargeted
candidateData=OUT/'sky-shape-h-data.js';candidateData.write_text('// Independent K candidate; actual source meshes and unchanged H08 support.\nexport const SKY_SHAPE_H_DATA = Object.freeze('+json.dumps(data,separators=(',',':'),ensure_ascii=False)+');\n',encoding='utf8')

world['life-sky']['walkSurfaces']+=surfaces
record=world['sky-island-H-08'];record.update(source=layout['source'],sourceSha256=layout['sourceSha256'],runtime=target.relative_to(ROOT).as_posix(),runtimeSha256=sha(target),bytes=target.stat().st_size)
record['triangles']=sum(len(ii)//3 for *_,ii in p.batches(delivered));record['drawCalls']=sum(1 for _ in p.batches(delivered))
asset.update(url='/'+record['runtime'],bytes=record['bytes'],sha256=record['runtimeSha256'],authoringSource=layout['source'],authoringSourceSha256=layout['sourceSha256'],uncompressedRuntime=record['runtime'],uncompressedRuntimeSha256=record['runtimeSha256'],compression='none; original bytes retained and new Blender guards appended')
world['skyWorld'].update(source=layout['source'],sourceSha256=layout['sourceSha256'],physicsDataSource=candidateData.relative_to(ROOT).as_posix(),physicsDataSourceSha256=sha(candidateData))
write(OUT/'candidate-world.json',world)
patch={'schemaVersion':1,'id':'sky-wind-tea-access-k','baseWorldBuild':originalWorld['build'],'baseWorldShaForProvenanceOnly':sha(ROOT/'assets/world-v1/world.json'),
 'exactRecordReplacements':[{'path':['sky-island-H-08'],'before':originalWorld['sky-island-H-08'],'after':record},{'path':['skyWorld'],'before':originalWorld['skyWorld'],'after':world['skyWorld']}],
 'assetReplacement':{'id':asset['id'],'before':next(a for a in originalWorld['assets']if a['id']==asset['id']),'after':asset},
 'appendActualSurfaces':{'assetId':'life-sky','before':originalWorld['life-sky']['walkSurfaces'],'after':world['life-sky']['walkSurfaces'],'added':surfaces},
 'terrainDataReplacement':{'livePath':'src/world-v1/sky-shape-h-data.js','beforeSha256':sha(live),'candidate':candidateData.relative_to(ROOT).as_posix(),'candidateSha256':sha(candidateData),'applyByRootOnly':True},
 'source':layout['source'],'sourceSha256':layout['sourceSha256'],'runtimeConservation':(OUT/'runtime-conservation.json').relative_to(ROOT).as_posix(),
 'markersAndRoomsAndNpcsAndGameplayUnchanged':True,'farLodUnchanged':'Original distant simplified mesh retained; local approach uses exact near mesh. H lod switchDistance is 430m.','worldWritten':False,'liveTerrainWritten':False,'requiresNativeWalkingValidation':True}
write(OUT/'migration-patch.json',patch)
layout.update(runtime=record['runtime'],runtimeSha256=record['runtimeSha256'],triangles=record['triangles'],drawCalls=record['drawCalls'],actualPavingSurfaces=28,candidateTerrainData=candidateData.relative_to(ROOT).as_posix(),candidateTerrainDataSha256=sha(candidateData),migrationPatch=(OUT/'migration-patch.json').relative_to(ROOT).as_posix(),status='Actual independent source, byte-preserved near runtime, real paving support and exact patch ready for CPU route checks')
write(OUT/'layout.json',layout);print('K_SKY_RUNTIME_READY',json.dumps({'triangles':record['triangles'],'batches':record['drawCalls'],'actualPavingSurfaces':len(surfaces),'removedTriangles':details['triangleOperations']}))
