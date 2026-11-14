"""Read frozen Blender sources; inventory semantic geometry without saving them."""
from pathlib import Path
import bpy,sys,json,hashlib,re
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/interiors-g'
plan=json.loads((OUT/'plan.json').read_text(encoding='utf-8'));records=[]
for source in dict.fromkeys(s['source'] for s in plan['sources']):
 p=ROOT/source;digest=hashlib.file_digest(p.open('rb'),'sha256').hexdigest();bpy.ops.wm.open_mainfile(filepath=str(p));rows=[]
 for o in list(bpy.data.objects):
  if o.type!='MESH' or not re.search(r'wall|floor|door|roof|house|room|hall|shop|station|tower|chamber|gallery|reading|lecture|greenhouse|wardrobe|terminal|urban|stair|storey|shop|workshop|canopy',o.name,re.I):continue
  vs=[o.matrix_world@Vector(v)for v in o.bound_box];lo=[min(v[i]for v in vs)for i in range(3)];hi=[max(v[i]for v in vs)for i in range(3)]
  rows.append({'name':o.name,'nativeBounds':{'minX':lo[0],'maxX':hi[0],'minN':lo[1],'maxN':hi[1],'minH':lo[2],'maxH':hi[2]},'materials':[m.name for m in o.data.materials if m],'vertices':len(o.data.vertices),'parent':o.parent.name if o.parent else None,'properties':{k:o[k]for k in o.keys()if isinstance(o[k],(str,int,float,bool))}})
 records.append({'source':source,'sourceSha256':digest,'objects':len(bpy.data.objects),'semanticMeshes':rows});print('AUDITED',source,len(rows),flush=True)
 (OUT/'source-inventory.json').write_text(json.dumps({'schemaVersion':1,'records':records,'readOnlySources':True},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('SOURCE_AUDIT_COMPLETE',len(records),flush=True)
