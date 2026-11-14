"""New Haku revision: a long articulated flying serpent, not an elongated pet.

Official stills are visual references only. The mesh, UV/PBR art and four
performances below are original editable fan work and remain user-unapproved.
"""
from pathlib import Path
import bpy,importlib.util,json,math
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('_haku_tools',ROOT/'tools/world-v1-build-parade-cast-f.py')
A=importlib.util.module_from_spec(spec);spec.loader.exec_module(A)
TAU=math.tau
# Native Blender X / forward +Y / up Z. The continuous centreline has two
# broad vertical sweeps and a returning tail; it is not a stretched capsule.
CONTROL=[(0,3.15,2.44),(.16,2.58,2.18),(.58,1.88,1.64),(1.00,1.04,1.20),(.95,.12,1.15),(.50,-.78,1.63),(-.06,-1.62,2.18),(-.56,-2.41,2.52),(-.64,-3.18,2.26),(-.22,-3.92,1.69),(.36,-4.58,1.37),(.61,-5.18,1.63),(.31,-5.79,2.12),(.06,-6.29,2.29)]
RADII=[.225,.245,.275,.285,.28,.26,.235,.205,.17,.135,.105,.075,.043,.009]
N=224;SIDES=48;BONES=26

def curve(t):
 at=min(len(CONTROL)-2,int(max(0,min(1,t))*(len(CONTROL)-1)));u=max(0,min(1,t))*(len(CONTROL)-1)-at
 a,b,c,d=[Vector(CONTROL[k])for k in[max(0,at-1),at,at+1,min(len(CONTROL)-1,at+2)]]
 return .5*(2*b+(-a+c)*u+(2*a-5*b+4*c-d)*u*u+(-a+3*b-3*c+d)*u*u*u)
def radius(t):return float(np.interp(t,np.linspace(0,1,len(RADII)),RADII))
def frame(t):
 p=curve(t);axis=(curve(min(1,t+.001))-curve(max(0,t-.001))).normalized();up=(Vector((0,0,1))-axis*axis.z).normalized();side=axis.cross(up).normalized()
 return p,axis,side,up
def bone(i):return'Spine'if i==0 else'Segment_'+str(i)
def weights(t):
 at=min(BONES-1,int(max(0,min(.999999,t))*BONES));u=max(0,min(1,t*BONES-at));out={bone(at):1-u}
 if at<BONES-1:out[bone(at+1)]=u
 else:out[bone(at)]=1
 return out
TREE=KDTree(N+1)
for i in range(N+1):TREE.insert(curve(i/N),i)
TREE.balance()
def skin(p):return weights(TREE.find(Vector(p))[1]/N)

def paint_body(mat):
 size=1024;u,v=np.meshgrid((np.arange(size)+.5)/size,(np.arange(size)+.5)/size)
 belly=np.abs(u-.75)<.18;edge=np.clip((.18-np.abs(u-.75))/.018,0,1)
 ribs=np.exp(-(np.sin(v*TAU*76)**2)/.022);grain=.987+.009*np.sin(u*TAU*163)*np.cos(v*TAU*137)
 color=np.ones((size,size,4),np.float32)
 white=np.array([.77,.84,.83]);ventral=np.array([.51,.61,.62]);rgb=white[None,None,:]*(1-edge[:,:,None])+ventral[None,None,:]*edge[:,:,None]
 rgb*=grain[:,:,None];rgb*=1-(ribs*belly*.16)[:,:,None];color[:,:,:3]=rgb
 image=next(n.image for n in mat.node_tree.nodes if n.type=='TEX_IMAGE'and n.image.name.endswith('_basecolor'))
 if image.packed_file:image.unpack(method='REMOVE')
 image.scale(size,size);image.pixels.foreach_set(color.ravel());image.save();image.pack()

