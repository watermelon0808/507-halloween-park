from pathlib import Path
import bpy,json,hashlib,argparse,sys,time,math
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1];p=argparse.ArgumentParser();p.add_argument('--revision',default='03');p.add_argument('--max-seconds',type=float,default=110);p.add_argument('--only',default='');args=p.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[]);OUT=ROOT/('assets/production/world-v1/sky-world-H-'+args.revision);l=json.loads((OUT/'layout.json').read_text(encoding='utf8'));sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest();assert sha(ROOT/l['source'])==l['sourceSha256'];start=time.monotonic();bpy.ops.wm.open_mainfile(filepath=str(ROOT/l['source']));s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.samples=24;s.cycles.use_denoising=True;s.render.resolution_x=1120;s.render.resolution_y=760;s.render.resolution_percentage=100;s.render.image_settings.file_format='PNG';s.view_settings.view_transform='AgX';s.view_settings.look='AgX - Medium High Contrast';s.view_settings.exposure=0;s.render.use_persistent_data=True
prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
for d in prefs.devices:d.use=d.type!='CPU'
s.cycles.device='GPU'
# Original region is visible context, not an extra old island: this GLB contains
# the course arches/airship only. No terrain-structures or G distant disk imported.
bpy.ops.import_scene.gltf(filepath=str(ROOT/'assets/world-v1/regions/sky.glb'))
world=bpy.data.worlds.new('H actual day night source world');world.use_nodes=True;s.world=world;bg=world.node_tree.nodes.get('Background')
def light(name,kind,loc,energy,color,size=0,target=(100,820,80)):
 d=bpy.data.lights.new(name,kind);d.energy=energy;d.color=color
 if kind=='AREA':d.shape='DISK';d.size=size
 if kind=='SUN':d.angle=.12
 o=bpy.data.objects.new(name,d);s.collection.objects.link(o);o.location=loc;o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler();return o
sun=light('H moon or sun','SUN',(-250,600,400),2,(1,.89,.77));fill=light('H broad physical underside bounce','AREA',(100,620,20),80000,(.44,.60,.85),180);rim=light('H broad side sky bounce','AREA',(-100,900,170),180000,(.60,.72,1),160)
cd=bpy.data.cameras.new('H same-view source camera');cam=bpy.data.objects.new(cd.name,cd);s.collection.objects.link(cam);s.camera=cam;cd.clip_start=.1;cd.clip_end=4000
views={'far':((100,315,24),(100,820,103),38),'ground':((100,815,102),(-25,800,119),24),'gate':((98,807,102),(120,843,121),23),'close':((-89,750,120),(-21,820,128),35),'under':((-106,575,43),(90,820,79),36)}
if int(args.revision)>=7:views['gate']=((98,724,102),(120,760,121),23)
if int(args.revision)>=8:views['gate']=((120,703,108),(120,760,126),23)
phase_roots=[o for o in s.objects if o.name=='H_ISLAND_NIGHT'or'NIGHT_ROOT'in o.name]
emissions={mat.name:mat.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value for mat in bpy.data.materials if mat.use_nodes and mat.node_tree.nodes.get('Principled BSDF')}
index_path=OUT/'render-index.json'
records=[]
if index_path.exists():
 previous=json.loads(index_path.read_text(encoding='utf8'))
 records=[r for r in previous.get('records',[])if r.get('sourceSha256')==l['sourceSha256']]
rendered=0
for view,night in[('far',True),('ground',True),('far',False),('ground',False),('gate',True),('gate',False),('close',True),('close',False),('under',True),('under',False)]:
 if args.only and view+('-night'if night else'-day')not in args.only.split(','):continue
 if time.monotonic()-start>=args.max_seconds:break
 bg.inputs['Color'].default_value=(.016,.024,.055,1)if night else(.36,.44,.54,1);bg.inputs['Strength'].default_value=.18 if night else .55;sun.data.energy=.55 if night else 2.4;sun.data.color=(.51,.65,.90)if night else(1,.89,.77);fill.data.energy=60000 if night else 18000;rim.data.energy=150000 if night else 70000
 for root in phase_roots:
  for o in[root,*root.children_recursive]:o.hide_render=not night
 for mat in bpy.data.materials:
  if not mat.use_nodes:continue
  bs=mat.node_tree.nodes.get('Principled BSDF')
  if bs and emissions.get(mat.name,0)>0:bs.inputs['Emission Strength'].default_value=min(3.0,emissions[mat.name])if night else min(.12,emissions[mat.name])
 pos,target,lens=views[view];cam.location=pos;cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler();cd.lens=lens;name=view+('-night'if night else'-day');path=OUT/(name+'.png');s.render.filepath=str(path);bpy.ops.render.render(write_still=True);records=[r for r in records if r['view']!=name];records.append({'view':name,'path':path.relative_to(ROOT).as_posix(),'sha256':sha(path),'sourceSha256':l['sourceSha256'],'cameraNative':list(pos),'targetNative':list(target),'lens':lens,'actualBlenderRender':True});rendered+=1;index_path.write_text(json.dumps({'scope':'Actual H Blender source with original sky course context; no old disk or old distant terrain. Preview lights are not exported. Runtime integration and art acceptance pending.','records':records},ensure_ascii=False,indent=2)+'\n',encoding='utf8')
assert sha(ROOT/l['source'])==l['sourceSha256'];print('H_GPU_NATURAL_EXIT',time.monotonic()-start,rendered,flush=True)
