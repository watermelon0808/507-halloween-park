"""Original, human-scale academy examination machinery and flight course.
Only this derivative directory is written; original region masters stay intact.
"""
from pathlib import Path
import argparse,bpy,bmesh,datetime,hashlib,json,math,shutil,struct,sys
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'))
from world_v1_region_kit import RegionKit,C
from world_v1_common_support import runtime_textures
OUT=ROOT/'assets/production/world-v1/academy-adventure-f';TAU=math.tau
P=argparse.ArgumentParser();P.add_argument('--render-only',action='store_true');P.add_argument('--gpu',action='store_true');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
def sha(p):
 with Path(p).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def write(p,v):Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def native(p):return(p[0],-p[2],p[1])

class Kit(RegionKit):
 def __init__(self):
  self.id='adventure-academy';self.out=OUT;self.origin=Vector((0,0,0));self.frames=[Matrix.Identity(4)];self.col=bpy.data.collections.new('ACADEMY_COURSE_EDITABLE');bpy.context.scene.collection.children.link(self.col);self.active=self.col;self.library=None;self.objects=[];self.solids=[];self.surfaces=[];self.markers=[];self.lights=[];self.features=[];self.paths=[]
  base=C.make_materials(prefer_baked=True);self.mat={k:base[k]for k in['stone','stone_dark','bronze','wood','cloth','ivory','iron','paving']}
  for key,color,power in[('ember',(.95,.18,.035),1.2),('aqua',(.10,.62,.68),.9),('violet',(.46,.22,.85),.9),('warm',(.95,.64,.22),1)]:
   self.mat[key]=C.pbr('ACADEMY_'+key.upper()+'_PORCELAIN',color,.4,emission=power)
   # Actual albedo/roughness/normal maps share the original permitted ceramic detail.
   for suffix,socket in[('roughness','Roughness'),('normal','Normal')]:
    path=ROOT/'assets/production/entrance-lake-v2/textures/detail'/('bronze-'+suffix+'.png')
    if not path.exists():continue
    image=bpy.data.images.load(str(path),check_existing=True);image.colorspace_settings.name='Non-Color';node=self.mat[key].node_tree.nodes.new('ShaderNodeTexImage');node.image=image;links=self.mat[key].node_tree.links;bs=self.mat[key].node_tree.nodes.get('Principled BSDF')
    if suffix=='normal':n=self.mat[key].node_tree.nodes.new('ShaderNodeNormalMap');n.inputs['Strength'].default_value=.18;links.new(node.outputs['Color'],n.inputs['Color']);links.new(n.outputs['Normal'],bs.inputs['Normal'])
    else:links.new(node.outputs['Color'],bs.inputs[socket])
  self.root=None;self.roots={};self.bindings=[]
 def new_root(self,name,p,parent=None):
  obj=bpy.data.objects.new(name,None);self.col.objects.link(obj);obj.matrix_world=Matrix.Translation(self.point(p));matrix=obj.matrix_world.copy()
  if parent:
   anchor=bpy.data.objects.new(name+'_STATIC_ANCHOR',None);self.col.objects.link(anchor);anchor.parent=parent;anchor.matrix_world=matrix;self.roots[anchor.name]=anchor;obj.parent=anchor;obj.matrix_world=matrix
  self.roots[name]=obj;return obj
 def mesh(self,*a,**kw):
  obj=super().mesh(*a,**kw);matrix=obj.matrix_world.copy();obj.parent=self.root;obj.matrix_world=matrix;obj['courseRoot']=self.root.name;obj['runtime_camera_occluder']=False;return obj
 def sphere(self,name,p,scale,mat='bronze',segments=24,rings=12):
  verts=[];faces=[]
  for i in range(rings+1):
   phi=i/rings*math.pi
   for j in range(segments):theta=j/segments*TAU;verts.append((p[0]+scale[0]*math.sin(phi)*math.cos(theta),p[1]+scale[1]*math.sin(phi)*math.sin(theta),p[2]+scale[2]*math.cos(phi)))
  for i in range(rings):
   for j in range(segments):a=i*segments+j;b=i*segments+(j+1)%segments;faces.append((a,b,b+segments,a+segments))
  return self.mesh(name,verts,faces,mat,True)
 def relief(self,title,p,size=.23,mat='ivory'):
  curve=bpy.data.curves.new(title,'FONT');curve.body=title;curve.font=bpy.data.fonts.load('C:/Windows/Fonts/msyh.ttc',check_existing=True);curve.align_x='CENTER';curve.size=size;curve.extrude=.012;curve.bevel_depth=.003;curve.bevel_resolution=1;curve.resolution_u=3;obj=bpy.data.objects.new(title,curve);self.col.objects.link(obj);obj.matrix_world=Matrix.Translation(self.point(p))@Matrix.Rotation(math.pi/2,4,'X');bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get();data=bpy.data.meshes.new_from_object(obj.evaluated_get(deps),depsgraph=deps);mesh=bpy.data.objects.new(title+' ACTUAL_RELIEF',data);self.col.objects.link(mesh);mesh.matrix_world=obj.matrix_world.copy();data.materials.append(self.mat[mat]);matrix=mesh.matrix_world.copy();mesh.parent=self.root;mesh.matrix_world=matrix;C.uv_project(mesh);mesh['courseRoot']=self.root.name;mesh['runtime_camera_occluder']=False;mesh['authoring']='Blender original solid lettering';self.objects.append(mesh);bpy.data.objects.remove(obj,do_unlink=True);return mesh
 def plaque(self,title,subtitle,p):
  x,n,h=p;self.box(title+' BACKING',(x,n,h),(1.65,.14,.54),'wood',.065);self.relief(title,(x,n-.09,h+.04),.22);self.relief(subtitle,(x,n-.10,h-.17),.15)
 def base(self,p,kind):
  self.lathe(kind+' layered carved octagonal footing',p,[(1.13,0),(1.15,.12),(1.02,.19),(1.02,.27),(.87,.34),(.87,.91)],'stone',32)
  for z,r in[(.17,1.06),(.32,.90),(.82,.89)]:self.torus(kind+' separate brass footing edging',(p[0],p[1],p[2]+z),r,.025,'bronze','Z',48,8)
  for i in range(8):a=i/8*TAU;self.sphere(kind+' cast screw '+str(i),(p[0]+.93*math.cos(a),p[1]+.93*math.sin(a),p[2]+.28),(.045,.045,.027),'iron',12,6)

