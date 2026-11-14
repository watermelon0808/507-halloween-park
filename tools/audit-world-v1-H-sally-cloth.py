"""Actual saved H-source skin/patch deformation diagnostic (no render)."""
from pathlib import Path
import bpy,json,sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree
ROOT=Path(__file__).resolve().parents[1];revision=sys.argv[-1];folder=ROOT/'assets/production/world-v1/cast-detail-h'/revision;layout=json.loads((folder/'layout.json').read_text());row=layout['characters'][0];bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']));rig=bpy.data.objects[row['rig']]
for t in rig.animation_data.nla_tracks:t.mute=True
rig.animation_data.action=next(s.action for t in rig.animation_data.nla_tracks for s in t.strips if t.name==row['clips']['walk'])
body=next(o for o in bpy.data.objects if'continuous gravity-folded cotton dress'in o.name);patches=[o for o in bpy.data.objects if'soft fitted'in o.name];report=[]
for frame in[0,5,10,15,20,25,30]:
 bpy.context.scene.frame_set(frame);bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get();tree=BVHTree.FromObject(body,dg);results=[]
 for patch in patches:
  evaluated=patch.evaluated_get(dg);data=evaluated.to_mesh();distances=[tree.find_nearest(patch.matrix_world@v.co)[3]for v in data.vertices];evaluated.to_mesh_clear();results.append({'name':patch.name,'meanGap':sum(distances)/len(distances),'maxGap':max(distances)})
 report.append({'frame':frame,'patches':results,'clothAngles':{b.name:b.rotation_euler.x for b in rig.pose.bones if'Skirt'in b.name}})
target=folder/'cloth-deformation-diagnostic.json';target.write_text(json.dumps({'scope':'Actual saved source evaluated with native walk. Patch-to-underlying-dress geometric gap; not visual acceptance.','sourceSha256':layout['sourceSha256'],'frames':report},indent=2)+'\n');print(json.dumps(report[2]),flush=True)
