"""H Kodama: continuous asymmetric head/cavities and real elbow/knee performances.
Official mononoke008 was actually examined; retain the non-scary forest form.
"""
from pathlib import Path
import argparse,bpy,importlib.util,json,math,sys
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1];p=argparse.ArgumentParser();p.add_argument('--batch',default='forest-kodama-01');args=p.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
saved=sys.argv;sys.argv=[sys.argv[0]];spec=importlib.util.spec_from_file_location('_h_kodama_util',ROOT/'tools/world-v1-build-cast-detail-g-forest-human.py');G=importlib.util.module_from_spec(spec);spec.loader.exec_module(G);sys.argv=saved
A=G.A;OUT=ROOT/'assets/production/world-v1/cast-detail-h'/args.batch;A.TARGET=OUT;TAU=math.tau
def write(p,d):Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


def warp(p):
 x,y,z=p;rel=(z-.665)/.19;return Vector((x*(1-.055*math.tanh(rel))+.007*(rel*rel-.3),y+.003*math.sin(rel*math.pi),.665+(z-.665)*(1+.035*math.tanh(x/.08))))


def build():
 assert not(OUT/'editable.blend').exists(),'New H revision required';(OUT/'textures').mkdir(parents=True,exist_ok=True);parent=json.loads((ROOT/'assets/production/world-v1/cast-detail-g/forest-creature-repairs-02/layout.json').read_text(encoding='utf-8'));assert A.sha(ROOT/parent['source'])==parent['sourceSha256'];row=next(r for r in parent['characters']if r['id']=='kodama');bpy.ops.wm.read_factory_settings(use_empty=True)
 with bpy.data.libraries.load(str(ROOT/parent['source']),link=False)as(src,dst):dst.objects=[n for n in src.objects if n.startswith('kodama__')or n.startswith(row['characterRoot'])]
 for o in dst.objects:
  if o and o.name not in bpy.context.scene.objects:bpy.context.scene.collection.objects.link(o)
 root=bpy.data.objects[row['characterRoot']];rig=bpy.data.objects[row['rig']];prefix='C_kodama_';meshes=[o for o in root.children_recursive if o.type=='MESH'];A.CTX.clear();A.CTX.update(id='kodama',root=root,rig=rig,prefix=prefix,defs=[]);A.PARTS[:]=meshes;rig.animation_data.action=None
 for track in rig.animation_data.nla_tracks:track.mute=True
 for b in rig.pose.bones:b.location=(0,0,0);b.rotation_euler=(0,0,0);b.scale=(1,1,1)
 for o in meshes:
  for v in o.data.vertices:
   w=sum(g.weight for g in v.groups if o.vertex_groups[g.group].name==prefix+'Head')
   if w:v.co=v.co.lerp(warp(v.co),w)
  for index,m in enumerate(o.data.materials):
   if m is None:
    m=next(m for obj in meshes for m in obj.data.materials if m is not None and'kodama_bone'in m.name);o.data.materials[index]=m
   bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Roughness'].default_value=.86;bs.inputs['Specular IOR Level'].default_value=.18
   for n in m.node_tree.nodes:
    if n.type=='NORMAL_MAP':n.inputs['Strength'].default_value=.08
 # New joints change actual continuous-skin weights around the soft elbow
 # and knee. They are not unused metadata added to a still-rigid limb.
 bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for sign,side in[(1,'L'),(-1,'R')]:
  for name,h,t,parentbone in[
   ('H_Fore_'+side,(sign*.113,.025,.335),(sign*.124,.047,.245),'Arm_'+side),
   ('H_Shin_'+side,(sign*.064,.020,.135),(sign*.070,.066,.045),'Leg_'+side),
  ]:
   b=rig.data.edit_bones.new(prefix+name);b.head=h;b.tail=t;b.parent=rig.data.edit_bones[prefix+parentbone]
 bpy.ops.object.mode_set(mode='OBJECT');rig.select_set(False)
 for o in meshes:
  for side in['L','R']:
   for original,new,center,width in[('Arm_'+side,'H_Fore_'+side,.335,.025),('Leg_'+side,'H_Shin_'+side,.135,.023)]:
    src=o.vertex_groups.get(prefix+original)
    if not src:continue
    dst=o.vertex_groups.get(prefix+new)or o.vertex_groups.new(name=prefix+new)
    for v in o.data.vertices:
     old=next((g.weight for g in v.groups if g.group==src.index),0)
     if not old:continue
     t=max(0,min(1,(center+width-v.co.z)/(width*2)));t=t*t*(3-2*t);src.add([v.index],old*(1-t),'REPLACE');dst.add([v.index],old*t,'REPLACE')
 for label,name in row['clips'].items():
  action=bpy.data.actions[name];rig.animation_data.action=action;lo,hi=action.frame_range
  for frame in range(round(lo),round(hi)+1):
   u=(frame-lo)/max(1,hi-lo);phase=u*TAU;env=math.sin(u*math.pi)**2
   h=rig.pose.bones[prefix+'Head'];h.rotation_mode='XYZ';h.rotation_euler=(.035*math.sin(phase),.025*math.sin(phase),(.15*env+.035*math.sin(phase*3)*env)if label=='greet'else.035*math.sin(phase));h.keyframe_insert('rotation_euler',frame=frame,group=h.name)
   for sign,side in[(1,'L'),(-1,'R')]:
    b=rig.pose.bones[prefix+'H_Fore_'+side];b.rotation_mode='XYZ';b.rotation_euler=(.10*env if label=='greet'else .07*sign*math.sin(phase),0,0);b.keyframe_insert('rotation_euler',frame=frame,group=b.name);b=rig.pose.bones[prefix+'H_Shin_'+side];b.rotation_mode='XYZ';b.rotation_euler=(max(0,-sign*math.sin(phase))*.13 if label in['walk','parade']else 0,0,0);b.keyframe_insert('rotation_euler',frame=frame,group=b.name)
 rig.animation_data.action=None
 for image in bpy.data.images:
  if image.type!='RENDER_RESULT':
   destination=OUT/'textures'/(image.name+'.png')
   if image.packed_file:destination.write_bytes(image.packed_file.data)
   image.filepath_raw=str(destination)
 bpy.context.scene.frame_set(0);bpy.context.view_layer.update()
 for o in meshes:o.data.validate(verbose=True,clean_customdata=False);o.data.update()
 source=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));A.merge_runtime([root]);bpy.ops.object.select_all(action='DESELECT')
 for o in[root,*root.children_recursive]:o.select_set(True)
 runtime=OUT/'character.glb';bpy.ops.export_scene.gltf(filepath=str(runtime),use_selection=True,export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_frame_range=False,export_cameras=False,export_lights=False);row.update(specificRevision='H coherent asymmetric rounded head and its actual cut eye/mouth cavities transformed together; additional elbow and knee joints redistribute the existing continuous white skin, with soft forearm/knee motion and eased native head-rattle greeting. Restrained matte skin retains original round body and non-emissive dark cavities.',referenceImages=['https://www.ghibli.jp/gallery/mononoke008.jpg'],remaining=['Actual H source front/back/side/face/greet views pending; original-fidelity not accepted','New bend/contact and soft asymmetrical face require actual source visual revision'],userApproved=False,runtimeIntegrated=False);row['authoredApertureCenters']=[list(warp(Vector(p)))for p in[(.065,.147,.68),(-.10,.135,.72),(-.06,.145,.586)]]
 layout={'schemaVersion':1,'id':'parade-cast-h-'+args.batch,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':A.sha(source),'runtime':runtime.relative_to(ROOT).as_posix(),'runtimeSha256':A.sha(runtime),'characters':[row],'characterAssetIds':['parade-cast-h-'+args.batch],'modelOnly':True,'requiresOriginalServiceDefinition':True,'reviewStatus':'H actual asymmetry/native joint source pending source views and visual rework','userApproved':False,'runtimeIntegrated':False,'readOnlyParent':{'source':parent['source'],'sourceSha256':parent['sourceSha256']},'sourceCredits':parent.get('sourceCredits',[])};write(OUT/'layout.json',layout);write(OUT/'report.json',{'sourceSha256':layout['sourceSha256'],'runtimeSha256':layout['runtimeSha256'],'runtimeBytes':runtime.stat().st_size,'userApproved':False});print('H_KODAMA_SOURCE',layout['sourceSha256'],layout['runtimeSha256'],runtime.stat().st_size,flush=True)


if __name__=='__main__':build()
