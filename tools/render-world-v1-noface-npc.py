"""Source-matched Blender contact sheets; root grants exclusive GPU window."""
from pathlib import Path
import bpy,argparse,datetime,hashlib,json,math,sys,shutil
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/named-npcs/noface';SOURCE=OUT/'editable.blend';SOURCE_SHA=hashlib.sha256(SOURCE.read_bytes()).hexdigest()
P=argparse.ArgumentParser();P.add_argument('--gpu',action='store_true');P.add_argument('--mode',choices=['day','night','poses','all'],default='all');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def save_json(p,v):Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def label(name,text,x,z,size=.2):
 data=bpy.data.curves.new(name,'FONT');data.body=text;data.align_x='CENTER';data.size=size;data.extrude=0;ob=bpy.data.objects.new(name,data);bpy.context.scene.collection.objects.link(ob);ob.location=(x,1.0,z);ob.rotation_euler=(math.pi/2,0,math.pi);mat=bpy.data.materials.new(name+'_mat');mat.diffuse_color=(.56,.60,.65,1);ob.data.materials.append(mat);return ob
def snapshot(root,name,position,turn=0,head_only=False,scale=1):
 deps=bpy.context.evaluated_depsgraph_get();group=bpy.data.objects.new(name,None);bpy.context.scene.collection.objects.link(group);group.location=position;group.rotation_euler.z=turn;group.scale=(scale,scale,scale)
 for source in root.children_recursive:
  if source.type!='MESH':continue
  data=bpy.data.meshes.new_from_object(source.evaluated_get(deps),depsgraph=deps);data.transform(source.matrix_world)
  if head_only:
   import bmesh
   bm=bmesh.new();bm.from_mesh(data);cut=1.54 if 'CHARCOAL_WOVEN'in data.materials[0].name else 1.41;bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),plane_co=(0,0,cut),plane_no=(0,0,1),clear_inner=True);bm.to_mesh(data);bm.free()
   for v in data.vertices:v.co.z-=1.41
  ob=bpy.data.objects.new(name+'_'+source.name,data);bpy.context.scene.collection.objects.link(ob);ob.parent=group
 return group
def light(name,location,power,color,size,target):
 data=bpy.data.lights.new(name,'AREA');data.energy=power;data.color=color;data.shape='DISK';data.size=size;ob=bpy.data.objects.new(name,data);bpy.context.scene.collection.objects.link(ob);ob.location=location;ob.rotation_euler=(Vector(target)-ob.location).to_track_quat('-Z','Y').to_euler();return ob
def setup(mode):
 bpy.ops.wm.open_mainfile(filepath=str(SOURCE));scene=bpy.context.scene;rig=bpy.data.objects['NOFACE_RIG'];root=bpy.data.objects['NOFACE_CHARACTER_ROOT'];prop=bpy.data.objects['PROP_NOFACE_TICKET'];rig.animation_data.action=bpy.data.actions['idle'];scene.frame_set(1);bpy.context.view_layer.update()
 originals=[root,*root.children_recursive,prop,*prop.children_recursive]
 for ob in originals:ob.hide_render=True
 for ob in list(scene.objects):
  if ob.type in['CAMERA','LIGHT']:bpy.data.objects.remove(ob,do_unlink=True)
 scene.render.engine='CYCLES';scene.cycles.samples=24;scene.cycles.use_denoising=True;scene.render.resolution_x=2400;scene.render.resolution_y=1000;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.render.film_transparent=False;scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast';scene.world=bpy.data.worlds.new('NoFace neutral review world');scene.world.use_nodes=True;scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.075,.095,.14,1);scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.30 if mode=='day'else .08
 if args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences
  for backend in['OPTIX','CUDA','HIP','ONEAPI']:
   try:
    prefs.compute_device_type=backend;prefs.get_devices();gpu=[d for d in prefs.devices if d.type!='CPU']
    if gpu:
     for d in prefs.devices:d.use=d.type!='CPU'
     scene.cycles.device='GPU';break
   except Exception:pass
 floor=bpy.data.materials.new('NoFace review slate');floor.use_nodes=True;bs=floor.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(.045,.058,.08,1);bs.inputs['Roughness'].default_value=.88
 bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.022));bpy.context.object.name='Review floor only';bpy.context.object.data.materials.append(floor)
 if mode=='day':
  light('Review broad ivory key',(0,4,7),2100,(1,.88,.72),8,(0,0,1));light('Review cool fill',(-5,1,4),900,(.55,.72,1),7,(0,0,1));light('Review cloth rim',(4,-3,5),2600,(.65,.79,1),6,(0,0,1))
 else:
  light('Review soft night face fill',(0,4,5),850,(.65,.76,1),8,(0,0,1));light('Review moon rim',(3,-3,5),2300,(.4,.59,1),7,(0,0,1));light('Review warm market fill',(-5,1,3),450,(1,.68,.36),5,(0,0,1))
 data=bpy.data.cameras.new('Actual Blender review camera');camera=bpy.data.objects.new('Actual Blender review camera',data);scene.collection.objects.link(camera);camera.location=(0,12,3.5);target=Vector((0,0,1.15));camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler();data.type='ORTHO';data.ortho_scale=11.8;scene.camera=camera;return scene,root,rig,prop
