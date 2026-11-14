"""Join H runtime skin meshes by actual armature/material without source edits.
No bones, sockets, source vertices, animations or template roots are deleted.
"""
from pathlib import Path
import argparse,bpy,hashlib,json,sys
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1]
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,d):Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def derive(folder):
 folder=Path(folder);l=json.loads((folder/'layout.json').read_text(encoding='utf-8'));source=ROOT/l['source'];assert sha(source)==l['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(source));bpy.context.scene.frame_set(1);bpy.context.view_layer.update();row=l['characters'][0];root_names=[row['characterRoot']]+([row['creature']['root']]if row.get('creature')else[]);records=[]
 for rootname in root_names:
  root=bpy.data.objects[rootname];meshes=[o for o in root.children_recursive if o.type=='MESH'];before_tri=0;points=[];groups={}
  for o in meshes:
   o.data.calc_loop_triangles();before_tri+=len(o.data.loop_triangles);points.extend(o.matrix_world@v.co for v in o.data.vertices);arm=next((m.object for m in o.modifiers if m.type=='ARMATURE'),None)
   if arm and len(o.data.materials)==1:groups.setdefault((arm.name,o.data.materials[0].name),[]).append(o)
  old_bounds=[[min(p[i]for p in points),max(p[i]for p in points)]for i in range(3)]
  for (armname,matname),pieces in groups.items():
   if len(pieces)<2:continue
   for o in pieces:
    if o.data.uv_layers:o.data.uv_layers.active.name='H_RuntimeUV0'
   bpy.ops.object.select_all(action='DESELECT')
   for o in pieces:o.select_set(True)
   bpy.context.view_layer.objects.active=pieces[0];bpy.ops.object.join();pieces[0].name=rootname+'_H_RUNTIME_SKIN_'+matname
  after=[o for o in root.children_recursive if o.type=='MESH'];points=[];after_tri=0
  for o in after:o.data.calc_loop_triangles();after_tri+=len(o.data.loop_triangles);points.extend(o.matrix_world@v.co for v in o.data.vertices)
  new_bounds=[[min(p[i]for p in points),max(p[i]for p in points)]for i in range(3)];assert before_tri==after_tri;assert max(abs(a-b)for aa,bb in zip(old_bounds,new_bounds)for a,b in zip(aa,bb))<1e-6
  records.append({'root':rootname,'beforeSkinMeshes':len(meshes),'afterSkinMeshes':len(after),'trianglesUnchanged':before_tri,'boundsNativeUnchanged':old_bounds})
 bpy.ops.object.select_all(action='DESELECT')
 roots=[bpy.data.objects[n]for n in root_names]+[bpy.data.objects[p['root']]for p in row.get('props',{}).values()]
 for root in roots:
  for o in[root,*root.children_recursive]:o.select_set(True)
 for o in bpy.data.objects:
  if o.type=='ARMATURE'and o.animation_data:o.animation_data.action=None
 target=ROOT/l['runtime'];bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_apply=False,export_animations=True,export_animation_mode='NLA_TRACKS',export_merge_animation='NLA_TRACK',export_anim_single_armature=False,export_anim_slide_to_zero=True,export_force_sampling=True,export_frame_range=False,export_skins=True,export_all_influences=False,export_texcoords=True,export_normals=True,export_materials='EXPORT',export_lights=False,export_cameras=False,export_extras=True)
 assert sha(source)==l['sourceSha256'];l['runtimeSha256']=sha(target);l['namedCharacterArt']['runtimeSha256']=l['runtimeSha256'];row['runtimeSha256']=l['runtimeSha256'];row['art']['runtimeSha256']=l['runtimeSha256'];l['runtimeBatching']={'scope':'Runtime only, by exact skeleton and material. No source triangles or source transforms changed.','records':records,'sourceUnchanged':True,'runtimeBytes':target.stat().st_size};write(folder/'layout.json',l)
 if(folder/'report.json').exists():
  report=json.loads((folder/'report.json').read_text(encoding='utf-8'));report['runtimeSha256']=l['runtimeSha256'];report['runtimeBytes']=target.stat().st_size;report['runtimeBatching']=l['runtimeBatching'];write(folder/'report.json',report)
 print('H_SKIN_RUNTIME_BATCH',json.dumps(l['runtimeBatching']),flush=True)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--batch',required=True);args=p.parse_args(sys.argv[sys.argv.index('--')+1:]);derive(ROOT/'assets/production/world-v1/cast-detail-h'/args.batch)
