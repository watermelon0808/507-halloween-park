"""Actual H named-NPC source reviews, without modifying saved models."""
from pathlib import Path
import bpy,argparse,json,sys,hashlib
from time import monotonic
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1]
P=argparse.ArgumentParser();P.add_argument('--batches',required=True);P.add_argument('--gpu',action='store_true');P.add_argument('--characters',default='');P.add_argument('--views',default='front,back,side,face,gesture');P.add_argument('--samples',type=int,default=16);P.add_argument('--width',type=int,default=896);P.add_argument('--max-seconds',type=float,default=0);P.add_argument('--resume',action='store_true');P.add_argument('--current-only',action='store_true');P.add_argument('--stop-file',default='');args=P.parse_args(sys.argv[sys.argv.index('--')+1:])
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
started=monotonic();expired=False
current=json.loads((ROOT/'assets/production/world-v1/cast-detail-h/forest-index.json').read_text(encoding='utf-8'))if args.current_only else None
def save_index(folder,layout,records):
 previous=json.loads((folder/'render-index.json').read_text())['records']if(folder/'render-index.json').exists()else[];keys={(r['id'],r['view'])for r in records};merged=[r for r in previous if(r['id'],r['view'])not in keys and r['sourceSha256']==layout['sourceSha256']]+records
 (folder/'render-index.json').write_text(json.dumps({'scope':'Actual H source views; not integrated game or accepted original likeness.','records':merged},indent=2)+'\n',encoding='utf-8')