def body_mesh(white):
 verts=[];faces=[];uv=[]
 for i in range(N+1):
  t=i/N;p,axis,side,up=frame(t);r=radius(t)
  for j in range(SIDES):
   a=j/SIDES*TAU;ventral=max(0,(-math.sin(a)-.55)/.45);scute=.004*ventral*math.cos(t*TAU*76)*min(1,r/.12)
   q=p+side*(r+scute)*math.cos(a)+up*(r*.86+scute)*math.sin(a);verts.append(tuple(q));uv.append((j/SIDES,t))
 for i in range(N):
  for j in range(SIDES):a=i*SIDES+j;b=i*SIDES+(j+1)%SIDES;faces.append((a,b,b+SIDES,a+SIDES))
 faces.extend([tuple(range(SIDES-1,-1,-1)),tuple(N*SIDES+j for j in range(SIDES))])
 o=A.mesh('continuous 10m double S flying serpent skin',verts,faces,white,uv=uv,weight=skin)
 o['bodyCentrelineMeters']=sum((curve((i+1)/N)-curve(i/N)).length for i in range(N));o['crossSections']=N+1;o['ventralScutes']=76
 paint_body(white)

def hair_lock(name,t,lateral,length,height,width,mat):
 # A tapered, flattened volumetric lock flows toward the tail. Adjacent roots
 # overlap the continuous under-mane so no row of floating spikes remains.
 p,axis,side,up=frame(t);r=radius(t);root=p+up*(r*.80)+side*lateral
 path=[root,root+axis*(length*.23)+up*(height*.8),root+axis*(length*.60)+up*height,root+axis*length+up*(height*.18)]
 verts=[];faces=[];uv=[];sections=8;rings=8
 for i in range(rings):
  u=i/(rings-1);at=min(2,int(u*3));f=u*3-at;center=path[at].lerp(path[at+1],f);w=width*(math.sin(math.pi*(.08+.92*u))**.65)*(1-.60*u)+.0004;depth=max(.001,w*.28)
  for j in range(sections):a=j/sections*TAU;verts.append(tuple(center+side*(w*math.cos(a))+up*(depth*math.sin(a))));uv.append((j/sections,u))
 for i in range(rings-1):
  for j in range(sections):a=i*sections+j;b=i*sections+(j+1)%sections;faces.append((a,b,b+sections,a+sections))
 faces.extend([tuple(range(sections-1,-1,-1)),tuple((rings-1)*sections+j for j in range(sections))])
 A.mesh(name,verts,faces,mat,uv=uv,weight=lambda p:weights(t))