def contact(mode):
 scene,root,rig,prop=setup(mode)
 for i,(text,angle)in enumerate([('FRONT / idle',0),('PROFILE / 90 degrees',math.pi/2),('BACK / 180 degrees',math.pi)]):
  x=4.1-i*2.7;snapshot(root,'REVIEW_'+text,(x,0,0),angle);label('Label_'+str(i),text,x,-.33,.18)
 snapshot(root,'REVIEW_MASK_CLOSE',(-4.05,0,.13),-.20,True,2.15);label('Label_mask','THICK MASK / recessed eyes',-4.05,-.33,.17);label('Review_title','NO-FACE  |  authored Blender character  |  '+mode.upper(),0,3.12,.24)
 scene.render.filepath=str(OUT/('contact-'+mode+'.png'));bpy.ops.render.render(write_still=True);return {'path':str((OUT/('contact-'+mode+'.png')).relative_to(ROOT)).replace('\\','/'),'mode':mode,'actualBlenderRender':True,'captureSourceSha256':SOURCE_SHA,'sha256':sha(scene.render.filepath),'renderer':'Blender Cycles, AgX, 24 samples','context':'Neutral character review stage with photographic area fill, not a game screenshot.'}
def poses():
 scene,root,rig,prop=setup('day');rig.animation_data.action=bpy.data.actions['offer'];frames=[1,15,30,42,60,73];labels=['0.00 s / prepare','0.47 s / raise','0.97 s / present','1.37 s / hold','1.97 s / withdraw','2.40 s / recover'];scene.camera.data.ortho_scale=12.8
 for i,(frame,text)in enumerate(zip(frames,labels)):
  scene.frame_set(frame);bpy.context.view_layer.update();x=5.25-i*2.10;snapshot(root,'OFFER_'+str(frame),(x,0,0),-.3)
  if 15<=frame<=60:
   socket=bpy.data.objects['NOFACE_HAND_R_SOCKET'];group=bpy.data.objects.new('VISIBLE_TICKET_'+str(frame),None);scene.collection.objects.link(group);outer=Matrix.Translation(Vector((x,0,0)))@Matrix.Rotation(-.3,4,'Z');group.matrix_world=outer@socket.matrix_world
   for source in prop.children_recursive:
    if source.type!='MESH':continue
    data=source.data.copy();ob=bpy.data.objects.new('Ticket_'+str(frame)+'_'+source.name,data);scene.collection.objects.link(ob);ob.parent=group;ob.matrix_local=source.matrix_local.copy()
  label('Pose_label_'+str(frame),text,x,-.33,.17)
 label('Pose_title','TICKET OFFER  |  complete 2.4 second authored bone animation',0,3.10,.24);scene.render.filepath=str(OUT/'offer-keyframes.png');bpy.ops.render.render(write_still=True);return {'path':str((OUT/'offer-keyframes.png').relative_to(ROOT)).replace('\\','/'),'mode':'offer-keys','actualBlenderRender':True,'captureSourceSha256':SOURCE_SHA,'sha256':sha(scene.render.filepath),'frames':frames,'fps':30,'context':'Actual saved skeletal action sampled into six posed review copies; ticket attached to the authored hand socket for review.'}
file=OUT/'render-index.json'
if file.exists():
 previous=json.loads(file.read_text(encoding='utf-8'))
 if previous['sourceSha256']!=SOURCE_SHA:
  history=OUT/'history'/('review-'+previous['sourceSha256'][:12]);history.mkdir(parents=True,exist_ok=True);shutil.copy2(file,history/'render-index.json')
  for record in previous['images']:
   image=ROOT/record['path']
   if image.exists():shutil.copy2(image,history/image.name)
  previous={'sourceSha256':SOURCE_SHA,'images':[]}
else:previous={'sourceSha256':SOURCE_SHA,'images':[]}
rows=[]
for mode in(['day','night','poses']if args.mode=='all'else[args.mode]):rows.append(poses()if mode=='poses'else contact(mode))
assert sha(SOURCE)==SOURCE_SHA
existing={r['mode']:r for r in previous['images']};existing.update({r['mode']:r for r in rows});save_json(file,{'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sourceSha256':SOURCE_SHA,'images':list(existing.values()),'actualBlenderRender':True,'gameCapture':False,'sourceUnchanged':True,'userApproved':False});print('NOFACE_RENDERS',json.dumps(rows))