def furnace(k):
 k.root=k.new_root('ACADEMY_FURNACE_ROOT',(-144,706,10.045))
 with k.frame((-144,706,10.045)):
  k.base((0,0,0),'STEAM_FURNACE')
  k.lathe('Real double-walled pressure vessel',(0,0,.86),[(.35,0),(.62,.12),(.79,.46),(.81,.78),(.68,.98),(.61,1.03),(.55,.99),(.67,.78),(.67,.46),(.51,.17),(.3,.1)],'bronze',48)
  for z,r in[(1.12,.62),(1.60,.8),(1.86,.68)]:k.torus('Pressure vessel reinforcing seam',(0,0,z),r,.035,'iron','Z',48,8)
  k.lathe('Glowing enclosed firebox',(0,0,.90),[(.30,0),(.48,.12),(.51,.27),(.33,.38)],'ember',32)
  for sign in[-1,1]:
   points=[(sign*(.55+.42*math.sin(t*math.pi)),.05,1.25+t*1.0)for t in[i/16 for i in range(17)]];k.tube('Arched steam feed pipe',points,.055,'bronze',10)
   k.torus('Water valve hand wheel',(sign*.92,.0,1.3),.19,.028,'aqua','Y',28,8)
   for i in range(4):a=i/4*TAU;k.tube('Water valve spoke',[(sign*.92,0,1.3),(sign*.92+.18*math.cos(a),0,1.3+.18*math.sin(a))],.018,'iron',6)
  mirror=k.new_root('ACADEMY_STEAM_MIRROR',(0,0,2.0),k.root);old=k.root;k.root=mirror
  k.lathe('Copper-backed convex optical mirror',(0,0,2),[(.05,-.04),(.44,0),(.59,.05),(.60,.12),(.54,.17),(.12,.21)],'bronze',48)
  k.torus('Mirror porcelain rim',(0,0,2.13),.57,.035,'aqua','Z',48,10);k.root=old
  k.plaque('蒸汽折光炉','先火加热 · 再水起镜',(0,-1.07,.60))
  for i in range(6):a=i/6*TAU;k.tube('External heat exchange flute',[(.69*math.cos(a),.69*math.sin(a),1.05),(.88*math.cos(a),.88*math.sin(a),1.28),(.83*math.cos(a),.83*math.sin(a),1.65)],.026,'iron',7)
  k.bindings.append({'node':mirror.name,'kind':'steam-lift','clip':'steam_focus'})

