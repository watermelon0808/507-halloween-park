"""Actual saved-source Hagrid/cub day-night and interaction contact sheets."""
from pathlib import Path
import argparse,bpy,bmesh,datetime,hashlib,json,math,sys,shutil
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/named-npcs/hagrid';SOURCE=OUT/'editable.blend';SOURCE_SHA=hashlib.sha256(SOURCE.read_bytes()).hexdigest();P=argparse.ArgumentParser();P.add_argument('--gpu',action='store_true');P.add_argument('--mode',choices=['day','night','poses','all'],default='all');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def snapshot(root,name,position,angle=0,scale=1,head=False):
 group=bpy.data.objects.new(name,None);bpy.context.scene.collection.objects.link(group);group.location=position;group.rotation_euler.z=angle;group.scale=(scale,scale,scale);deps=bpy.context.evaluated_depsgraph_get()
 for source in root.children_recursive:
  if source.type!='MESH':continue
  data=bpy.data.meshes.new_from_object(source.evaluated_get(deps),depsgraph=deps);data.transform(source.matrix_world)
  if head:
   bm=bmesh.new();bm.from_mesh(data);cut=2.40 if any(s in data.materials[0].name for s in['TWEED','LEATHER','SHIRT'])else 1.94;bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),plane_co=(0,0,cut),plane_no=(0,0,1),clear_inner=True);bm.to_mesh(data);bm.free()
   for v in data.vertices:v.co.z-=1.94
  ob=bpy.data.objects.new(name+'_'+source.name,data);bpy.context.scene.collection.objects.link(ob);ob.parent=group
 return group
def label(name,text,x,z,size=.18):
 data=bpy.data.curves.new(name,'FONT');data.body=text;data.align_x='CENTER';data.size=size;ob=bpy.data.objects.new(name,data);bpy.context.scene.collection.objects.link(ob);ob.location=(x,1.2,z);ob.rotation_euler=(math.pi/2,0,math.pi);m=bpy.data.materials.new(name+'_label');m.diffuse_color=(.62,.62,.65,1);data.materials.append(m)
def area(name,p,power,color,size):
 data=bpy.data.lights.new(name,'AREA');data.energy=power;data.color=color;data.shape='DISK';data.size=size;ob=bpy.data.objects.new(name,data);bpy.context.scene.collection.objects.link(ob);ob.location=p;ob.rotation_euler=(Vector((0,0,1.5))-ob.location).to_track_quat('-Z','Y').to_euler()
def setup(mode):
 bpy.ops.wm.open_mainfile(filepath=str(SOURCE));scene=bpy.context.scene;hero=bpy.data.objects['HAGRID_CHARACTER_ROOT'];beast=bpy.data.objects['HAGRID_CREATURE_ROOT'];prop=bpy.data.objects['PROP_HAGRID_FEED'];rig=bpy.data.objects['HAGRID_RIG'];crig=bpy.data.objects['HAGRID_CREATURE_RIG'];rig.animation_data.action=bpy.data.actions['idle'];crig.animation_data.action=bpy.data.actions['creature_idle'];scene.frame_set(1);bpy.context.view_layer.update()
 for root in[hero,beast,prop]:
  for ob in[root,*root.children_recursive]:ob.hide_render=True
 scene.render.engine='CYCLES';scene.cycles.samples=24;scene.cycles.use_denoising=True;scene.render.resolution_x=2400;scene.render.resolution_y=1000;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast';world=bpy.data.worlds.new('Hagrid neutral review world');world.use_nodes=True;world.node_tree.nodes['Background'].inputs['Color'].default_value=(.08,.10,.14,1);world.node_tree.nodes['Background'].inputs['Strength'].default_value=.3 if mode=='day'else .10;scene.world=world
 if args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences
  for backend in['OPTIX','CUDA','HIP','ONEAPI']:
   try:
    prefs.compute_device_type=backend;prefs.get_devices();gpu=[d for d in prefs.devices if d.type!='CPU']
    if gpu:
     for d in prefs.devices:d.use=d.type!='CPU'
     scene.cycles.device='GPU';break
   except Exception:pass
 floor=bpy.data.materials.new('Hagrid review slate');floor.use_nodes=True;floor.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.045,.055,.07,1);floor.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value=.9;bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.016));bpy.context.object.data.materials.append(floor)
 if mode=='day':area('Large soft character key',(0,5,8),3000,(1,.85,.69),10);area('Face fill',(-5,2,4),1200,(.63,.78,1),8);area('Coat and hair edge',(5,-4,7),3800,(.64,.76,1),8)
 else:area('Night soft face fill',(0,4,5),1300,(.62,.74,1),10);area('Moon hair edge',(4,-4,7),3000,(.44,.62,1),8);area('Academy amber side',(-6,2,4),1000,(1,.66,.35),7)
 data=bpy.data.cameras.new('Actual Hagrid review camera');camera=bpy.data.objects.new('Actual Hagrid review camera',data);scene.collection.objects.link(camera);camera.location=(0,16,4.8);camera.rotation_euler=(Vector((0,0,1.55))-camera.location).to_track_quat('-Z','Y').to_euler();data.type='ORTHO';data.ortho_scale=14.6;scene.camera=camera;return scene,hero,rig,beast,crig,prop
