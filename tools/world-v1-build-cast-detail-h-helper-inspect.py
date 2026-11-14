"""Read-only exact source hierarchy diagnostics; never saves an opened master."""
from pathlib import Path
import bpy,json
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets/production/world-v1/cast-detail-h/forest-helper-diagnostics'
OUT.mkdir(parents=True,exist_ok=True)
records=[]
for folder in ['parade-cast-f/first-06','cast-detail-g/forest-creatures-a-01','cast-detail-g/forest-creature-repairs-02']:
 layout=json.loads((ROOT/'assets/production/world-v1'/folder/'layout.json').read_text(encoding='utf-8'))
 bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']))
 row=next((r for r in layout['characters']if r['id']=='oshira'),None)
 if not row:continue
 root=bpy.data.objects[row['characterRoot']];rig=bpy.data.objects[row['rig']]
 rig.animation_data.action=None
 for track in rig.animation_data.nla_tracks:track.mute=True
 for bone in rig.pose.bones:bone.rotation_euler=(0,0,0);bone.location=(0,0,0);bone.scale=(1,1,1)
 bpy.context.scene.frame_set(0);bpy.context.view_layer.update();meshes=[]
 for obj in root.children_recursive:
  if obj.type!='MESH':continue
  pts=[obj.matrix_world@v.co for v in obj.data.vertices]
  meshes.append({'name':obj.name,'parent':obj.parent.name if obj.parent else None,'materials':[m.name if m else None for m in obj.data.materials],'vertices':len(obj.data.vertices),'bounds':[[min(p[i]for p in pts),max(p[i]for p in pts)]for i in range(3)],'groups':[g.name for g in obj.vertex_groups]})
 records.append({'layout':folder,'source':layout['source'],'row':row,'meshes':meshes,'bones':{b.name:{'head':list(b.head_local),'tail':list(b.tail_local)}for b in rig.data.bones}})
(OUT/'oshira-source-hierarchy.json').write_text(json.dumps(records,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('OSHIRA_SOURCE_DIAG',json.dumps([{'source':r['source'],'meshCount':len(r['meshes']),'maxZ':max(m['bounds'][2][1]for m in r['meshes'])}for r in records]),flush=True)