def conductor(k):
 k.root=k.new_root('ACADEMY_CONDUCTOR_ROOT',(-130,706,10.045))
 with k.frame((-130,706,10.045)):
  k.base((0,0,0),'CONDUCTOR')
  for side in[-1,1]:
   k.lathe('Insulated porcelain coil foot',(side*.68,0,.86),[(.18,0),(.21,.12),(.19,.24),(.14,.58)],'ivory',28)
   for i in range(9):k.torus('Individual copper coil winding',(side*.68,0,1.03+i*.064),.18,.022,'bronze','Z',32,7)
   k.tube('Arc conductor horn',[(side*.68,0,1.45),(side*.72,0,1.94),(side*.49,0,2.25),(side*.20,0,2.39)],.047,'bronze',10)
  prism=k.new_root('ACADEMY_CONDUCTIVE_PRISM',(0,0,1.62),k.root);old=k.root;k.root=prism
  k.mesh('Cut optical conductive crystal',[(0,0,2.14),(.37,.22,1.77),(.37,-.22,1.77),(-.37,-.22,1.77),(-.37,.22,1.77),(0,0,1.16)],[(0,1,2),(0,2,3),(0,3,4),(0,4,1),(5,2,1),(5,3,2),(5,4,3),(5,1,4)],'aqua')
  k.torus('Bronze crystal stabilizer',(0,0,1.66),.48,.031,'bronze','Y',56,9);k.root=old
  for i in range(3):
   root=k.new_root('ACADEMY_RELAY_'+str(i),((i-1)*.58,.42,2.0),k.root);previous=k.root;k.root=root;k.sphere('Relay glowing glass bead',((i-1)*.58,.42,2.0),(.11,.11,.11),'violet',20,10);k.root=previous
  k.plaque('水雷导电镜','先水润湿 · 六秒内接雷',(0,-1.07,.60));k.bindings.extend([{'node':prism.name,'kind':'conduct-prism','clip':'conduct'}]+[{'node':'ACADEMY_RELAY_'+str(i),'kind':'relay','delay':i*.18}for i in range(3)])