def capture(mode):
 scene,hero,rig,beast,crig,prop=setup('night'if mode=='night'else'day')
 if mode!='poses':
  for i,(name,angle)in enumerate([('FRONT / idle',0),('PROFILE',math.pi/2),('BACK',math.pi)]):x=5.0-i*3.15;snapshot(hero,'REVIEW_'+name,(x,0,0),angle);label('Hagrid_label_'+str(i),name,x,-.35)
  snapshot(hero,'REVIEW_FACE_CLOSE',(-5.0,0,.10),-.10,2.7,True);label('Hagrid_face_label','FACE / actual curls and features',-5.0,-.35,.16);snapshot(beast,'REVIEW_ORIGINAL_WINGED_CUB',(3.85,.1,0),0,1);label('Hagrid_title','HAGRID  |  friendly fan character  |  '+mode.upper(),0,3.9,.25)
 else:
  frames=[1,18,39,61,91];rig.animation_data.action=bpy.data.actions['interact'];crig.animation_data.action=bpy.data.actions['creature_eat']
  for i,frame in enumerate(frames):
   scene.frame_set(frame);bpy.context.view_layer.update();x=5.2-i*2.6;snapshot(hero,'INTERACT_'+str(frame),(x,0,0),-.15);pos=Vector((-.63,.72,0));pos.rotate(Matrix.Rotation(-.15,3,'Z'));snapshot(beast,'CUB_'+str(frame),(x+pos.x,pos.y,0),math.pi-.15);label('Frame_'+str(frame),f'{(frame-1)/30:.2f} s',x,-.35)
  label('Hagrid_action_title','CREATURE CARE  |  crouch, reach and recover  |  authored 3 second action',0,3.9,.23)
 path=OUT/('interact-keyframes.png'if mode=='poses'else'contact-'+mode+'.png');scene.render.filepath=str(path);bpy.ops.render.render(write_still=True);return{'path':path.relative_to(ROOT).as_posix(),'mode':mode,'actualBlenderRender':True,'captureSourceSha256':SOURCE_SHA,'sha256':sha(path),'renderer':'Blender Cycles / AgX / 24 samples','context':'Neutral photographic character review with original cub; not a game screenshot.'}
file=OUT/'render-index.json';old=json.loads(file.read_text(encoding='utf-8'))if file.exists()else{'sourceSha256':SOURCE_SHA,'images':[]}
if old['sourceSha256']!=SOURCE_SHA:
 history=OUT/'history'/('review-'+old['sourceSha256'][:12]);history.mkdir(parents=True,exist_ok=True);shutil.copy2(file,history/'render-index.json')
 for row in old['images']:
  p=ROOT/row['path']
  if p.exists():shutil.copy2(p,history/p.name)
 old={'sourceSha256':SOURCE_SHA,'images':[]}
rows=[capture(mode)for mode in(['day','night','poses']if args.mode=='all'else[args.mode])];assert sha(SOURCE)==SOURCE_SHA;merged={r['mode']:r for r in old['images']};merged.update({r['mode']:r for r in rows});file.write_text(json.dumps({'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sourceSha256':SOURCE_SHA,'images':list(merged.values()),'actualBlenderRender':True,'gameCapture':False,'sourceUnchanged':True,'userApproved':False},ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print('HAGRID_RENDERS',json.dumps(rows))