def build_haku(row):
 defs=[('Root',(0,0,0),(0,0,.2),None)]
 for i in range(BONES):defs.append((bone(i),tuple(curve(i/BONES)),tuple(curve((i+1)/BONES)),'Root'if i==0 else bone(i-1)))
 defs.append(('Head',(0,3.15,2.44),(0,4.30,2.53),'Spine'))
 limb_data=[]
 for end,t in[('Front',.18),('Back',.59)]:
  p,axis,side,up=frame(t)
  for sign,label in[(1,'L'),(-1,'R')]:
   hip=p+Vector((sign*radius(t)*.72,-.02,-.05));elbow=hip+Vector((sign*.45,-.23,-.36));wrist=elbow+Vector((sign*.15,-.36,-.21));name=end+'_'+label
   defs.extend([(name,tuple(hip),tuple(elbow),bone(int(t*BONES))),('Fore_'+name,tuple(elbow),tuple(wrist),name)]);limb_data.append((name,hip,elbow,wrist,sign))
 for sign,side in[(1,'L'),(-1,'R')]:
  defs.extend([('Whisker_'+side,(sign*.10,4.70,2.40),(sign*.99,4.90,2.24),'Head'),('WhiskerTip_'+side,(sign*.99,4.90,2.24),(sign*1.94,3.38,3.22),'Whisker_'+side)])
 A.rig(row,defs)
 white=A.material('haku_long_pearl_fur',(.77,.84,.83),.67);mane=A.material('haku_long_jade_mane',(.12,.32,.28),.80);light=A.material('haku_long_mint_locks',(.22,.43,.37),.78);dark=A.material('haku_long_deep_mane',(.075,.23,.21),.85)
 horn=A.material('haku_long_ivory_horns',(.72,.70,.54),.56);ear=A.material('haku_long_lavender_ear',(.45,.37,.45),.79);ink=A.material('haku_long_eye_ink',(.014,.027,.027),.45);iris=A.material('haku_long_green_iris',(.20,.38,.22),.33);eye=A.material('haku_long_eyeball',(.80,.85,.78),.31)
 # The body-specific painted UV is not reused on head, limbs or whiskers.
 clean=A.material('haku_long_face_fur',(.79,.85,.84),.65)
 body_mesh(white)
 # An uninterrupted low mane cage joins all the distinct swept locks.
 vertices=[];faces=[]
 for i in range(N+1):
  t=i/N;p,axis,side,up=frame(t);r=radius(t);h=(.075+.08*math.sin(math.pi*t))*min(1,r/.06)
  for u in[-1,0,1]:vertices.append(tuple(p+side*u*r*.64+up*(r*.82+h*(1-abs(u)*.45))))
 for i in range(N):
  for j in range(2):a=i*3+j;faces.append((a,a+1,a+4,a+3))
 A.mesh('unbroken jade dorsal mane undercoat',vertices,faces,dark,weight=skin)
 for i in range(92):
  t=.018+i*.0104;p=radius(t);strength=min(1,p/.09)
  for layer in[-1,0,1]:hair_lock('overlapping backward flowing mane '+str(i)+' '+str(layer),t,layer*p*.65,(.38+.16*math.sin(i*1.7)**2)*strength+.08,(.15+.08*(layer==0))*strength,.070*strength+.008,[mane,light,dark][(i+layer)%3])
 # A wolf-like long tapered skull, continuous at the neck; no round baby head.
 sections=[(3.03,.22,.21,2.46),(3.34,.30,.29,2.59),(3.61,.30,.27,2.63),(3.87,.235,.21,2.59),(4.16,.17,.15,2.49),(4.47,.13,.105,2.42),(4.72,.092,.068,2.41),(4.81,.064,.048,2.415)]
 verts=[];faces=[];uv=[];sides=56
 for i,(y,rx,rz,z)in enumerate(sections):
  for j in range(sides):a=j/sides*TAU;verts.append((rx*math.cos(a),y,z+rz*math.sin(a)));uv.append((j/sides,i/(len(sections)-1)))
 for i in range(len(sections)-1):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(range(sides-1,-1,-1)),tuple((len(sections)-1)*sides+j for j in range(sides))]);A.mesh('long tapered angular white dragon skull',verts,faces,clean,'Head',uv)
 A.orb('lavender narrow nose',(0,4.813,2.42),(.068,.023,.036),ear,'Head',32,18)
 for sign,side in[(1,'L'),(-1,'R')]:
  # Eyes are placed on the exposed tapered forehead surface, above the muzzle.
  p=(sign*.195,3.925,2.705);A.orb('slanted almond eye white '+side,p,(.095,.028,.045),eye,'Head',36,18)
  A.orb('green iris '+side,(sign*.192,3.950,2.706),(.036,.013,.034),iris,'Head',28,16);A.orb('vertical fine pupil '+side,(sign*.192,3.962,2.706),(.012,.005,.028),ink,'Head',24,14)
  A.face_line('sharp upper eyelid '+side,[(sign*.10,3.953,2.709),(sign*.18,3.967,2.753),(sign*.287,3.914,2.737)],ink,.008)
  A.panel('long swept pointed ear '+side,[(sign*.20,3.30,2.75),(sign*.62,3.00,3.43),(sign*.51,2.90,2.83)],clean,'Head',.045)
  A.panel('recessed lavender inner ear '+side,[(sign*.285,3.30,2.83),(sign*.556,3.045,3.30),(sign*.47,2.99,2.91)],ear,'Head',.014)
  A.tube('slim swept ivory brow horn '+side,[(sign*.14,3.12,2.83),(sign*.20,2.94,3.25),(sign*.29,2.64,3.70),(sign*.32,2.43,3.96)],[.055,.046,.025,.002],horn,'Head',20,8)
  A.face_line('long quiet mouth '+side,[(sign*.045,4.78,2.368),(sign*.10,4.52,2.335),(sign*.15,4.21,2.355),(sign*.20,3.98,2.395)],ink,.006)
  # Whiskers sweep in a long open loop rather than rigid horizontal antennas.
  paths=[(sign*.10,4.70,2.40),(sign*.59,4.94,2.20),(sign*1.20,4.75,2.30),(sign*1.82,4.19,2.68),(sign*1.99,3.45,3.18),(sign*1.79,3.04,3.57)]
  o=A.tube('long curled articulated whisker '+side,paths,[.020,.018,.014,.010,.006,.001],clean,'Whisker_'+side,12,12);o.vertex_groups.clear()
  groups=[o.vertex_groups.new(name=A.CTX['prefix']+n)for n in['Whisker_'+side,'WhiskerTip_'+side]]
  for v in o.data.vertices:
   mix=max(0,min(1,(abs(v.co.x)-.6)/.9));groups[0].add([v.index],1-mix,'REPLACE');groups[1].add([v.index],mix,'REPLACE')
  for j in range(8):
   x=sign*(.17+j*.032);A.tube('swept cheek fringe '+side+str(j),[(x,3.56,2.46-j*.012),(x+sign*.10,3.28,2.41-j*.016),(x+sign*.13,2.97,2.49-j*.020)],[.035,.039,.0015],clean,'Head',12,6)
 for i in range(10):
  x=(i-4.5)*.041;A.tube('long forehead flowing jade lock '+str(i),[(x,3.40,2.86),(x*1.25,3.04,3.00),(x*1.15,2.50,2.91),(x,2.10,2.63)],[.043,.066,.043,.0015],[mane,light,dark][i%3],'Head',14,7)
 for name,hip,elbow,wrist,sign in limb_data:
  A.tube('folded upper flying limb '+name,[tuple(hip),tuple(hip.lerp(elbow,.50)+Vector((sign*.03,0,.02))),tuple(elbow)],[.092,.076,.049],clean,name,22,7)
  A.tube('trailing articulated forelimb '+name,[tuple(elbow),tuple(elbow.lerp(wrist,.5)),tuple(wrist)],[.050,.041,.029],clean,'Fore_'+name,20,7)
  A.orb('small curled flying palm '+name,tuple(wrist+Vector((0,-.035,-.025))),(.065,.10,.038),clean,'Fore_'+name,24,14)
  for j in range(3):
   base=wrist+Vector(((j-1)*.053,-.04,-.025));tip=base+Vector(((j-1)*.021,-.20,.015))
   A.tube('separate backward curling finger '+name+str(j),[tuple(base),tuple(base.lerp(tip,.6)+Vector((0,0,-.025))),tuple(tip)],[.021,.018,.010],clean,'Fore_'+name,12,5)
   A.tube('pointed ivory claw '+name+str(j),[tuple(tip),tuple(tip+Vector((0,-.075,.035)))],[.013,.001],horn,'Fore_'+name,12,4)
 A.CTX['socketPoints']=((0,3.64,2.64),(0,4.78,2.37))
 A.CTX['root']['revisionReason']='Rebuilt as a long double-S flying Eastern dragon; not a scale transform of the retired quadruped-like source.'
 A.CTX['root']['bodyLengthMeters']=sum((curve((i+1)/N)-curve(i/N)).length for i in range(N))