def guardian(k):
 k.root=k.new_root('ACADEMY_GUARDIAN_ROOT',(-116,706,10.045));body=k.root
 with k.frame((-116,706,10.045)):
  k.lathe('Guardian granite dais',(0,0,0),[(1.15,0),(1.15,.12),(1.0,.22),(1,.28)],'stone',48)
  for side in[-1,1]:
   k.sphere('Rounded articulated bronze boot',(side*.34,-.13,.40),(.28,.44,.18),'iron',28,12);k.lathe('Segmented greave',(side*.34,0,.50),[(.18,0),(.24,.12),(.21,.40),(.17,.56)],'bronze',24)
   for j in range(3):k.torus('Shin armour edge',(side*.34,0,.64+j*.13),.22-j*.013,.023,'iron','Z',32,7)
   k.sphere('Knee ivory socket',(side*.34,0,1.06),(.21,.21,.21),'ivory');k.tube('Oblique hip piston',[(side*.34,0,1.05),(side*.31,.05,1.43)],.12,'iron',14)
  k.sphere('Barrel chest layered armour',(0,.02,1.72),(.64,.40,.68),'bronze',40,24);k.sphere('Soft dark mantle visible behind armour',(0,.27,1.73),(.67,.28,.63),'cloth',32,16)
  k.torus('Actual raised chest shield rim',(0,-.355,1.71),.32,.044,'ivory','Y',48,9);k.sphere('Engraved sky glass chest focus',(0,-.40,1.71),(.27,.07,.31),'violet',32,16)
  for side in[-1,1]:
   shoulder=k.new_root('ACADEMY_GUARDIAN_ARM_'+('L'if side<0 else'R'),(side*.60,.02,2.03),body);k.root=shoulder
   k.sphere('Round layered shoulder guard',(side*.64,.02,2.05),(.30,.26,.27),'bronze',28,14);k.tube('Arm actuator',[(side*.65,.01,1.98),(side*.79,-.04,1.62)],.13,'iron',14);k.sphere('Elbow mechanical pivot',(side*.79,-.04,1.62),(.18,.17,.18),'ivory',24,12);k.tube('Forearm gauntlet',[(side*.79,-.04,1.62),(side*.65,-.24,1.35)],.15,'bronze',16);k.sphere('Open friendly palm',(side*.65,-.24,1.28),(.17,.14,.10),'ivory',24,12)
   for j in range(3):k.tube('Distinct rounded finger',[(side*.54+side*j*.09,-.28,1.28),(side*.54+side*j*.09,-.42,1.27),(side*.54+side*j*.09,-.45,1.34)],.032,'ivory',9)
   for j in range(5):
    x=side*(.69+j*.12);y=.25+j*.035;z=1.90-j*.12;points=[(side*.64,.20,2.05),(x,y,z),(side*(.93+j*.13),y+.14,z-.15)]
    k.tube('Layered raven mantle feather',points,[.10,.13,.012],'iron',10)
   k.root=body
  k.sphere('Owl-like guardian helmet',(0,.01,2.49),(.53,.35,.47),'iron',36,20)
  for side in[-1,1]:
   k.sphere('Deep ivory eye socket',(side*.23,-.285,2.56),(.23,.10,.24),'ivory',28,14);k.sphere('Warm non-threatening pupil',(side*.23,-.365,2.56),(.105,.04,.115),'warm',24,12);k.sphere('Small black pupil aperture',(side*.23,-.404,2.56),(.032,.012,.066),'iron',16,8)
   k.tube('Swept horn-shaped ear',[(side*.36,.03,2.76),(side*.55,.08,2.94),(side*.62,.14,3.02)],[.15,.10,.012],'bronze',12)
  k.mesh('Solid rounded owl beak',[(0,-.47,2.48),(-.09,-.35,2.52),(.09,-.35,2.52),(0,-.37,2.33)],[(0,1,2),(0,3,1),(0,2,3),(1,3,2)],'bronze',True)
  k.torus('Halo gear behind helmet',(0,.29,2.46),.66,.045,'bronze','Y',64,9)
  for i in range(12):a=i/12*TAU;k.sphere('Cast ornamental halo gear tooth',(.70*math.cos(a),.29,2.46+.70*math.sin(a)),(.07,.05,.07),'bronze',12,6)
  k.plaque('夜枭考官','躲开预警 · 水雷反击',(0,-.96,.46))
  k.bindings.append({'node':body.name,'kind':'guardian','clips':{'guard':'guardian_guard','windup':'guardian_windup','stagger':'guardian_stagger','salute':'guardian_salute'}})

