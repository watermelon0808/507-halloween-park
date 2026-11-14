"""Original moss-antler companion and physical forest activity templates.

Writes only the new forest-adventure-f production directory. Native Blender
X,N,H becomes game X,H,-N at export. No core scene/runtime files are changed.
"""
from pathlib import Path
import argparse,bpy,bmesh,datetime,hashlib,json,math,sys
import numpy as np
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/forest-adventure-f';OUT.mkdir(parents=True,exist_ok=True)
P=argparse.ArgumentParser();P.add_argument('--render-only',action='store_true');P.add_argument('--export-only',action='store_true');P.add_argument('--gpu',action='store_true');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
TAU=math.tau;PARTS=[]
def write(p,d):Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def empty(name):o=bpy.data.objects.new(name,None);bpy.context.scene.collection.objects.link(o);return o
def uv(obj):
 if not obj.data.uv_layers:obj.data.uv_layers.new(name='UVMap')
 for p in obj.data.polygons:
  for i in p.loop_indices:
   co=obj.data.vertices[obj.data.loops[i].vertex_index].co;obj.data.uv_layers.active.data[i].uv=(co.x*1.35+co.y*.31,co.z*1.4+co.y*.25)
def finish(obj,name,mat,parent,bone=None):
 obj.name=name;obj.data.materials.clear();obj.data.materials.append(mat);obj.parent=parent;obj['authoring']='Blender';obj['visual_approval']='under-review'
 for p in obj.data.polygons:p.use_smooth=True
 uv(obj)
 if bone:
  mod=obj.modifiers.new('Mossling skeletal deformation','ARMATURE');mod.object=RIG;vg=obj.vertex_groups.new(name=bone);vg.add(list(range(len(obj.data.vertices))),1,'REPLACE')
 PARTS.append(obj);return obj
def ellipsoid(name,p,r,mat,parent,bone=None,segments=28,rings=16):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=segments,ring_count=rings,location=p);o=bpy.context.object;o.scale=r;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 # Rest coordinates stay inside the skin so the bone origins do not double.
 data=o.data;offset=o.location.copy()
 for v in data.vertices:v.co+=offset
 o.location=(0,0,0);return finish(o,name,mat,parent,bone)
def tube(name,points,radii,mat,parent,bone=None,sides=12):
 if isinstance(radii,(float,int)):radii=[radii]*len(points)
 ps=[Vector(p)for p in points];verts=[];faces=[]
 for i,p in enumerate(ps):
  axis=(ps[min(i+1,len(ps)-1)]-ps[max(0,i-1)]).normalized();ref=Vector((0,0,1))if abs(axis.z)<.95 else Vector((0,1,0));a=axis.cross(ref).normalized();b=axis.cross(a).normalized()
  for j in range(sides):verts.append(p+radii[i]*(a*math.cos(TAU*j/sides)+b*math.sin(TAU*j/sides)))
 for i in range(len(ps)-1):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(range(sides-1,-1,-1)),tuple((len(ps)-1)*sides+j for j in range(sides))]);data=bpy.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update();o=bpy.data.objects.new(name,data);bpy.context.scene.collection.objects.link(o);return finish(o,name,mat,parent,bone)
def paint(name,color,rough=.7,metal=0,emission=0):
 m=bpy.data.materials.new(name);m.use_nodes=True;n=m.node_tree.nodes;l=m.node_tree.links;bs=n.get('Principled BSDF');bs.inputs['Metallic'].default_value=metal;bs.inputs['Roughness'].default_value=rough
 size=256;u,v=np.meshgrid(np.arange(size)/size,np.arange(size)/size);grain=.96+.025*np.sin(u*TAU*29)*np.sin(v*TAU*23)+.018*np.cos((u+v)*TAU*13)
 def im(channel,pixels,noncolor=False):
  a=np.ones((size,size,4),np.float32);a[:,:,:3]=pixels;image=bpy.data.images.new(name+'-'+channel,width=size,height=size,alpha=True)
  if noncolor:image.colorspace_settings.name='Non-Color'
  image.pixels.foreach_set(a.ravel());image.file_format='PNG';image.filepath_raw=str(OUT/(name+'-'+channel+'.png'));image.save();image.pack();node=n.new('ShaderNodeTexImage');node.image=image;return node
 base=im('basecolor',np.stack([color[i]*grain for i in range(3)],axis=-1));l.new(base.outputs['Color'],bs.inputs['Base Color'])
 roughness=im('roughness',np.repeat((rough+.025*np.sin(u*TAU*7)*np.cos(v*TAU*9))[:,:,None],3,axis=2),True);l.new(roughness.outputs['Color'],bs.inputs['Roughness'])
 normal=im('normal',np.stack([.5+.018*np.sin(u*TAU*31),.5+.018*np.cos(v*TAU*37),np.ones_like(u)],axis=-1),True);nm=n.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=.32;l.new(normal.outputs['Color'],nm.inputs['Color']);l.new(nm.outputs['Normal'],bs.inputs['Normal'])
 if emission:bs.inputs['Emission Color'].default_value=(*color,1);bs.inputs['Emission Strength'].default_value=emission
 return m
