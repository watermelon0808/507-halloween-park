from pathlib import Path
import bpy,json
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/cast-detail-g'
rows=json.loads((OUT/'assignment.json').read_text(encoding='utf8'))['characters'];records=[]
for id in ['jack-skellington','sally','miguel','natsume','nie-xiaoqian','harry','hermione','snape','dobby','mama-coco','coraline','dante','pepita']:
 row=next(r for r in rows if r['id']==id);d=row['sourceDefinition'];a=d['art'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/a['source']));root=bpy.data.objects[a['characterRoot']];rig=bpy.data.objects.get(a.get('rig',''))or next((o for o in root.children_recursive if o.type=='ARMATURE'),None);meshes=[o for o in root.children_recursive if o.type=='MESH'];records.append({'id':id,'root':root.name,'rig':rig.name if rig else None,'bones':[{'name':b.name,'head':list(b.head_local),'tail':list(b.tail_local)}for b in rig.data.bones]if rig else [],'parts':[{'name':o.name,'vertices':len(o.data.vertices),'materials':[m.name for m in o.data.materials]}for o in meshes],'clips':a.get('clips')})
(OUT/'f-source-structure-inspection.json').write_text(json.dumps(records,ensure_ascii=False,indent=2)+'\n',encoding='utf8');print('STRUCTURE_INSPECTION',len(records))