def course(k):
 rings=[((-142,20,-692),(-.728569,.482981,-.485713)),((-114,25,-680),(.907009,.161966,.388718)),((-134,20,-663),(-.748481,-.187120,.636209))]
 for i,(game,normal)in enumerate(rings):
  k.root=k.new_root('ACADEMY_FLIGHT_RING_'+str(i),native(game));start=len(k.objects)
  for z,r,m in[(0,2.62,'bronze'),(.02,2.46,'violet'),(-.02,2.78,'iron')]:k.torus('Three-layer floating course ring',(*native(game)[:2],game[1]+z),r,.055 if m!='violet'else .026,m,'Z',96,10)
  # Rotate actual authored horizontal annulus into its directed flight plane.
  axis=Vector((normal[0],-normal[2],normal[1])).normalized();q=Vector((0,0,1)).rotation_difference(axis);pivot=Vector(native(game));matrix=Matrix.Translation(pivot)@q.to_matrix().to_4x4()@Matrix.Translation(-pivot)
  for obj in k.objects[start:]:obj.matrix_world=matrix@obj.matrix_world
  k.root['flight_index']=i;k.root['flight_radius']=2.5
 for id,game,title,mat in[('LAUNCH',(-130,10.045,-684),'升空坪','violet'),('LANDING',(-130,10.045,-674),'降落坪','aqua')]:
  p=native(game);k.root=k.new_root('ACADEMY_'+id+'_PAD',p);k.lathe(title+' carved inset pad',p,[(2.6,0),(2.65,.06),(2.5,.10)],'stone_dark',64)
  for r in[2.25,2.45]:k.torus(title+' inset luminous guide',(*p[:2],p[2]+.105),r,.025,mat,'Z',96,7)
  lettering=k.relief(title,(-130,-game[2]-.35,game[1]+.12),.44,'ivory');lettering.matrix_world=Matrix.Translation(lettering.matrix_world.translation)
  k.surfaces.append({'id':'academy-course:'+id.lower(),'gameVertices':[[game[0]+2.45*math.cos(i*TAU/24),game[1]+.1,game[2]+2.45*math.sin(i*TAU/24)]for i in range(24)]})

def animate(k):
 fps=60;scene=bpy.context.scene;scene.render.fps=fps;clips={}
 specs=[('steam_focus',1.2,['ACADEMY_STEAM_MIRROR']),('conduct',1.2,['ACADEMY_CONDUCTIVE_PRISM']),('guardian_guard',3,['ACADEMY_GUARDIAN_ARM_L','ACADEMY_GUARDIAN_ARM_R']),('guardian_windup',1.4,['ACADEMY_GUARDIAN_ARM_L','ACADEMY_GUARDIAN_ARM_R']),('guardian_stagger',.75,['ACADEMY_GUARDIAN_ARM_L','ACADEMY_GUARDIAN_ARM_R']),('guardian_salute',1.5,['ACADEMY_GUARDIAN_ARM_L','ACADEMY_GUARDIAN_ARM_R'])]
 for name,duration,names in specs:
  for target_name in names:
   obj=k.roots[target_name];rest_location=obj.location.copy();obj.rotation_mode='XYZ';obj.animation_data_create();action=bpy.data.actions.new(name+'_'+target_name);obj.animation_data.action=action
   for frame in range(round(duration*fps)+1):
    t=frame/fps;u=min(1,t/duration);weight=math.sin(u*math.pi)if name!='guardian_guard'else math.sin(t*TAU/3)*.035;side=-1 if target_name.endswith('_L')else 1
    obj.location=rest_location;obj.rotation_euler=(0,0,0)
    if name=='steam_focus':obj.location.z+=.32*(u*u*(3-2*u));obj.rotation_euler.x=.22*u
    elif name=='conduct':obj.rotation_euler.z=u*TAU;obj.location.z+=.04*math.sin(u*TAU)
    elif name=='guardian_guard':obj.rotation_euler.y=side*weight
    elif name=='guardian_windup':obj.rotation_euler.x=-.9*math.sin(u*math.pi*.78);obj.rotation_euler.y=side*.38*math.sin(u*math.pi*.78)
    elif name=='guardian_stagger':obj.rotation_euler.x=.22*weight;obj.rotation_euler.y=-side*.22*weight
    elif name=='guardian_salute':obj.rotation_euler.x=-1.2*weight;obj.rotation_euler.y=side*.35*weight
    obj.keyframe_insert('location',frame=frame);obj.keyframe_insert('rotation_euler',frame=frame)
   obj.animation_data.action=None;track=obj.animation_data.nla_tracks.new();track.name=name;strip=track.strips.new(name,0,action);strip.name=name;strip.extrapolation='NOTHING';obj.location=rest_location;obj.rotation_euler=(0,0,0)
  clips[name]=duration
 scene.frame_set(0);return clips