def clips(row):
 rig=A.CTX['rig'];prefix=A.CTX['prefix'];names=[d[0]for d in A.CTX['defs']]
 for label,duration in[('idle',4.8),('walk',3.6),('greet',3.2),('parade',4.8)]:
  action=bpy.data.actions.new('haku__'+label);rig.animation_data_create();rig.animation_data.action=action
  for f in range(0,round(duration*A.FPS)+1,2):
   u=f/A.FPS/duration;phase=TAU*u;env=math.sin(math.pi*u)**2
   for b in rig.pose.bones:b.rotation_euler=(0,0,0);b.location=(0,0,0);b.scale=(1,1,1)
   def pose(n,rot=None,loc=None):
    b=rig.pose.bones[prefix+n]
    if rot is not None:b.rotation_euler=rot
    if loc is not None:b.location=loc
   amplitude=.006 if label=='idle'else .019 if label!='greet'else .010
   for i in range(BONES):pose(bone(i),(.006*math.cos(phase-i*.46)*(.3 if label=='idle' else 1),amplitude*math.sin(phase-i*.46),.004*math.sin(phase-i*.38)))
   pose('Root',loc=(0,0,.045*math.sin(phase)));pose('Head',(.025*math.sin(phase)+(.13*env if label=='greet' else 0),.012*math.sin(phase),.018*math.sin(phase)))
   for n in names:
    if n.startswith(('Front_','Back_')):
     side=1 if n.endswith('_L')else-1;lag=1 if n.startswith('Back_') else 0;pose(n,(.045*math.sin(phase+lag),.035*math.sin(phase+side*.4),side*.015*math.sin(phase)))
    elif n.startswith('Fore_'):pose(n,(.07*math.sin(phase+.8),0,0))
    elif n.startswith('WhiskerTip_'):pose(n,(.018*math.sin(phase-1.0),.025*math.sin(phase-.8),.018*math.cos(phase)))
    elif n.startswith('Whisker_'):pose(n,(.012*math.sin(phase-.6),.018*math.sin(phase-.4),.015*math.cos(phase)))
   for b in rig.pose.bones:
    b.keyframe_insert(data_path='rotation_euler',frame=f);b.keyframe_insert(data_path='location',frame=f);b.keyframe_insert(data_path='scale',frame=f)
  for slot in action.slots:
   for layer in action.layers:
    for strip in layer.strips:
     for fc in strip.channelbag(slot).fcurves:
      for k in fc.keyframe_points:k.interpolation='BEZIER'
  track=rig.animation_data.nla_tracks.new();track.name=action.name;track.strips.new(action.name,0,action)
 rig.animation_data.action=None