for batch in args.batches.split(','):
 if expired:break
 folder=ROOT/'assets/production/world-v1/cast-detail-h'/batch;layout=json.loads((folder/'layout.json').read_text(encoding='utf-8'));source=ROOT/layout['source'];assert sha(source)==layout['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(source));scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=args.samples;scene.cycles.use_denoising=True;scene.render.resolution_x=args.width;scene.render.resolution_y=round(args.width*1024/896);scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX';scene.render.use_persistent_data=True;scene.cycles.device='CPU'
 if args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for d in prefs.devices:d.use=d.type!='CPU'
  scene.cycles.device='GPU'
 for o in bpy.data.objects:
  if o.type in['MESH','LIGHT']:o.hide_render=True
 world=bpy.data.worlds.new('H neutral named source audit');world.use_nodes=True;world.node_tree.nodes['Background'].inputs['Color'].default_value=(.26,.32,.37,1);world.node_tree.nodes['Background'].inputs['Strength'].default_value=.60;scene.world=world
 camera=bpy.data.cameras.new('H named source camera');cam=bpy.data.objects.new(camera.name,camera);scene.collection.objects.link(cam);camera.type='ORTHO';scene.camera=cam
 for name,power,pos,size in[('key',420,(2,3,4),3),('fill',280,(-2,1,2),3),('rim',490,(1,-3,3),2.5)]:
  light=bpy.data.lights.new('H '+name,'AREA');obj=bpy.data.objects.new(light.name,light);scene.collection.objects.link(obj);light.energy=power;light.size=size;obj.location=pos;obj.rotation_euler=(Vector((0,0,1))-obj.location).to_track_quat('-Z','Y').to_euler()
 floor=bpy.data.materials.new('H neutral floor');floor.diffuse_color=(.14,.17,.18,1);bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.02));bpy.context.object.data.materials.append(floor);records=[]
 for row in layout['characters']:
  if expired:break
  if current and row['id']not in next((b['characterIds']for b in current['batches']if b.get('assetId',b['id'])==layout['id']or b['id']==batch),[]):continue
  if args.characters and row['id']not in args.characters.split(','):continue
  root=bpy.data.objects[row['characterRoot']];rig=bpy.data.objects[row['rig']]
  for o in root.children_recursive:
   if o.type=='MESH':o.hide_render=False
  for t in rig.animation_data.nla_tracks:t.mute=True
  rig.animation_data.action=bpy.data.actions[row['clips']['idle']];scene.frame_set(0);bpy.context.view_layer.update();h=row['height'];head=bpy.data.objects[row['headSocket']].matrix_world.translation;near={'noface':.90,'hagrid':1.05,'nyanko':.56,'yubaba':1.24,'zeniba':1.24,'boh':1.08,'oshira':1.10,'totoro':.95,'totoro-small':.40,'jiji':.40,'kodama':.50,'kamaji':.46,'catbus':1.20,'forest-spirit':.65,'yakul':.55,'haku':.80,'river-spirit':.90,'turnip-head':.56,'calcifer':.70}.get(row['id'],max(.32,h*.30));bounds=row.get('boundsNative');center=Vector((0,0,h*.51));scale=h*1.17;distance=h*3
  if row['id']=='noface':head=Vector((0,.32,1.845))
  if row['id']=='nyanko':near=.68
  if bounds:
   lo,hi=Vector(bounds['min']),Vector(bounds['max']);center=(lo+hi)/2;span=hi-lo;scale=max(h*1.17,span.x*1.35,span.y*1.30);distance=max(distance,max(span)*3)
  views=[('front',tuple(center+Vector((0,distance,h*.34))),scale,center,0),('back',tuple(center+Vector((0,-distance,h*.34))),scale,center,0),('side',tuple(center+Vector((distance,0,h*.34))),scale,center,0),('face',tuple(head+Vector((.12,h*2,.015))),near,head,0)]
  semantic='offer'if row['id']=='noface'else'interact'if row['id']in['hagrid','nyanko']else'greet';action=bpy.data.actions[row['clips'][semantic]];time={'noface':1.3,'hagrid':1.5,'nyanko':1.0}.get(row['id'],1.05);views.append((semantic,tuple(center+Vector((distance*.6,distance,h*.19))),scale,center,time))
  if'gesture-back'in args.views.split(','):views.append((semantic+'-back',tuple(center+Vector((distance*.25,-distance,h*.19))),scale,center,time))
  requested=args.views.split(',')
  def view_priority(v):
   key='gesture-back'if v[4]and v[0].endswith('-back')else'gesture'if v[4]else v[0]
   return requested.index(key)if key in requested else len(requested)
  views.sort(key=view_priority)
  for view,position,scale,target,time in views:
   if view not in args.views.split(',')and not(time and'gesture'in args.views.split(','))and not(time and view.endswith('-back')and'gesture-back'in args.views.split(',')):continue
   # Finish each actual image naturally and yield at the next image boundary.
   # This gives other model/browser jobs a bounded GPU window without a kill.
   if(args.max_seconds and monotonic()-started>=args.max_seconds)or(args.stop_file and Path(args.stop_file).exists()):expired=True;break
   if args.resume:
    old=json.loads((folder/'render-index.json').read_text())['records']if(folder/'render-index.json').exists()else[];cached=next((r for r in old if r['id']==row['id']and r['view']==view and r['sourceSha256']==layout['sourceSha256']and r.get('samples')==args.samples and r.get('width')==args.width),None)
    if cached and(ROOT/cached['path']).exists()and sha(ROOT/cached['path'])==cached['sha256']:continue
   rig.animation_data.action=action if time else bpy.data.actions[row['clips']['idle']];scene.frame_set(round(time*30));bpy.context.view_layer.update()
   # Show the real separate held template at its unchanged native socket in
   # the semantic hand pose. No substitute gesture or instant effect is used.
   if time and row.get('handSocket')and row.get('props'):
    prop=bpy.data.objects[next(iter(row['props'].values()))['root']];prop.matrix_world=bpy.data.objects[row['handSocket']].matrix_world.copy()
    for obj in[prop,*prop.children_recursive]:obj.hide_render=False
   elif time and row['id']=='nyanko':
    prop=bpy.data.objects[row['props']['treat']['root']];prop.matrix_world=bpy.data.objects[row['mouthSocket']].matrix_world.copy();prop.location+=Vector((0,.060,-.045))
    for obj in[prop,*prop.children_recursive]:obj.hide_render=False
   cam.location=position;cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();camera.ortho_scale=scale;out=folder/(row['id']+'-'+view+'.png');scene.render.filepath=str(out);bpy.ops.render.render(write_still=True);records.append({'id':row['id'],'view':view,'path':out.relative_to(ROOT).as_posix(),'sha256':sha(out),'sourceSha256':layout['sourceSha256'],'actualBlenderRender':True,'nativeClip':semantic if time else'idle','nativeTimeSeconds':time,'samples':args.samples,'width':scene.render.resolution_x,'height':scene.render.resolution_y,'device':'GPU'if args.gpu else'CPU','reviewLevel':'CPU low-sample geometry preview'if args.samples<16 else'Full source audit view'});save_index(folder,layout,records)
  for o in root.children_recursive:
   if o.type=='MESH':o.hide_render=True
 save_index(folder,layout,records)
 print('H_SOURCE_RENDER_WINDOW',batch,'newImages',len(records),'yieldedAtNaturalImageBoundary',expired,flush=True)