def build():
 OUT.mkdir(parents=True,exist_ok=True);source=OUT/'editable.blend'
 if source.exists():
  old=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));assert sha(source)==old['sourceSha256'],'Unrecorded manual source change preserved';(OUT/'history').mkdir(exist_ok=True);shutil.copy2(source,OUT/'history'/('editable-'+sha(source)[:12]+'.blend'))
 bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0;k=Kit();furnace(k);conductor(k);guardian(k);course(k);clips=animate(k)
 used={m for o in k.objects for m in o.data.materials if m}
 for m in list(bpy.data.materials):
  if m not in used:bpy.data.materials.remove(m)
 for image in list(bpy.data.images):
  if image.users==0:bpy.data.images.remove(image)
  elif image.source=='FILE':image.pack()
 bpy.ops.wm.save_as_mainfile(filepath=str(source));source_sha=sha(source);runtime_textures(k.objects,OUT/'runtime-textures');staging=OUT/'staging';staging.mkdir(exist_ok=True)
 # Shared static geometry is merged only per animated root and material.
 deps=bpy.context.evaluated_depsgraph_get();buckets={}
 for obj in k.objects:
  data=bpy.data.meshes.new_from_object(obj.evaluated_get(deps),depsgraph=deps);data.transform(obj.matrix_world);parent=k.roots[obj['courseRoot']];data.transform(parent.matrix_world.inverted());buckets.setdefault((parent.name,data.materials[0].name),[]).append(data)
 selection=list(k.roots.values())
 for(parent_name,material_name),parts in buckets.items():
  bm=bmesh.new();data=bpy.data.meshes.new('Authored per-root material batch')
  for part in parts:bm.from_mesh(part)
  bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(bpy.data.materials[material_name]);obj=bpy.data.objects.new(parent_name+'_'+material_name,data);k.col.objects.link(obj);obj.parent=k.roots[parent_name];obj.matrix_parent_inverse=Matrix.Identity(4);obj['runtime_camera_occluder']=False;obj['authoring']='Blender';selection.append(obj)
 bpy.ops.object.select_all(action='DESELECT')
 for obj in selection:obj.select_set(True)
 target=staging/'academy-course-f.glb';bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_nla_strips=True,export_force_sampling=True,export_frame_range=False,export_lights=False,export_cameras=False,export_extras=True)
 raw=target.read_bytes();gltf=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]]);triangles=sum(gltf['accessors'][p['indices']]['count']//3 for mesh in gltf['meshes']for p in mesh['primitives']);colliders=[{'id':'academy-course:'+id,'gameBounds':{'minX':x-1.02,'maxX':x+1.02,'minY':10.045,'maxY':10.945,'minZ':-707.02,'maxZ':-704.98}}for id,x in[('furnace',-144),('conductor',-130),('guardian',-116)]]
 layout={'schemaVersion':1,'id':'adventure-academy','regionId':'academy','name':'黑月学院四段考核','source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'coordinateContract':'Already game X,H,-N world coordinates; never translate region origins again.','sharedNodes':[n for n in k.roots if n in['ACADEMY_FURNACE_ROOT','ACADEMY_CONDUCTOR_ROOT','ACADEMY_GUARDIAN_ROOT']or'FLIGHT_RING'in n or n.endswith('_PAD')],'dayNodes':[],'nightNodes':[],'colliders':colliders,'walkSurfaces':k.surfaces,'bindings':k.bindings,'clips':clips,'nativeClips':[a['name']for a in gltf.get('animations',[])],'templateOnly':False,'automaticRidePlayback':False,'triangles':triangles,'meshes':len(gltf['meshes']),'materialCount':len(gltf['materials']),'sourceObjects':len(k.objects),'userApproved':False,'runtimeIntegrated':False,'sourceCredits':['Original Blender-authored academy examination machinery, clockwork owl guardian, course rings and inset pads.','Existing permitted entrance-lake-v2 PBR detail maps reused. Original attribution retained at assets/production/entrance-lake-v2/textures/sources.json.','Local Chinese font converted to mesh; font binary is not redistributed.'],'renders':[],'status':'Authored exported draft; source/render/runtime verification pending'}
 write(OUT/'layout.json',layout);write(staging/'layout.json',layout);print('ACADEMY_COURSE_BUILT',json.dumps({'triangles':triangles,'meshes':layout['meshes'],'clips':layout['nativeClips'],'bytes':len(raw),'sourceSha256':source_sha}),flush=True)

def render():
 layout=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));assert sha(ROOT/layout['source'])==layout['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']));scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=24;scene.cycles.use_denoising=True;scene.render.resolution_x=1400;scene.render.resolution_y=850;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX'
 if args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for device in prefs.devices:device.use=device.type!='CPU'
  scene.cycles.device='GPU'
 world=bpy.data.worlds.new('Academy review environment');world.use_nodes=True;scene.world=world;sun_data=bpy.data.lights.new('ACADEMY_REVIEW_SUN','SUN');sun=bpy.data.objects.new(sun_data.name,sun_data);scene.collection.objects.link(sun);sun.rotation_euler=(.48,-.5,-.7);sun_data.angle=.18
 bpy.ops.mesh.primitive_plane_add(size=100,location=(-130,692,9.98));floor=bpy.context.object;floor.name='REVIEW_FLOOR_NOT_RUNTIME';floor_mat=bpy.data.materials.new('REVIEW_NEUTRAL_STONE_NOT_RUNTIME');floor_mat.use_nodes=True;bs=floor_mat.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(.065,.075,.09,1);bs.inputs['Roughness'].default_value=.78;floor.data.materials.append(floor_mat)
 camera_data=bpy.data.cameras.new('ACADEMY_REVIEW_CAMERA');camera=bpy.data.objects.new(camera_data.name,camera_data);scene.collection.objects.link(camera);scene.camera=camera;camera_data.lens=44
 views=[('court',(-130,675,17),(-130,705,12)),('furnace',(-148,699,14),(-144,706,11.6)),('guardian',(-121,699,13.2),(-116,706,11.65)),('flight',(-160,650,39),(-130,685,19))]
 records=[]
 for mode in['day','night']:
  world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.45,.58,.8,1)if mode=='day'else(.045,.07,.16,1);world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.65 if mode=='day'else .22;sun_data.energy=2 if mode=='day'else .16
  fill_data=bpy.data.lights.new('ACADEMY_REVIEW_FILL_'+mode,'AREA');fill_data.energy=1000 if mode=='day'else 650;fill_data.color=(1,.76,.43);fill_data.shape='DISK';fill_data.size=15;fill=bpy.data.objects.new(fill_data.name,fill_data);scene.collection.objects.link(fill);fill.location=(-130,694,20);fill.rotation_euler=(Vector((-130,706,11))-fill.location).to_track_quat('-Z','Y').to_euler()
  for name,eye,target in views:
   camera_data.lens=30 if name in['court','flight']else 44;camera.location=eye;camera.rotation_euler=(Vector(target)-camera.location).to_track_quat('-Z','Y').to_euler();path=OUT/(name+'-'+mode+'.png');scene.render.filepath=str(path);bpy.ops.render.render(write_still=True);records.append({'view':name,'mode':mode,'path':path.relative_to(ROOT).as_posix(),'sha256':sha(path),'sourceSha256':layout['sourceSha256'],'actualBlenderRender':True,'context':'Isolated actual authored scene with review fill; not a whole-park game screenshot.'})
  bpy.data.objects.remove(fill,do_unlink=True)
 write(OUT/'render-index.json',records);print('ACADEMY_COURSE_RENDERED',len(records),flush=True)

if __name__=='__main__':render()if args.render_only else build()
