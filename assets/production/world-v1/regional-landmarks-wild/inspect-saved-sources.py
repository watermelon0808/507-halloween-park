from pathlib import Path
import bpy,hashlib,json,math
from mathutils import Vector
OUT=Path(__file__).resolve().parent;ROOT=OUT.parents[3]
plan=json.loads((OUT/'plan.json').read_text(encoding='utf-8'));rows=[]
def distance(p,a,b):
 d=b-a;t=max(0,min(1,(p-a).dot(d)/(d.length_squared or 1)));return(p-a-d*t).length
for site in plan['sites']:
 directory=OUT/site['id'];layout=json.loads((directory/'layout.json').read_text(encoding='utf-8'));source=ROOT/layout['source'];bpy.ops.wm.open_mainfile(filepath=str(source));checks=[]
 def check(id,passed,detail):checks.append({'id':id,'passed':bool(passed),'detail':detail})
 check('source-sha',hashlib.sha256(source.read_bytes()).hexdigest()==layout['sourceSha256'],layout['sourceSha256'])
 arrows=[o for o in bpy.data.objects if o.type=='MESH'and o.name.startswith('Actual cast')];directions=[]
 for o in arrows:
  v=[o.matrix_world@p.co for p in o.data.vertices];tip=v[0].x;tail=(v[1].x+v[2].x)/2;directions.append({'object':o.name,'actual':1 if tip>tail else-1,'expected':1 if site['center'][0]>sum(p.x for p in v)/len(v)else-1})
 check('saved-arrow-mesh-points-toward-building',len(directions)==2 and all(a['actual']==a['expected']for a in directions),directions)
 route=[Vector((p[0],p[1]))for p in site['connector']['nativePoints']];posts=[o for o in bpy.data.objects if o.type=='MESH'and o.name.startswith('Verified main-route branch direction post')];gaps=[]
 for o in posts:
  v=[o.matrix_world@p.co for p in o.data.vertices];p=Vector(((min(q.x for q in v)+max(q.x for q in v))/2,(min(q.y for q in v)+max(q.y for q in v))/2));gaps.append(min(distance(p,a,b)for a,b in zip(route,route[1:])))
 check('actual-posts-clear-the-entire-path',len(gaps)==2 and min(gaps)>=2.29,gaps)
 lights=[o for o in bpy.data.objects if o.type=='MESH'and('cage rail'in o.name or'cage mullion'in o.name)];glass=[o for o in bpy.data.objects if o.type=='MESH'and('glass sleeve'in o.name or'transparent glazing'in o.name)]
 if site['id']!='underground':check('actual-lantern-frame-and-glass-parts',bool(lights)and bool(glass),{'metalFrameMeshes':len(lights),'glassMeshes':len(glass)})
 arrival=next(m for m in layout['markers']if m['role']=='arrival');check('arrival-yaw-faces-the-building',layout['arrivalYaw']==0 and arrival['yaw']==0 and site['center'][1]>arrival['native'][1],arrival)
 rows.append({'region':site['id'],'checks':checks})
result={'scope':'Read-only inspection of actual saved Blender object geometry, not generator intent. No scene writes, exports or renders.','passed':all(c['passed']for r in rows for c in r['checks']),'regions':rows};(OUT/'saved-source-audit.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print('SAVED_SOURCE_AUDIT',result['passed'],flush=True)
