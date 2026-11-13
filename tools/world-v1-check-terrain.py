"""Read-only rays/manifold/UV verification against the actual saved Blender source."""
from pathlib import Path
import bpy,json,hashlib,bmesh,math,subprocess
from mathutils import Vector
from mathutils.bvhtree import BVHTree
R=Path(__file__).resolve().parents[1];P=R/'assets/production/world-v1/terrain';source=P/'editable.blend'
subprocess.run([r'C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/remotion/node-v24.22.1-win-x64/node.exe',str(R/'tools/world-v1-terrain-qa.mjs')],check=True)
q=json.loads((P/'qa-points.json').read_text());sha=hashlib.sha256(source.read_bytes()).hexdigest();bpy.ops.wm.open_mainfile(filepath=str(source));deps=bpy.context.evaluated_depsgraph_get()
objects=[o for o in bpy.context.scene.objects if o.type=='MESH']
def tree(items):
 verts=[];faces=[]
 for o in items:
  e=o.evaluated_get(deps);m=e.to_mesh();off=len(verts);verts.extend(tuple(o.matrix_world@v.co)for v in m.vertices);faces.extend(tuple(off+i for i in f.vertices)for f in m.polygons);e.to_mesh_clear()
 return BVHTree.FromPolygons(verts,faces)
base=tree([o for o in objects if o.name.startswith('terrain-cell-')]);roads={};errors=[];maxerr=0
for p in q['points']:
 if p['id']=='base':bv=base
 else:
  if p['id']not in roads:roads[p['id']]=tree([o for o in objects if o.get('roadId')==p['id']])
  bv=roads[p['id']]
 hit,normal,idx,distance=bv.ray_cast(Vector((p['x'],-p['z'],p['expected']+2)),Vector((0,0,-1)),5)
 error=abs(hit.z-p['expected'])if hit else 999;maxerr=max(maxerr,error)
 if error>.06:errors.append({'point':p,'hit':list(hit)if hit else None,'error':error})
bridge_results=[]
for b in q['bridges']:
 o=bpy.data.objects[b['id']+'-curved-load-bearing-vault'];bv=tree([o]);minimum=999;rays=0
 for f in b['path']:
  if abs(f['s'])>b['span']/2-.1:continue
  for t in[-2,0,2]:
   x=f['x']-f['dz']*t;z=f['z']+f['dx']*t;hit,_,_,_=bv.ray_cast(Vector((x,-z,b['archMin']-2)),Vector((0,0,1)),5)
   if not hit:errors.append({'bridge':b['id'],'missingIntradosRay':[x,z]});continue
   minimum=min(minimum,hit.z);rays+=1
 bm=bmesh.new();bm.from_mesh(o.data);bound=sum(e.is_boundary for e in bm.edges);bm.free()
 if bound:errors.append({'bridge':b['id'],'boundaryEdges':bound})
 if minimum<b['archMin']-.02:errors.append({'bridge':b['id'],'minimum':minimum,'expected':b['archMin']})
 bridge_results.append({'id':b['id'],'rays':rays,'minimumActualIntrados':minimum,'navigable':b.get('navigableCrossing',True),'waterLevel':b.get('waterLevelAtCrossing',0),'clearance':minimum-b.get('waterLevelAtCrossing',0),'boundaryEdges':bound})
waters=[o for o in objects if o.get('water_id')];water_report=[]
for o in waters:
 negatives=sum(f.normal.z<=0 for f in o.data.polygons);assert negatives==0,(o.name,negatives)
 water_report.append({'id':o['water_id'],'waterLevel':o.get('waterLevel'),'variable':o.get('variableWaterLevel',False),'upwardPolygons':len(o.data.polygons)})
assert len(waters)==16
assert all(o.data.uv_layers for o in objects)
assert all(i.packed_file for i in bpy.data.images if i.source=='FILE')
# The exact shaft is open both at the terrain surface and cavern ceiling.
lift=q['sourceData']['cave']['lift'];x,z=lift['top']['x'],lift['top']['z'];ceil=tree([bpy.data.objects['cave-actual-ceiling']]);shaft=tree([bpy.data.objects['open-lift-shaft-rock-casing-with-bottom-door']])
assert base.ray_cast(Vector((x,-z,30)),Vector((0,0,-1)),40)[0]is None
assert ceil.ray_cast(Vector((x,-z,-49)),Vector((0,0,1)),45)[0]is None
c=q['sourceData']['cave']['center'];direction=Vector((c['x']-x,-c['z']+z,0)).normalized();assert shaft.ray_cast(Vector((x,-z,-49)),direction,8)[0]is None
assert shaft.ray_cast(Vector((x,-z,-44)),direction,8)[0]is not None
assert hashlib.sha256(source.read_bytes()).hexdigest()==sha
result={'passed':not errors,'sourceSHA256':sha,'readOnly':True,'sourceRays':len(q['points']),'maxHeightDifference':maxerr,'heightTolerance':.06,'bridges':bridge_results,'waterSurfaces':water_report,'liftTopAndCavernCeilingOpen':True,'liftBottomRealDoor':True,'allUVsPresent':True,'allSourcePhotosPacked':True,'findings':errors,'rendered':False,'browserPlayed':False,'scope':'Actual editable Blender geometry rays and bridge manifold checks; not global art acceptance, runtime performance or vehicle ride QA.'}
(R/'output/world-v1-terrain-geometry-verification.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print('WORLD_TERRAIN_GEOMETRY',json.dumps({k:result[k]for k in['passed','sourceRays','maxHeightDifference','findings']}),flush=True)
if errors:raise RuntimeError('Actual source geometry findings must be fixed.')
