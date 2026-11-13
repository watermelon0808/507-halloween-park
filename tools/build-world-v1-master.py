"""Assemble immutable new sources; optional rendering is explicitly opt-in.

Blender -b --python tools/build-world-v1-master.py --
Blender -b --python tools/build-world-v1-master.py -- --render --gpu --views entrance,overview
"""
from pathlib import Path
import bpy,math,json,hashlib,argparse,sys
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/master';OUT.mkdir(parents=True,exist_ok=True)
parser=argparse.ArgumentParser();parser.add_argument('--render',action='store_true');parser.add_argument('--gpu',action='store_true');parser.add_argument('--views',default='entrance,park-lake,overview,sky,forest,ocean,underground,academy,ancient,anime');parser.add_argument('--samples',type=int,default=96);parser.add_argument('--width',type=int,default=1920)
args=parser.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
bpy.ops.wm.read_factory_settings(use_empty=True);scene=bpy.context.scene;scene.name='W1_DAY';sources=[];all_lights=[]
def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def append(path,names):
    path=Path(path)
    if not path.is_file():raise FileNotFoundError(path)
    before=sha(path)
    print('WORLD_V1_APPENDING '+str(path),flush=True)
    with bpy.data.libraries.load(str(path),link=False)as(a,b):
        wanted=names if isinstance(names,list)else[names]
        if not set(wanted)<=set(a.collections):raise RuntimeError('Missing source collection '+str(wanted))
        b.collections=wanted
    for c in b.collections:scene.collection.children.link(c)
    print('WORLD_V1_APPENDED '+str(path),flush=True)
    sources.append({'path':path.relative_to(ROOT).as_posix(),'sha256':before,'collections':[c.name for c in b.collections]});return b.collections
terrain=ROOT/'assets/production/world-v1/terrain/editable-visual-v2.blend'
if not terrain.exists():terrain=ROOT/'assets/production/world-v1/terrain/editable.blend'
with bpy.data.libraries.load(str(terrain),link=False)as(a,b):terrain_names=[n for n in a.collections if n.startswith('WORLD_V1_TERRAIN_')]
append(terrain,terrain_names)
landscape=ROOT/'assets/production/world-v1/landscape/editable.blend'
if landscape.exists():append(landscape,'WORLD_V1_PUBLIC_LANDSCAPE')
for id in['common','sky','forest','ocean','underground','academy','ancient','anime']:
    folder=ROOT/'assets/production/world-v1/regions'/id;append(folder/'editable.blend','ASSET_W1_REGION_'+id.upper());layout=json.loads((folder/'layout.json').read_text(encoding='utf-8'));all_lights.extend(layout['lightMarkers'])
append(ROOT/'assets/production/world-v1/common/rides-editable.blend','ASSET_W1_RIDES')
# Preserve region-specific actual material graphs and tints. A shared semantic
# key alone is deliberately insufficient evidence for merging two materials.
for image in bpy.data.images:
    if image.source=='FILE':
        if not image.packed_file and not Path(bpy.path.abspath(image.filepath)).is_file():raise FileNotFoundError(image.filepath)
        if not image.packed_file:image.pack()

views={
 'entrance':((0,-24,7.1),(0,75,9),25),
 'park-lake':((117,174,13),(0,325,13),30),
 'overview':((650,-560,680),(0,430,4),32),
 'sky':((70,774,111),(100,870,117),28),
 'forest':((-258,313,12.5),(-333,398,20),28),
 'ocean':((339,47,-32),(350,117,-24),26),
 'underground':((-273,541,-44),(-220,624,-38),27),
 'academy':((-130,636,15),(-130,728,25),28),
 'ancient':((295,345,8),(320,378,10),28),
 'anime':((226,649,8),(195,714,13),26),
}
for id,(pos,target,lens)in views.items():
    data=bpy.data.cameras.new('W1_CAM_'+id);obj=bpy.data.objects.new(data.name,data);scene.collection.objects.link(obj);obj.location=pos;obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler();data.lens=lens;data.clip_start=.05;data.clip_end=4000
scene.camera=bpy.data.objects['W1_CAM_entrance']
lighting=bpy.data.collections.new('W1_PREVIEW_LIGHTING');scene.collection.children.link(lighting)
def light(name,kind,p,color,energy,size=1,target=None):
    data=bpy.data.lights.new(name,kind);data.energy=energy;data.color=color
    if kind=='AREA':data.shape='DISK';data.size=size
    if kind=='POINT':data.shadow_soft_size=size
    obj=bpy.data.objects.new(name,data);lighting.objects.link(obj);obj.location=p
    if target is not None:obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
    return obj
