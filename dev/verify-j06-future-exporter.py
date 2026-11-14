"""Invoke the real revised exporter against unchanged source meshes; no save."""
from pathlib import Path
from types import SimpleNamespace
import ast,copy,hashlib,json
import bpy
from mathutils import Matrix,Vector
ROOT=Path(__file__).resolve().parents[1];D=ROOT/'assets/production/world-v1/shops-h2/collision-06';read=lambda p:json.loads(Path(p).read_text(encoding='utf8'));sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
patch=read(D/'migration-patch.json');world=read(ROOT/'output/J06-five-shop-collision-world-candidate.json');script=ROOT/patch['authoringExporter'];assert sha(script)==patch['authoringExporterSha256'];tree=ast.parse(script.read_text(encoding='utf8'))
exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name in ['custom_glass_groups','actual_glass_solid_points','finalize_custom_glass_collisions']],type_ignores=[]),'actual revised export functions','exec'))
region=ast.parse((ROOT/'tools/world_v1_region_kit.py').read_text(encoding='utf8'));method=next(m for c in region.body if isinstance(c,ast.ClassDef)and c.name=='RegionKit'for m in c.body if isinstance(m,ast.FunctionDef)and m.name=='record_solid');exec(compile(ast.Module(body=[method],type_ignores=[]),'actual existing record_solid','exec'))
class Probe:pass
Probe.record_solid=record_solid
records=[]
for source in sorted(set(world[o['path'][0]]['source']for o in patch['operations'])):
 beforeSha=sha(ROOT/source);bpy.ops.wm.open_mainfile(filepath=str(ROOT/source))
 for asset in sorted(set(o['path'][0]for o in patch['operations']if world[o['path'][0]]['source']==source)):
  ops=[o for o in patch['operations']if o['path'][0]==asset];layout=world[asset];room=layout['room'];added={r['id']for o in ops for r in o['after']};baseline=[copy.deepcopy(r)for r in layout['colliders']if r['id']not in added]
  for o in sorted(ops,key=lambda o:o['beforeIndex']):baseline.insert(o['beforeIndex'],copy.deepcopy(o['before']))
  for o in ops:assert baseline[o['beforeIndex']]==o['before']
  k=Probe();k.id='five-shops-h2';k.tag=room['id'].removeprefix('main-street-');k.frames=[Matrix.Translation(Vector(room['centerNative']))@Matrix.Rotation(room['yawNative'],4,'Z')];k.objects=list(bpy.data.objects);k.solids=baseline;k.pending_custom_glass=[];M=SimpleNamespace(ROOM=room['id'])
  for o in ops:
   b=o['before']['nativeBounds'];opening=((b['minX']+b['maxX'])/2,b['maxX']-b['minX'],b['minH'],b['maxH']-b['minH']);k.pending_custom_glass.append({'name':o['before']['id'].split(':',2)[2].rsplit(':',1)[0],'index':o['beforeIndex'],'opening':opening})
  finalize_custom_glass_collisions(k);actual={r['id']:r for r in k.solids};expected={r['id']:r for r in layout['colliders']};assert actual==expected,('Future exporter differs from correction candidate',asset)
  records.append({'assetId':asset,'actualExporterInvoked':True,'fullColliderRecordSetsExact':True,'primaryBeforeRecords':len(ops),'actualPaneRecords':sum(len(o['after'])for o in ops),'colliderCount':len(k.solids)})
 assert sha(ROOT/source)==beforeSha
report={'passed':True,'authoringExporter':patch['authoringExporter'],'authoringExporterSha256':sha(script),'patchSha256':sha(D/'migration-patch.json'),'records':records,'actualExportRecordMethod':'RegionKit.record_solid','actualMeshPointMethod':'mesh.matrix_world @ vertex.co; no second room transform','worldWritten':False,'sourceWritten':False,'gpuUsed':False};raw=json.dumps(report,ensure_ascii=False,indent=2)+'\n';(ROOT/'output/J06-future-exporter-verification.json').write_text(raw,encoding='utf8');target=D/'future-exporter-verification.json';assert not target.exists();target.write_text(raw,encoding='utf8');print('J06_FUTURE_EXPORTER_EXACT',len(records),'shops',sum(r['actualPaneRecords']for r in records),'actual panes')
