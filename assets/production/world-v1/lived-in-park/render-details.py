import bpy,json,hashlib,math
from pathlib import Path
from mathutils import Vector
OUT=Path(__file__).resolve().parent
index=json.loads((OUT/'index.json').read_text());source=OUT/'editable.blend'
assert hashlib.sha256(source.read_bytes()).hexdigest()==index['sourceSha256']
bpy.ops.wm.open_mainfile(filepath=str(source));scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=16;scene.cycles.use_denoising=True;scene.render.resolution_x=800;scene.render.resolution_y=540;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX'
p=bpy.context.preferences.addons['cycles'].preferences;p.compute_device_type='OPTIX';p.get_devices()
for d in p.devices:d.use=d.type!='CPU'
scene.cycles.device='GPU';world=bpy.data.worlds.new('Actual source detail review environment');world.use_nodes=True;scene.world=world;background=world.node_tree.nodes.get('Background')
cam_data=bpy.data.cameras.new('DETAIL_REVIEW_CAMERA');cam=bpy.data.objects.new(cam_data.name,cam_data);scene.collection.objects.link(cam);scene.camera=cam;cam_data.lens=38;cam_data.clip_end=2000
ld=bpy.data.lights.new('DETAIL_REVIEW_KEY','AREA');lamp=bpy.data.objects.new(ld.name,ld);scene.collection.objects.link(lamp);ld.size=8
records=[]
for kind in ['both-bells','bell-close']:
 for mode in ['day','night']:
  night=mode=='night'
  for obj in bpy.data.objects:
   if obj.type=='MESH':obj.hide_render=not bool(obj.get('lifeStandalone'))or(kind=='bell-close'and obj.get('lifeStandalone')!='LIFE_DUET_LEFT')
  target=Vector((-50 if kind=='both-bells'else -55,190,6.2));cam.location=Vector((-50,173,11.5))if kind=='both-bells'else Vector((-51,183,8.5));cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();lamp.location=target+Vector((2,-4,6));lamp.rotation_euler=(target-lamp.location).to_track_quat('-Z','Y').to_euler();ld.energy=1500 if night else 2100;ld.color=(1,.73,.44)if night else(1,.91,.78);background.inputs['Color'].default_value=(.07,.10,.17,1)if night else(.4,.45,.51,1);background.inputs['Strength'].default_value=.45 if night else .8
  destination=OUT/(kind+'-'+mode+'.png');scene.render.filepath=str(destination);bpy.ops.render.render(write_still=True);records.append({'path':str(destination.relative_to(OUT)),'sha256':hashlib.sha256(destination.read_bytes()).hexdigest(),'sourceSha256':index['sourceSha256'],'actualBlenderRender':True,'kind':kind,'phase':mode,'context':'Actual isolated authored bell geometry; review fill, not live game capture or park context.'})
(OUT/'detail-renders.json').write_text(json.dumps(records,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
