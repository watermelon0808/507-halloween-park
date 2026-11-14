"""CPU-only source audit; writes output evidence, never source/assets/world."""
from pathlib import Path
import ast,hashlib,json,math
import bpy
from mathutils import Matrix,Vector
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'output';read=lambda p:json.loads(Path(p).read_text(encoding='utf8'));sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
author=ROOT/'tools/world-v1-build-five-spacious-shops-h2.py';tree=ast.parse(author.read_text(encoding='utf8'))
exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name in ['custom_glass_groups','actual_glass_solid_points']],type_ignores=[]),'actual exporter glass helpers','exec'))
world=read(ROOT/'assets/world-v1/world.json');ids=['shop-books-h2','shop-apothecary-h2','shop-clockwork-h2','shop-lanterns-h2','shop-curios-h2','shop-tailor-h2'];sources={};evidence=[];audits=[]
def bounds(points):return{side+axis:float(fn(p[i]for p in points))for i,axis in enumerate(['X','N','H'])for side,fn in [('min',min),('max',max)]}
def gb(b):return{'minX':b['minX'],'maxX':b['maxX'],'minY':b['minH'],'maxY':b['maxH'],'minZ':-b['maxN'],'maxZ':-b['minN']}
for source in sorted(set(world[i]['source']for i in ids)):
 assert sha(ROOT/source)==next(world[i]['sourceSha256']for i in ids if world[i]['source']==source)
 bpy.ops.wm.open_mainfile(filepath=str(ROOT/source));sources[source]={'sha256':sha(ROOT/source),'objects':len(bpy.data.objects)}
 for assetId in [i for i in ids if world[i]['source']==source]:
  layout=world[assetId];room=layout['room'];tag=room['id'].removeprefix('main-street-');objects=[o for o in bpy.data.objects if o.type=='MESH'and o.get('gRoom')==room['id']];frame=Matrix.Translation(Vector(room['centerNative']))@Matrix.Rotation(room['yawNative'],4,'Z');actualAll=[o.matrix_world@v.co for o in objects for v in o.data.vertices];actualBounds=gb(bounds(actualAll));outside=[];compared=[];unmatched=[]
  for collider in layout['colliders']:
   b=collider['gameBounds'];inside=all(b['min'+a]>=actualBounds['min'+a]-.15 and b['max'+a]<=actualBounds['max'+a]+.15 for a in ['X','Y','Z'])
   if not inside:outside.append(collider['id'])
   if not any(t in collider['id'].lower()for t in ['glass','wall','roof','ceiling','slab']):continue
   name=collider['id'].split(':',2)[2].rsplit(':',1)[0];matches=[o for o in objects if o.name==name or o.name.startswith(name[:58])]
   if matches:
    d=[]
    for o in matches:
     bb=bounds([o.matrix_world@v.co for v in o.data.vertices]);d.append((max(abs(bb[k]-collider['nativeBounds'][k])for k in bb),o.name))
    error,obj=min(d);compared.append({'id':collider['id'],'sourceObject':obj,'maxSourceMeshBoundsDelta':error})
   else:unmatched.append(collider['id'])
  audits.append({'assetId':assetId,'roomId':room['id'],'source':source,'roomMatrixNativeRows':[list(v)for v in frame],'actualSourceGameBounds':actualBounds,'colliders':len(layout['colliders']),'outsideActualSourceBounds':outside,'wallRoofGlassSlabSourceBoundsComparisons':compared,'unmatchedSemanticProxyNames':unmatched})
  for index,c in enumerate(layout['colliders']):
   if 'front returned window wall actual glass collision'not in c['id']:continue
   # Only the manual local records lack the room's world bounds; standard
   # windows already have world-baked mesh and are excluded from correction.
   b=c['nativeBounds']
   if not(abs((b['minN']+b['maxN'])/2+6.2)<.01 and max(abs(b['minX']),abs(b['maxX']))<8):continue
   opening=((b['minX']+b['maxX'])/2,b['maxX']-b['minX'],b['minH'],b['maxH']-b['minH']);groups=custom_glass_groups(objects,tag,room['id'],opening,frame);panels=[]
   for panel,group in enumerate(groups):
    meshRecords=[]
    for o in group:
     o.data.calc_loop_triangles();chain=[];at=o
     while at:chain.append({'name':at.name,'matrixLocalRows':[list(v)for v in at.matrix_local],'matrixWorldRows':[list(v)for v in at.matrix_world]});at=at.parent
     meshRecords.append({'name':o.name,'parentsAndTransforms':chain,'verticesLocal':[list(v.co)for v in o.data.vertices],'verticesNativeWorld':[list(o.matrix_world@v.co)for v in o.data.vertices],'triangles':[list(t.vertices)for t in o.data.loop_triangles],'materials':[m.name for m in o.data.materials]})
    points=actual_glass_solid_points(group);native=bounds(points);actual=[o.matrix_world@v.co for o in group for v in o.data.vertices]
    panels.append({'panel':panel,'actualGlassNativeBounds':bounds(actual),'actualGlassGameBounds':gb(bounds(actual)),'proxyNativeBounds':native,'proxyGameBounds':gb(native),'halfThicknessMetres':.0275,'proxyWorldNativePoints':[list(p)for p in points],'sourceMeshes':meshRecords})
   evidence.append({'assetId':assetId,'roomId':room['id'],'colliderIndex':index,'before':c,'localOpening':opening,'roomMatrixNativeRows':[list(v)for v in frame],'panels':panels})
assert len(evidence)==8,('Expected eight malformed custom windows',len(evidence))
assert all(set(a['outsideActualSourceBounds'])<=set(e['before']['id']for e in evidence)for a in audits),'Additional malformed world-space proxies found'
report={'schemaVersion':1,'passed':True,'worldBuild':world['build'],'worldSha256':sha(ROOT/'assets/world-v1/world.json'),'authoringExporter':author.relative_to(ROOT).as_posix(),'authoringExporterSha256':sha(author),'sources':sources,'allSixShopAudits':audits,'corrections':evidence,'sourcesWritten':False,'assetsWritten':False,'worldWritten':False,'gpuUsed':False}
(OUT/'J06-five-shop-blend-proxy-evidence.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8');print('J06_BLEND_PROXY_EVIDENCE',len(evidence),'records',sum(len(e['panels'])for e in evidence),'actual pane proxies')