sun=light('W1_PREVIEW_SUN','SUN',(0,0,1000),(1,.88,.74),2.4);sun.rotation_euler=(math.radians(27),math.radians(-22),math.radians(-28));sun.data.angle=math.radians(2.5)
moon=light('W1_PREVIEW_MOON','SUN',(0,0,1000),(.39,.51,1),.22);moon.rotation_euler=(math.radians(20),math.radians(30),math.radians(110))
practicals=[]
for i,m in enumerate(all_lights):
    if i>=72:break
    p=m.get('native')
    if p is None:
        a=m.get('position');p=[a['x'],-a['z'],a['y']]if a else None
    if p:practicals.append(light('W1_PREVIEW_practical_'+str(i),'POINT',p,(1,.59,.28),85,.30))
light('W1_PREVIEW_city_air_fill','AREA',(350,90,-10),(.32,.57,.64),1900,64,(350,100,-38))
light('W1_PREVIEW_foundry_worklight','AREA',(-212,611,-23),(1,.38,.15),1700,22,(-217,618,-48))
light('W1_PREVIEW_cave_read_fill','AREA',(-322,575,-22),(.23,.45,.56),950,30,(-290,575,-50))
world=bpy.data.worlds.new('W1_WORLD_DAY_NIGHT');world.use_nodes=True;scene.world=world;n=world.node_tree.nodes;l=world.node_tree.links;n.clear();out=n.new('ShaderNodeOutputWorld');background=n.new('ShaderNodeBackground');l.new(background.outputs[0],out.inputs[0]);hdr=ROOT/'assets/production/entrance-lake-v2/textures/overcast-sky-2k.hdr'
if hdr.exists():
    image=bpy.data.images.load(str(hdr),check_existing=True);image.pack();env=n.new('ShaderNodeTexEnvironment');env.image=image;tex=n.new('ShaderNodeTexCoord');l.new(tex.outputs['Generated'],env.inputs['Vector']);l.new(env.outputs['Color'],background.inputs['Color'])
else:background.inputs['Color'].default_value=(.28,.38,.53,1)
scene.render.engine='CYCLES';scene.cycles.samples=args.samples;scene.cycles.use_denoising=True;scene.cycles.device='CPU';scene.render.resolution_x=args.width;scene.render.resolution_y=round(args.width*9/16);scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.render.film_transparent=False
scene.view_settings.view_transform='AgX';scene.view_settings.exposure=0
if args.gpu:
    prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
    for d in prefs.devices:d.use=d.type=='OPTIX'
    if not any(d.use for d in prefs.devices):raise RuntimeError('Requested OPTIX GPU unavailable')
    scene.cycles.device='GPU'
scene.frame_start=1;scene.frame_end=2161;scene.render.fps=24;scene.frame_set(1)
def mood(night):
    scene.name='W1_NIGHT'if night else'W1_DAY';background.inputs['Strength'].default_value=.055 if night else .60;sun.data.energy=.02 if night else 2.4;moon.data.energy=.22 if night else 0
    for p in practicals:p.data.energy=85 if night else 12
    for m in bpy.data.materials:
        if m.use_nodes and m.get('e2_emission'):
            bs=m.node_tree.nodes.get('Principled BSDF')
            if bs:bs.inputs['Emission Strength'].default_value=1.8 if night else .14
mood(False);target=OUT/'world-v1.blend'
if target.exists():
    archive=OUT/'history';archive.mkdir(exist_ok=True);copy=archive/(sha(target)+'-world-v1.blend')
    if not copy.exists():import shutil;shutil.copy2(target,copy)
bpy.ops.wm.save_as_mainfile(filepath=str(target))
report={'status':'assembled-source; not user-art-approved; rendering only with --render','source':target.relative_to(ROOT).as_posix(),'sha256':sha(target),'inputs':sources,'views':{id:{'camera':'W1_CAM_'+id,'positionNative':list(v[0]),'targetNative':list(v[1]),'lens':v[2]}for id,v in views.items()},'rendered':[],'previewLightingOnly':True,'gameSourceModified':False,'note':'Offline Blender assembly, not a current game screenshot; same camera used for each day/night pair.'}
if args.render:
    for id in args.views.split(','):
        if id not in views:raise ValueError(id)
        scene.camera=bpy.data.objects['W1_CAM_'+id]
        for night in[False,True]:
            mood(night);file=OUT/(id+('-night.png'if night else'-day.png'));scene.render.filepath=str(file);bpy.ops.render.render(write_still=True);report['rendered'].append({'view':id,'night':night,'path':file.relative_to(ROOT).as_posix(),'sha256':sha(file)})
for entry in sources:
    if sha(ROOT/entry['path'])!=entry['sha256']:raise RuntimeError('Source changed during assembly '+entry['path'])
(OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');print('WORLD_V1_MASTER_READY '+str(target),flush=True)