def rig(root):
 global RIG
 data=bpy.data.armatures.new('MOSS_MOON_DEER_RIG');RIG=bpy.data.objects.new(data.name,data);bpy.context.scene.collection.objects.link(RIG);RIG.parent=root;bpy.context.view_layer.objects.active=RIG;RIG.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 def bone(name,h,t,parent=None):
  b=data.edit_bones.new(name);b.head=h;b.tail=t
  if parent:b.parent=data.edit_bones[parent]
 bone('Root',(0,0,0),(0,0,.2));bone('Spine',(0,-.2,.55),(0,.15,.80),'Root');bone('Head',(0,.35,.8),(0,.58,1.13),'Spine')
 for side,x in[('L',.29),('R',-.29)]:
  for end,y in[('Front',.31),('Back',-.34)]:
   bone(end+'Upper_'+side,(x,y,.58),(x,y,.31),'Spine');bone(end+'Lower_'+side,(x,y,.31),(x,y+.025,.085),end+'Upper_'+side);bone(end+'Paw_'+side,(x,y+.025,.085),(x,y+.14,.06),end+'Lower_'+side)
  bone('Ear_'+side,(x*.8,.49,1.18),(x*1.5,.48,1.35),'Head')
 bone('Tail',(0,-.49,.70),(0,-.82,.78),'Spine');bpy.ops.object.mode_set(mode='OBJECT');RIG.select_set(False)
def merge_runtime():
 # Source on disk retains individually named parts. Runtime joins by material
 # within each template; armature vertex groups and sockets remain intact.
 for rootname in ['FOREST_MOSSLING_CHARACTER_ROOT','FOREST_TRACKS_ROOT','FOREST_BERRY_PROP','FOREST_ROOT_DEN_ROOT','FOREST_LUMEN_VINE_ROOT']:
  root=bpy.data.objects[rootname];buckets={}
  for obj in list(root.children):
   if obj.type=='MESH':buckets.setdefault(obj.data.materials[0].name,[]).append(obj)
  for name,objects in buckets.items():
   bpy.ops.object.select_all(action='DESELECT')
   for obj in objects:obj.select_set(True)
   bpy.context.view_layer.objects.active=objects[0]
   if len(objects)>1:bpy.ops.object.join()
   bpy.context.object.name=rootname+'__'+name