def render():
 layout=json.loads((A.TARGET/'layout.json').read_text(encoding='utf-8'));assert A.sha(ROOT/layout['source'])==layout['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']))
 scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=24;scene.cycles.use_denoising=True;scene.render.resolution_x=1440;scene.render.resolution_y=1000;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX'
 if A.args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for d in prefs.devices:d.use=d.type!='CPU'
  scene.cycles.device='GPU'
 world=bpy.data.worlds.new('Haku source neutral studio');world.use_nodes=True;world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.24,.31,.36,1);world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.55;scene.world=world
 data=bpy.data.cameras.new('Long-body audit camera');cam=bpy.data.objects.new(data.name,data);scene.collection.objects.link(cam);data.type='ORTHO';scene.camera=cam
 for name,power,pos,size in[('key',1700,(4,5,10),7),('rim',1900,(-5,-4,7),6),('fill',1000,(1,-6,4),5)]:
  light=bpy.data.lights.new('Haku '+name,'AREA');obj=bpy.data.objects.new(light.name,light);scene.collection.objects.link(obj);light.energy=power;light.shape='DISK';light.size=size;obj.location=pos;obj.rotation_euler=(Vector((0,0,1.9))-obj.location).to_track_quat('-Z','Y').to_euler()
 floor_mat=bpy.data.materials.new('Untextured source inspection floor');floor_mat.diffuse_color=(.10,.13,.15,1);bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.1));bpy.context.object.data.materials.append(floor_mat)
 rig=bpy.data.objects[layout['characters'][0]['rig']]
 for track in rig.animation_data.nla_tracks:track.mute=True
 records=[]
 for name,offset,clip,at in[('front',(0,15,4.2),'idle',0),('side',(16,-.6,4.5),'idle',0),('three-quarter',(12,10,6),'walk',.9),('greet',(11,9,5),'greet',1.2)]:
  rig.animation_data.action=bpy.data.actions['haku__'+clip];scene.frame_set(round(at*A.FPS));target=Vector((0,-.65,2.05));cam.location=target+Vector(offset);cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();data.ortho_scale=12.8 if name!='front' else 7.3
  path=A.TARGET/('haku-source-'+name+'.png');scene.render.filepath=str(path);bpy.ops.render.render(write_still=True);records.append({'id':'haku','view':name,'clip':clip,'clipTime':at,'path':path.relative_to(ROOT).as_posix(),'sha256':A.sha(path),'actualBlenderRender':True,'sourceSha256':layout['sourceSha256']})
 A.write(A.TARGET/'render-index.json',{'scope':'Actual front, side, three-quarter flight and greeting source renders; no integrated game or final original-film likeness approval.', 'records':records})

A.RECIPES={'haku':build_haku};A.BATCH=['haku'];A.clips=clips
if A.args.render_only:render()
else:A.build()
