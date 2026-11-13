import bpy,json,hashlib
from pathlib import Path
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[4];OUT=Path(__file__).resolve().parent
source=ROOT/'assets/production/world-v1/regions/ancient/editable.blend';bpy.ops.wm.open_mainfile(filepath=str(source));deps=bpy.context.evaluated_depsgraph_get();rows=[]
for o in bpy.data.objects:
 if o.type!='MESH' or not any(o.name.startswith(s)for s in ['MOON TEA','PAPER WORKS','HERBAL HOUSE','NIGHT MARKET']):continue
 if 'carved shop sign'not in o.name and 'sign letters'not in o.name:continue
 mesh=bpy.data.meshes.new_from_object(o.evaluated_get(deps),depsgraph=deps);vs=[o.matrix_world@v.co for v in mesh.vertices];lo=[min(v[i]for v in vs)for i in range(3)];hi=[max(v[i]for v in vs)for i in range(3)];rows.append({'name':o.name,'nativeMin':lo,'nativeMax':hi,'gameMin':[lo[0],lo[2],-hi[1]],'gameMax':[hi[0],hi[2],-lo[1]],'matrixWorld':[list(r)for r in o.matrix_world],'triangles':sum(len(p.vertices)-2 for p in mesh.polygons)})
(OUT/'ancient-signs-audit.json').write_text(json.dumps({'source':str(source.relative_to(ROOT)),'sourceSha256':hashlib.sha256(source.read_bytes()).hexdigest(),'readOnly':True,'objects':rows},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('SIGN_AUDIT',json.dumps(rows),flush=True)