def build():
 bpy.ops.wm.read_factory_settings(use_empty=True);root=empty('FOREST_MOSSLING_CHARACTER_ROOT');rig(root)
 moss=paint('FOREST_moss_velvet',(.19,.32,.19),.83);ivory=paint('FOREST_warm_cream',(.68,.62,.42),.76);wood=paint('FOREST_old_antler_bark',(.28,.18,.075),.86);dark=paint('FOREST_obsidian_eye',(.018,.023,.02),.18);gold=paint('FOREST_soft_pollen',(.72,.64,.27),.42,.1,.6);berry=paint('FOREST_moon_berry',(.42,.16,.30),.36);stone=paint('FOREST_lichen_stone',(.29,.34,.28),.87)
 ellipsoid('Mossling continuous rounded torso',(0,-.035,.67),(.41,.62,.39),moss,root,'Spine',40,24)
 ellipsoid('Mossling warm throat',(0,.34,.79),(.29,.32,.37),ivory,root,'Spine')
 ellipsoid('Mossling sculpted head',(0,.53,1.06),(.31,.29,.31),moss,root,'Head',36,22)
 ellipsoid('Mossling soft muzzle',(0,.75,.98),(.20,.20,.14),ivory,root,'Head')
 ellipsoid('Mossling velvet nose',(0,.905,1.005),(.085,.045,.055),dark,root,'Head',24,14)
 tube('Mossling actual mouth crease',[(-.105,.875,.945),(0,.905,.929),(.105,.875,.945)],.009,dark,root,'Head',8)
 for side,x in[('L',.29),('R',-.29)]:
  ellipsoid('Mossling gentle eye '+side,(x*.78,.735,1.11),(.062,.045,.071),dark,root,'Head',24,14);ellipsoid('Mossling eye catchlight '+side,(x*.78-.014,.778,1.135),(.014,.007,.015),ivory,root,'Head',12,8)
  ellipsoid('Mossling curved ear '+side,(x*1.15,.45,1.25),(.20,.085,.11),moss,root,'Ear_'+side);ellipsoid('Mossling ear hollow '+side,(x*1.18,.514,1.26),(.14,.023,.055),ivory,root,'Ear_'+side)
  tube('Mossling branched antler '+side,[(x*.57,.43,1.25),(x*.7,.38,1.39),(x*.99,.30,1.55),(x*1.30,.27,1.62)],[.05,.043,.028,.006],wood,root,'Head',14)
  tube('Mossling antler side shoot '+side,[(x*.72,.36,1.41),(x*1.02,.50,1.47),(x*1.26,.52,1.52)],[.035,.022,.004],wood,root,'Head')
  ellipsoid('Mossling pollen antler bud '+side,(x*1.30,.27,1.62),(.045,.045,.055),gold,root,'Head',16,10)
  for end,y in[('Front',.31),('Back',-.34)]:
   tube('Mossling upper '+end+side,[(x,y,.62),(x,y,.45),(x,y,.29)],[.105,.09,.075],moss,root,end+'Upper_'+side,16)
   tube('Mossling lower '+end+side,[(x,y,.32),(x,y+.015,.19),(x,y+.025,.075)],[.076,.06,.061],moss,root,end+'Lower_'+side,16)
   ellipsoid('Mossling padded hoof '+end+side,(x,y+.07,.065),(.083,.14,.065),ivory,root,end+'Paw_'+side,20,12)
   tube('Mossling hoof dividing crease '+end+side,[(x,y+.19,.028),(x,y+.19,.070)],.006,dark,root,end+'Paw_'+side,6)
 tube('Mossling tufted short tail',[(0,-.51,.69),(.03,-.7,.77),(.08,-.82,.82)],[.10,.08,.025],moss,root,'Tail',16)
 for i in range(7):
  a=i*2.39996;x=.26*math.sin(a);y=-.22+.33*math.cos(a);ellipsoid('Mossling dorsal lichen rosette '+str(i),(x,y,1.0-.2*(abs(y)/.6)),(.08,.11,.025),gold,root,'Spine',16,8)
 mouth=empty('FOREST_MOSSLING_MOUTH_SOCKET');mouth.parent=root;mouth.parent=RIG;mouth.parent_type='BONE';mouth.parent_bone='Head';bpy.context.view_layer.update();mouth.matrix_world=Matrix.Translation((0,.91,.96))
 head=empty('FOREST_MOSSLING_HEAD_SOCKET');head.parent=RIG;head.parent_type='BONE';head.parent_bone='Head';bpy.context.view_layer.update();head.matrix_world=Matrix.Translation((0,.53,1.06))
 # Props are local reusable templates, never accidental world-origin scenery.
 tracks=empty('FOREST_TRACKS_ROOT')
 for j in range(4):
  x=(-.25 if j%2==0 else .25);y=(j//2)*.7;ellipsoid('Indented moss paw '+str(j),(x,y,.028),(.13,.19,.023),gold,tracks)
  for k in[-1,0,1]:ellipsoid('Track toe '+str(j)+'-'+str(k),(x+k*.10,y+.18,.033),(.045,.07,.025),gold,tracks,segments=16,rings=8)
 berryroot=empty('FOREST_BERRY_PROP')
 for i,p in enumerate([(-.055,0,.015),(.055,0,.025),(0,.06,.04)]):ellipsoid('Whole moon berry '+str(i),p,(.065,.065,.062),berry,berryroot,segments=20,rings=12)
 tube('Berry stem with two leaves',[(0,0,.07),(0,0,.13),(.03,0,.15)],.01,wood,berryroot,sides=8);ellipsoid('Berry actual folded leaf',(.055,0,.14),(.06,.025,.012),moss,berryroot,segments=16,rings=8)
 den=empty('FOREST_ROOT_DEN_ROOT')
 for i in range(12):
  a=i*TAU/12;p=(math.cos(a)*2.35,math.sin(a)*2.35,.16);ellipsoid('Root sanctuary worn boundary stone '+str(i),p,(.48,.34,.22),stone,den,segments=20,rings=12)
 for side in[-1,1]:
  tube('Root sanctuary growing arch '+str(side),[(side*2.2,0,0),(side*2.1,0,1),(side*1.5,.1,1.9),(side*.7,.1,2.3),(0,.1,2.35)],[.25,.22,.17,.11,.06],wood,den,sides=16)
  for i in range(5):ellipsoid('Root arch pollen pod '+str(side)+'-'+str(i),(side*(1.9-i*.34),-.13,1.2+i*.22),(.085,.055,.12),gold,den,segments=16,rings=10)
 vine=empty('FOREST_LUMEN_VINE_ROOT')
 for side in[-1,1]:
  tube('Lumen vine side trunk '+str(side),[(side*2.4,0,0),(side*2.2,0,.65),(side*2.4,.03,1.2),(side*2.1,.05,1.45)],[.16,.13,.10,.04],wood,vine,sides=12)
  tube('Lumen vine folded branch '+str(side),[(side*2.25,0,.8),(side*1.65,0,1.0),(side*1.25,0,1.04)],[.075,.045,.005],moss,vine,sides=10)
  for i in range(3):ellipsoid('Lumen vine soft glowing pod '+str(side)+'-'+str(i),(side*(2.12-i*.27),-.02,.92+i*.06),(.12,.08,.15),gold,vine,segments=20,rings=12)
 # Author native skeletal performances rather than rotating an entire toy.
 rigclips={}
 for name,duration in [('idle',4),('walk',1.2),('sniff',2),('eat',2.4),('startle',1.2),('celebrate',2)]:
  action=bpy.data.actions.new(name);RIG.animation_data_create();RIG.animation_data.action=action
  for f in range(0,int(duration*30)+1,2):
   t=f/30;u=t/duration;RIG.location=(0,0,0)
   for bone in RIG.pose.bones:bone.rotation_mode='XYZ';bone.rotation_euler=(0,0,0);bone.location=(0,0,0)
   if name=='walk':
    phase=t/duration*TAU
    for side in['L','R']:
     for end in['Front','Back']:
      offset=0 if(end=='Front')==(side=='L')else math.pi;wave=math.sin(phase+offset);RIG.pose.bones[end+'Upper_'+side].rotation_euler.x=wave*.36;RIG.pose.bones[end+'Lower_'+side].rotation_euler.x=max(0,-wave)*.35;RIG.pose.bones[end+'Paw_'+side].rotation_euler.x=-wave*.13
    RIG.pose.bones['Spine'].location.z=.022*math.sin(phase*2)**2;RIG.pose.bones['Head'].rotation_euler.x=.035*math.sin(phase)
   elif name=='sniff':RIG.pose.bones['Head'].rotation_euler.x=.13*math.sin(u*TAU);RIG.pose.bones['Head'].rotation_euler.z=.10*math.sin(u*TAU*.5);RIG.pose.bones['Tail'].rotation_euler.z=.14*math.sin(u*TAU)
   elif name=='eat':RIG.pose.bones['Head'].rotation_euler.x=.24*math.sin(u*math.pi)**2+.045*math.sin(u*TAU*4);RIG.pose.bones['Spine'].rotation_euler.x=.055*math.sin(u*math.pi)**2
   elif name=='startle':
    RIG.pose.bones['Spine'].location.z=.045*math.sin(u*math.pi)**2;RIG.pose.bones['Head'].rotation_euler.x=-.14*math.sin(u*math.pi);RIG.pose.bones['Ear_L'].rotation_euler.y=.28*math.sin(u*math.pi);RIG.pose.bones['Ear_R'].rotation_euler.y=-.28*math.sin(u*math.pi)
   elif name=='celebrate':RIG.pose.bones['Head'].rotation_euler.z=.12*math.sin(u*TAU*2);RIG.pose.bones['Tail'].rotation_euler.z=.3*math.sin(u*TAU*3);RIG.pose.bones['Spine'].location.z=.035*math.sin(u*TAU*2)**2
   else:RIG.pose.bones['Spine'].scale=(1+.008*math.sin(u*TAU),1,1+.008*math.sin(u*TAU));RIG.pose.bones['Head'].rotation_euler.z=.018*math.sin(u*TAU)
   for bone in RIG.pose.bones:
    bone.keyframe_insert(data_path='rotation_euler',frame=f);bone.keyframe_insert(data_path='location',frame=f);bone.keyframe_insert(data_path='scale',frame=f)
  track=RIG.animation_data.nla_tracks.new();track.name=name;strip=track.strips.new(name,0,action);rigclips[name]=duration
 RIG.animation_data.action=None;bpy.context.scene.frame_set(0);bpy.context.scene.render.fps=30
 for image in bpy.data.images:
  if image.source=='FILE':image.pack()
 source=OUT/'editable.blend'
 if source.exists():raise RuntimeError('Refusing to overwrite existing editable source; use a new revision path')
 bpy.ops.wm.save_as_mainfile(filepath=str(source));staging=OUT/'staging';staging.mkdir(exist_ok=True);target=staging/'forest-adventure.glb'
 merge_runtime();bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_cameras=False,export_lights=False)
 layout={'schemaVersion':1,'id':'forest-adventure','regionId':'forest','source':source.relative_to(ROOT).as_posix(),'sourceSha256':sha(source),'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'coordinateContract':'Local Blender X,N,H exported Y-up X,H,-N; dynamic templates placed once by authoritative positions.','characterRoot':root.name,'rig':RIG.name,'headSocket':head.name,'mouthSocket':mouth.name,'height':1.68,'radius':.4,'forwardAxis':'-Z','clips':{name:name for name in rigclips},'clipDurations':rigclips,'templates':{'tracks':tracks.name,'berry':berryroot.name,'den':den.name,'vine':vine.name},'runtimeIntegrated':False,'userApproved':False,'status':'Authored source and staged export; actual visual review and root integration pending','sourceCredits':['Original moss-antler creature, rig, animations, textures and physical activity templates by this project. No downloaded character model or copied franchise asset.'],'colliders':[],'walkSurfaces':[]}
 write(OUT/'layout.json',layout);write(staging/'layout.json',layout);print('FOREST_EXPORTED',json.dumps({'bytes':target.stat().st_size,'sourceSha256':layout['sourceSha256'],'runtimeSha256':layout['runtimeSha256']}),flush=True)
def render():
 layout=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));assert sha(ROOT/layout['source'])==layout['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']));scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=20;scene.cycles.use_denoising=True;scene.render.resolution_x=1120;scene.render.resolution_y=760;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX'
 if args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for device in prefs.devices:device.use=device.type!='CPU'
  scene.cycles.device='GPU'
 for name in layout['templates'].values():bpy.data.objects[name].hide_render=True
 for obj in bpy.data.objects:
  if obj.type=='MESH'and obj.parent and obj.parent.name in layout['templates'].values():obj.hide_render=True
 world=bpy.data.worlds.new('Mossling actual review world');world.use_nodes=True;scene.world=world;bg=world.node_tree.nodes.get('Background')
 camdata=bpy.data.cameras.new('Forest actual review camera');cam=bpy.data.objects.new(camdata.name,camdata);scene.collection.objects.link(cam);cam.location=(3.1,4.1,2.4);target=Vector((0,.1,.8));cam.rotation_euler=(target-Vector(cam.location)).to_track_quat('-Z','Y').to_euler();camdata.lens=53;scene.camera=cam
 data=bpy.data.lights.new('Forest review key','AREA');key=bpy.data.objects.new(data.name,data);scene.collection.objects.link(key);key.location=(2,3,4);key.rotation_euler=(target-Vector(key.location)).to_track_quat('-Z','Y').to_euler();data.size=4
 floor_mat=bpy.data.materials.new('Review floor');floor_mat.diffuse_color=(.08,.11,.09,1);bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.01));bpy.context.object.data.materials.append(floor_mat)
 records=[]
 for mode in['day','night']:
  bg.inputs['Color'].default_value=(.12,.18,.25,1)if mode=='night'else(.35,.43,.47,1);bg.inputs['Strength'].default_value=.35 if mode=='night'else .7;data.energy=350 if mode=='night'else 550;data.color=(.63,.78,1)if mode=='night'else(1,.9,.73);scene.frame_set(0);path=OUT/('mossling-'+mode+'.png');scene.render.filepath=str(path);bpy.ops.render.render(write_still=True);records.append({'path':path.relative_to(ROOT).as_posix(),'sha256':sha(path),'mode':mode,'actualBlenderRender':True,'sourceSha256':layout['sourceSha256']})
 write(OUT/'render-index.json',{'records':records,'scope':'Actual isolated source renders with review lighting, not an integrated game capture or user art approval.'})
if args.render_only:render()
elif args.export_only:
 layout=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));assert sha(ROOT/layout['source'])==layout['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']));merge_runtime();target=ROOT/layout['runtime'];bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_cameras=False,export_lights=False);layout['runtimeSha256']=sha(target);write(OUT/'layout.json',layout);write(OUT/'staging/layout.json',layout)
else:build()
