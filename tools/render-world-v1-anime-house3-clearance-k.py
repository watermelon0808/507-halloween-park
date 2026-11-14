"""Authorized-window source review only: --render --gpu --max-seconds 15.

Never changes the saved source or runtime. Review lights/camera stay in memory.
"""
from pathlib import Path
import argparse,hashlib,json,math,sys,time
import bpy
from mathutils import Matrix,Vector
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/interior-fixes-k/anime-house3-01'
P=argparse.ArgumentParser();P.add_argument('--render',action='store_true');P.add_argument('--gpu',action='store_true');P.add_argument('--max-seconds',type=float,default=15);P.add_argument('--samples',type=int,default=8);P.add_argument('--views',default='opening-down-day,stairs-close-day');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
if not args.render:print('Check-only: pass --render only in an explicitly authorized GPU window.');raise SystemExit(0)
START=time.monotonic();sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest();layout=json.loads((OUT/'layout.json').read_text(encoding='utf8'));assert sha(ROOT/layout['source'])==layout['sourceSha256']
bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']));scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=args.samples;scene.cycles.use_denoising=True;scene.render.resolution_x=960;scene.render.resolution_y=640;scene.render.resolution_percentage=100;scene.render.use_persistent_data=True
if args.gpu:
 pref=bpy.context.preferences.addons['cycles'].preferences;pref.compute_device_type='OPTIX';pref.get_devices()
 for device in pref.devices:device.use=device.type!='CPU'
 scene.cycles.device='GPU'
for o in bpy.data.objects:
 if o.type=='MESH':
  if o.get('gRuntimeExclude'):o.hide_render=True
  elif o.get('gRuntimeOnly'):o.hide_render=False
 chain=[];p=o
 while p:chain.append(p.name);p=p.parent
 if any(any(tag in name for tag in ['_CARRY_TEMPLATE','_RESULT','_GUIDANCE','_HELD','_WARNING'])for name in chain):o.hide_render=True
world=bpy.data.worlds.new('K room source review daylight');world.use_nodes=True;world.node_tree.nodes['Background'].inputs['Color'].default_value=(.40,.49,.61,1);world.node_tree.nodes['Background'].inputs['Strength'].default_value=.55;scene.world=world
origin=Vector(layout['room']['centerNative'])
for name,p,energy,size in [('ground',(3,-2,3.0),850,5),('gallery',(4,-1,6.8),1000,5)]:
 data=bpy.data.lights.new('K_REVIEW_ONLY_'+name,'AREA');data.energy=energy;data.shape='DISK';data.size=size;obj=bpy.data.objects.new(data.name,data);scene.collection.objects.link(obj);obj.location=origin+Vector(p);obj.rotation_euler=(0,0,0)
data=bpy.data.cameras.new('K actual source review camera');camera=bpy.data.objects.new(data.name,data);scene.collection.objects.link(camera);scene.camera=camera
views=[('opening-down-day',(6.6,-2.5,6.8),(2.1,1.15,3.3),24),('stairs-close-day',(4.7,-4.8,1.8),(9.95,.5,2.6),23),('stairs-close-review-fill-v2',(4.7,-4.8,1.8),(9.95,.5,2.6),23)]
for view,p,target,lens in views:
 if view not in args.views.split(','):continue
 if time.monotonic()-START>args.max_seconds:print('K_RENDER_BUDGET_STOP',flush=True);break
 if 'review-fill'in view:
  for name,lightPosition,focus,energy,size in [('stair-low',(8,-3.5,2.7),(10,.6,1.8),700,3),('stair-turn',(10,2.3,3.3),(10,.6,2.8),500,2)]:
   light=bpy.data.lights.new('K_REVIEW_FILL_ONLY_'+name,'AREA');light.energy=energy;light.shape='DISK';light.size=size;obj=bpy.data.objects.new(light.name,light);scene.collection.objects.link(obj);obj.location=origin+Vector(lightPosition);obj.rotation_euler=(Vector(focus)-Vector(lightPosition)).to_track_quat('-Z','Y').to_euler()
 camera.location=origin+Vector(p);focus=origin+Vector(target);camera.rotation_euler=(focus-camera.location).to_track_quat('-Z','Y').to_euler();data.lens=lens
 file=OUT/(view+'.png');scene.render.filepath=str(file);bpy.ops.render.render(write_still=True)
 records=[r for r in layout.get('rendered',[])if r['view']!=view];records.append({'view':view,'file':file.relative_to(ROOT).as_posix(),'sha256':sha(file),'sourceSha256':layout['sourceSha256'],'actualBlenderRender':True,'reviewFillOnly':'review-fill'in view,'runtimeLightingAccepted':False,'scope':'Actual room source and new atrium/guard geometry; in-memory review lights only, not runtime/native approval'});layout['rendered']=records
 (OUT/'layout.json').write_text(json.dumps(layout,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
 patch=json.loads((OUT/'migration-patch.json').read_text(encoding='utf8'));patch['newAsset']=layout;(OUT/'migration-patch.json').write_text(json.dumps(patch,ensure_ascii=False,indent=2)+'\n',encoding='utf8');print('K_SOURCE_VIEW',view,time.monotonic()-START,flush=True)
assert sha(ROOT/layout['source'])==layout['sourceSha256']
