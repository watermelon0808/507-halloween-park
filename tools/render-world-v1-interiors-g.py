"""Actual runtime GLBs rendered in Blender with documented review illumination."""
from pathlib import Path
import bpy,sys,json,math,argparse,hashlib,time
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/interiors-g';P=argparse.ArgumentParser();P.add_argument('--gpu',action='store_true');P.add_argument('--samples',type=int,default=12);P.add_argument('--ids',nargs='+');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
read=lambda p:json.loads(Path(p).read_text(encoding='utf-8'));l=read(OUT/'layout.json');w=read(ROOT/'assets/world-v1/world.json');patches=read(OUT/'patches.json');records=read(OUT/'render-index.json')if(OUT/'render-index.json').exists()else[]
def sha(p):
 with Path(p).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
assert sha(ROOT/l['source'])==l['sourceSha256']
ids=args.ids or['entrance-costume-atelier','sky-observatory','ocean-crown-hall','underground-alloy-gallery','forest-antler-palace','academy-west-reading','ancient-paper','anime-hanging-guild']
def artfile(r):
 patch=next((p for p in patches if p['oldAssetId']==r['assetId']),None)
 if patch:return ROOT/patch['runtime']
 if r['assetId']=='lake-life-g':return ROOT/read(ROOT/'assets/production/world-v1/lake-life-g-02/layout.json')['runtime']
 return ROOT/next(a for a in w['assets']if a['id']==r['assetId'])['url'].lstrip('/')
for id in ids:
 r=next(r for r in l['rooms']if r['id']==id);bpy.ops.wm.read_factory_settings(use_empty=True);base=artfile(r);pack=next(p for p in l['packs']if p['regionId']==r['regionId']);bpy.ops.import_scene.gltf(filepath=str(base));bpy.ops.import_scene.gltf(filepath=str(ROOT/pack['runtime']));s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.samples=args.samples;s.cycles.use_denoising=True;s.cycles.max_bounces=4;s.cycles.diffuse_bounces=2;s.cycles.glossy_bounces=2;s.cycles.transmission_bounces=3;s.render.resolution_x=960;s.render.resolution_y=640;s.render.resolution_percentage=100;s.render.image_settings.file_format='PNG';s.view_settings.view_transform='AgX'
 if args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for device in prefs.devices:device.use=device.type!='CPU'
  s.cycles.device='GPU'
 origin=Vector(r['centerNative']);rotation=Matrix.Rotation(r['yawNative'],3,'Z');target=Vector((r['console']['x'],-r['console']['z'],r['console']['y']+1.25));camera_data=bpy.data.cameras.new('G_ACTUAL_ASSET_REVIEW_CAMERA');camera=bpy.data.objects.new(camera_data.name,camera_data);s.collection.objects.link(camera);s.camera=camera;camera_data.clip_start=.08;camera_data.clip_end=1200;camera_data.lens=24
 local=(-min(3,r['width']*.22),-min(5,r['depth']*.35),2.5);camera.location=origin+rotation@Vector(local);camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler()
 world=bpy.data.worlds.new('Documented review sky');world.use_nodes=True;s.world=world;background=world.node_tree.nodes['Background'];sun_data=bpy.data.lights.new('G_REVIEW_SUN','SUN');sun=bpy.data.objects.new(sun_data.name,sun_data);s.collection.objects.link(sun);sun.rotation_euler=(.6,-.4,-.8);sun_data.angle=.15
 fill_data=bpy.data.lights.new('G_REVIEW_INTERIOR_SOFTBOX','AREA');fill=bpy.data.objects.new(fill_data.name,fill_data);s.collection.objects.link(fill);fill.location=origin+rotation@Vector((0,-1,min(4,r['height']-.4)));fill.rotation_euler=(target-fill.location).to_track_quat('-Z','Y').to_euler();fill_data.size=4
 # Use the actual imported meshes; templates/reward tokens are not placed as
 # scenery, and distant unrelated models do not consume the review window.
 meshes=[o for o in list(bpy.data.objects)if o.type=='MESH'];baseline={}
 for o in meshes:
  bounds=[o.matrix_world@Vector(v)for v in o.bound_box];lo=[min(v[i]for v in bounds)for i in range(3)];hi=[max(v[i]for v in bounds)for i in range(3)];near=lo[0]<origin.x+r['width']/2+20 and hi[0]>origin.x-r['width']/2-20 and lo[1]<origin.y+r['depth']/2+20 and hi[1]>origin.y-r['depth']/2-20 and lo[2]<origin.z+max(r['height'],10)+15 and hi[2]>origin.z-15;ancestors=[];p=o
  while p:ancestors.append(p.name);p=p.parent
  template=any(any(key in name for key in['CARRY_TEMPLATE','_HELD','_RESULT','_WARNING'])for name in ancestors);baseline[o]=not near or template
 for mode in['day','night']:
  night=mode=='night';background.inputs['Color'].default_value=(.025,.04,.09,1)if night else(.32,.44,.62,1);background.inputs['Strength'].default_value=.15 if night else .55;sun_data.energy=.07 if night else 1.8;sun_data.color=(.48,.64,1)if night else(1,.85,.69);fill_data.energy=650 if night else 220;fill_data.color=(1,.69,.41)if r['regionId']in['common','ancient','underground']else(.65,.76,1)if r['regionId']in['academy','sky','anime']else(.62,1,.84)
  for o in meshes:
   phase='shared';p=o
   while p:
    if '_NIGHT'in p.name:phase='night';break
    if '_DAY'in p.name:phase='day';break
    p=p.parent
   o.hide_render=baseline[o]or phase==('day'if night else'night')
  output=OUT/'renders'/(id+'-'+mode+'.png');output.parent.mkdir(exist_ok=True);s.render.filepath=str(output);started=time.time();bpy.ops.render.render(write_still=True);record={'roomId':id,'regionId':r['regionId'],'mode':mode,'path':output.relative_to(ROOT).as_posix(),'sha256':sha(output),'propsSource':l['source'],'propsSourceSha256':l['sourceSha256'],'propsRuntime':pack['runtime'],'propsRuntimeSha256':pack['runtimeSha256'],'architectureRuntime':base.relative_to(ROOT).as_posix(),'architectureRuntimeSha256':sha(base),'actualBlenderRender':True,'actualRuntimeGeometry':True,'userApproved':False,'scope':'Exact staged runtime GLBs imported into Blender. Review sky/softbox illumination; this is not a game/browser frame, NPC integration or visual approval.','renderSeconds':round(time.time()-started,3)};records=[v for v in records if not(v['roomId']==id and v['mode']==mode)]+[record];(OUT/'render-index.json').write_text(json.dumps(records,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print('G_ACTUAL_RENDER',id,mode,record['renderSeconds'],flush=True)
print('G_RENDER_BATCH_COMPLETE',len(ids)*2,flush=True)
