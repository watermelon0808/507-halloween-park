"""Read selected H sources to inventory editable dependencies; never save them."""
from pathlib import Path
import bpy,hashlib,json
ROOT=Path(__file__).resolve().parents[1]
BASE=ROOT/'assets/production/world-v1/cast-detail-h'
audit=json.loads((BASE/'forest-h-source-audit.json').read_text(encoding='utf-8'))
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
records=[]
for row in audit['latestSources']:
 source=ROOT/row['source'];assert sha(source)==row['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(source));images=[]
 for image in bpy.data.images:
  if image.type=='RENDER_RESULT':continue
  external=None
  if not image.packed_file:
   path=Path(bpy.path.abspath(image.filepath));external={'path':str(path),'exists':path.exists(),'sha256':sha(path)if path.is_file()else None}
  images.append({'name':image.name,'size':list(image.size),'packed':bool(image.packed_file),'external':external})
 assert sha(source)==row['sourceSha256']
 records.append({'batch':row['batch'],'source':row['source'],'sourceSha256':row['sourceSha256'],'allImagesPacked':all(i['packed']for i in images),'images':images,'sourceUnchanged':True})
out={'scope':'Read-only actual Blender image dependency inventory; no model saved and no rendering.','sources':records,'allSourcesSelfContained':all(r['allImagesPacked']for r in records),'userApproved':False}
(BASE/'forest-h-source-dependencies.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('H_SOURCE_DEPENDENCIES',len(records),out['allSourcesSelfContained'],flush=True)
