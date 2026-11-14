"""Reference-reviewed fan parade performers, authored in editable Blender.

No generic human is relabelled as an IP character. Only the specifically
implemented, actually referenced eight designs in BATCH are exported. The
remaining roster entries stay pending until they have a real authoring recipe.
"""
from pathlib import Path
import bpy,argparse,datetime,hashlib,json,math,sys
import numpy as np
from mathutils import Vector,Matrix
from mathutils.kdtree import KDTree
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/parade-cast-f'
P=argparse.ArgumentParser();P.add_argument('--render-only',action='store_true');P.add_argument('--export-only',action='store_true');P.add_argument('--gpu',action='store_true');P.add_argument('--batch',default='first-05');P.add_argument('--characters',default='');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
BATCH=['totoro','totoro-small','kodama','jiji','calcifer','turnip-head','oshira','boh'];TAU=math.tau;FPS=30;PARTS=[];M={};CTX={};TARGET=OUT/args.batch

def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,data):Path(p).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def empty(name,parent=None):
 o=bpy.data.objects.new(name,None);bpy.context.scene.collection.objects.link(o);o.parent=parent;return o
def material(name,color,rough=.78,emission=0):
 if name in M:return M[name]
 m=bpy.data.materials.new('PARADE_'+name);m.use_nodes=True;n=m.node_tree.nodes;l=m.node_tree.links;bs=n.get('Principled BSDF');bs.inputs['Roughness'].default_value=rough;bs.inputs['Specular IOR Level'].default_value=.25
 size=256;u,v=np.meshgrid(np.arange(size)/size,np.arange(size)/size);grain=.98+.012*np.sin(u*TAU*79)*np.cos(v*TAU*97)+.012*np.sin((u+v)*TAU*11)
 def image(channel,pixels,noncolor=False):
  a=np.ones((size,size,4),np.float32);a[:,:,:3]=pixels;im=bpy.data.images.new(name+'_'+channel,width=size,height=size,alpha=True)
  if noncolor:im.colorspace_settings.name='Non-Color'
  im.pixels.foreach_set(a.ravel());im.file_format='PNG';im.filepath_raw=str(TARGET/'textures'/(name+'_'+channel+'.png'));im.save();im.pack();tex=n.new('ShaderNodeTexImage');tex.image=im;return tex
 b=image('basecolor',np.stack([color[i]*grain for i in range(3)],axis=-1));l.new(b.outputs['Color'],bs.inputs['Base Color'])
 r=image('roughness',np.repeat(np.clip(rough+(grain-.98)*.5,0,1)[:,:,None],3,axis=2),True);l.new(r.outputs['Color'],bs.inputs['Roughness'])
 normal=image('normal',np.stack([.5+.02*np.sin(u*TAU*79),.5+.02*np.cos(v*TAU*97),np.ones_like(u)],axis=-1),True);nm=n.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=.25;l.new(normal.outputs['Color'],nm.inputs['Color']);l.new(nm.outputs['Normal'],bs.inputs['Normal'])
 if emission:bs.inputs['Emission Color'].default_value=(*color,1);bs.inputs['Emission Strength'].default_value=emission
 M[name]=m;return m

def mesh(name,verts,faces,mat,bone='Spine',uv=None,weight=None):
 name=CTX['id']+'__'+name;data=bpy.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update();o=bpy.data.objects.new(name,data);bpy.context.scene.collection.objects.link(o);o.parent=CTX['root'];data.materials.append(mat)
 layer=data.uv_layers.new(name='AuthoredUV')
 for loop in data.loops:
  p=data.vertices[loop.vertex_index].co;layer.data[loop.index].uv=uv[loop.vertex_index]if uv else(p.x*.7+p.y*.27,p.z*.7+p.y*.17)
 for p in data.polygons:p.use_smooth=True
 mod=o.modifiers.new('Native skeletal performance','ARMATURE');mod.object=CTX['rig'];groups={}
 for i,p in enumerate(verts):
  ws=weight(p)if weight else{bone:1}
  for b,w in ws.items():
   if w<=0:continue
   key=CTX['prefix']+b;g=groups.setdefault(key,o.vertex_groups.get(key)or o.vertex_groups.new(name=key));g.add([i],w,'REPLACE')
 o['designIdentity']=CTX['id'];o['referenceSource']='official stills in roster.referenceImages';PARTS.append(o);return o
def orb(name,p,r,mat,bone='Spine',sides=32,rows=18,weight=None):
 verts=[];faces=[];uv=[]
 for i in range(rows+1):
  a=.0001+(math.pi-.0002)*i/rows
  for j in range(sides):b=j/sides*TAU;verts.append((p[0]+r[0]*math.sin(a)*math.cos(b),p[1]+r[1]*math.sin(a)*math.sin(b),p[2]+r[2]*math.cos(a)));uv.append((j/sides,i/rows))
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 return mesh(name,verts,faces,mat,bone,uv,weight)
def tube(name,points,radii,mat,bone='Spine',sides=16,steps=3):
 if isinstance(radii,(float,int)):radii=[radii]*len(points)
 pp=[Vector(p)for p in points];centres=[];rs=[]
 for i in range(len(pp)-1):
  a,b,c,d=pp[max(0,i-1)],pp[i],pp[i+1],pp[min(len(pp)-1,i+2)]
  for j in range(steps):
   t=j/steps;centres.append(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t));rs.append(radii[i]*(1-t)+radii[i+1]*t)
 centres.append(pp[-1]);rs.append(radii[-1]);verts=[];faces=[];uv=[]
 previous=None
 for i,p in enumerate(centres):
  axis=(centres[min(i+1,len(centres)-1)]-centres[max(0,i-1)]).normalized();ref=Vector((0,0,1))if abs(axis.z)<.95 else Vector((0,1,0));x=(previous-axis*previous.dot(axis)).normalized()if previous is not None else axis.cross(ref).normalized();y=axis.cross(x).normalized();previous=x
  for j in range(sides):v=p+rs[i]*(x*math.cos(j/sides*TAU)+y*math.sin(j/sides*TAU));verts.append(tuple(v));uv.append((j/sides,i/max(1,len(centres)-1)))
 for i in range(len(centres)-1):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(range(sides-1,-1,-1)),tuple((len(centres)-1)*sides+j for j in range(sides))]);return mesh(name,verts,faces,mat,bone,uv)
def loft(name,profiles,mat,bone='Spine',folds=0,sides=48,weight=None):
 verts=[];faces=[];uv=[];rings=[]
 for i in range(len(profiles)-1):
  a,b,c,d=[profiles[k]for k in[max(0,i-1),i,i+1,min(len(profiles)-1,i+2)]]
  for j in range(4):
   t=j/4;value=tuple(.5*(2*b[k]+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(-a[k]+3*b[k]-3*c[k]+d[k])*t*t*t)for k in range(4));rings.append((value[0],max(.001,value[1]),max(.001,value[2]),value[3]))
 rings.append(profiles[-1])
 for i,(z,rx,ry,cy)in enumerate(rings):
  for j in range(sides):a=j/sides*TAU;f=1+folds*math.sin(a*9+z*2.5);verts.append((rx*math.cos(a)*f,cy+ry*math.sin(a)*f,z));uv.append((j/sides,i/max(1,len(rings)-1)))
 for i in range(len(rings)-1):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(range(sides-1,-1,-1)),tuple((len(rings)-1)*sides+j for j in range(sides))]);return mesh(name,verts,faces,mat,bone,uv,weight)
def panel(name,points,mat,bone='Spine',thickness=.012):
 o=mesh(name,points,[tuple(range(len(points)))],mat,bone);solid=o.modifiers.new('Real edge thickness','SOLIDIFY');solid.thickness=thickness;solid.offset=0;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_move_up(modifier=solid.name);bpy.ops.object.modifier_apply(modifier=solid.name);return o
def surface_patch(name,profiles,center,rx,rz,mat,bone='Spine'):
 # A thin colored surface follows the actual body cross section. It cannot
 # bulge into a separate oval plate or cover a face above the intended belly.
 verts=[];faces=[];uv=[];sides=64;rows=10
 for i in range(rows+1):
  r=max(.001,i/rows)
  for j in range(sides):
   a=j/sides*TAU;x=center[0]+r*rx*math.cos(a);z=center[1]+r*rz*math.sin(a);k=next((q for q in range(len(profiles)-1)if profiles[q][0]<=z<=profiles[q+1][0]),len(profiles)-2);lo,hi=profiles[k],profiles[k+1];t=max(0,min(1,(z-lo[0])/max(.001,hi[0]-lo[0])));width=lo[1]*(1-t)+hi[1]*t;depth=lo[2]*(1-t)+hi[2]*t;cy=lo[3]*(1-t)+hi[3]*t;y=cy+depth*math.sqrt(max(.001,1-(x/width)**2))+.008;verts.append((x,y,z));uv.append((.5+x/(rx*2),.5+(z-center[1])/(rz*2)))
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 return mesh(name,verts,faces,mat,bone,uv)
def fuse_parts(mat,voxel=.02):
 objects=[o for o in PARTS if o.parent==CTX['root']and o.data.materials[0]==mat]
 if len(objects)<2:return
 points=[];weights=[]
 for o in objects:
  for v in o.data.vertices:points.append(o.matrix_world@v.co);weights.append({o.vertex_groups[g.group].name:g.weight for g in v.groups})
 tree=KDTree(len(points))
 for i,p in enumerate(points):tree.insert(p,i)
 tree.balance();PARTS[:]=[o for o in PARTS if o not in objects];bpy.ops.object.select_all(action='DESELECT')
 for o in objects:o.select_set(True)
 bpy.context.view_layer.objects.active=objects[0];bpy.ops.object.join();o=bpy.context.object;o.name=CTX['id']+'__continuous_'+mat.name
 for mod in list(o.modifiers):o.modifiers.remove(mod)
 remesh=o.modifiers.new('Sculpted continuous connected volume','REMESH');remesh.mode='VOXEL';remesh.voxel_size=voxel;remesh.use_smooth_shade=True;bpy.ops.object.modifier_apply(modifier=remesh.name);smooth=o.modifiers.new('Gentle surface relaxation','SMOOTH');smooth.factor=.5;smooth.iterations=3;bpy.ops.object.modifier_apply(modifier=smooth.name)
 o.vertex_groups.clear();groups={};uv=o.data.uv_layers.new(name='AuthoredContinuousUV')
 for v in o.data.vertices:
  _,index,_=tree.find(o.matrix_world@v.co)
  for key,w in weights[index].items():
   g=groups.setdefault(key,o.vertex_groups.get(key)or o.vertex_groups.new(name=key));g.add([v.index],w,'REPLACE')
 for p in o.data.polygons:p.use_smooth=True
 for loop in o.data.loops:p=o.data.vertices[loop.vertex_index].co;uv.data[loop.index].uv=(p.x*.7+p.y*.27,p.z*.7+p.y*.17)
 arm=o.modifiers.new('Native weighted continuous skin','ARMATURE');arm.object=CTX['rig'];PARTS.append(o);return o
def cylindrical_paint(o,mat,profiles,height,base,patch,center,radii,arrows=False):
 # Original bitmap color artwork is painted in the actual skin UVs. No raised
 # belly plates or intersection-prone overlapping color shells are needed.
 layer=o.data.uv_layers.active
 for loop in o.data.loops:
  p=o.data.vertices[loop.vertex_index].co;layer.data[loop.index].uv=((math.atan2(p.y,p.x)/TAU)%1,p.z/height)
 size=1024;u,v=np.meshgrid((np.arange(size)+.5)/size,(np.arange(size)+.5)/size);angle=u*TAU;z=v*height;rx=np.interp(z,[p[0]for p in profiles],[p[1]for p in profiles]);ry=np.interp(z,[p[0]for p in profiles],[p[2]for p in profiles]);radius=1/np.sqrt((np.cos(angle)/np.maximum(.001,rx))**2+(np.sin(angle)/np.maximum(.001,ry))**2);x=radius*np.cos(angle)
 mask=(np.sin(angle)>0)&((x/radii[0])**2+((z-center)/radii[1])**2<1);a=np.ones((size,size,4),np.float32);grain=.98+.012*np.sin(u*TAU*79)*np.cos(v*TAU*97);a[:,:,:3]=np.array(base)[None,None,:]*grain[:,:,None]
 for i in range(3):a[:,:,i]=np.where(mask,patch[i]*grain,a[:,:,i])
 if arrows:
  for zz,count,width in[(1.10,3,.30),(.91,4,.36)]:
   for k in range(count):
    cx=(k-(count-1)/2)*width*.75;arrow=(abs(x-cx)<.075)&(abs(z-(zz+.022-abs(x-cx)*1.05))<.017)&mask
    for i in range(3):a[:,:,i]=np.where(arrow,base[i]*grain,a[:,:,i])
 im=next(n.image for n in mat.node_tree.nodes if n.type=='TEX_IMAGE'and n.image.name.endswith('_basecolor'))
 if im.packed_file:im.unpack(method='REMOVE')
 im.scale(size,size);im.pixels.foreach_set(a.ravel());im.save();im.pack()
def rig(row,defs):
 prefix='C_'+row['id'].replace('-','_')+'_';root=empty(row['characterRoot']);data=bpy.data.armatures.new(row['rig']);r=bpy.data.objects.new(row['rig'],data);bpy.context.scene.collection.objects.link(r);r.parent=root;bpy.context.view_layer.objects.active=r;r.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for name,h,t,parent in defs:
  b=data.edit_bones.new(prefix+name);b.head=h;b.tail=t
  if parent:b.parent=data.edit_bones[prefix+parent]
 bpy.ops.object.mode_set(mode='OBJECT');r.select_set(False)
 for b in r.pose.bones:b.rotation_mode='XYZ'
 CTX.clear();CTX.update(id=row['id'],root=root,rig=r,prefix=prefix,defs=defs)
 return r
def simple_rig(row,body=.6,head=1,arms=.4,legs=.3):
 defs=[('Root',(0,0,0),(0,0,.1),None),('Spine',(0,0,body*.7),(0,0,body),'Root'),('Head',(0,0,body),(0,0,head),'Spine')]
 for s,x in[('L',arms),('R',-arms)]:defs.extend([('Arm_'+s,(x*.8,0,body),(x,0,body*.65),'Spine'),('Leg_'+s,(x*.4,0,legs),(x*.4,.02,.08),'Root')])
 return rig(row,defs)
def eye(name,p,r=.05,iris=.022,white=None,dark=None,bone='Head'):
 white=white or material('eye_white',(.83,.82,.71),.4);dark=dark or material('ink',(.012,.015,.018),.35);orb(name+' white',p,(r,r*.38,r),white,bone,28,14);orb(name+' pupil',(p[0],p[1]+r*.32,p[2]),(iris,r*.17,iris),dark,bone,24,12)
def face_line(name,points,mat,r=.008,bone='Head'):return tube(name,points,r,mat,bone,8,3)

def totoro(row,small=False):
 h=row['height'];f=h/2.15;simple_rig(row,1.12*f,1.75*f,.61*f,.30*f)
 grey=material('totoro_fur',(.32,.34,.33));cream=material('totoro_cream',(.77,.72,.53));ink=material('ink',(.012,.015,.018),.3);green=material('leaf',(.16,.33,.08));body=material('small_totoro_white',(.84,.84,.73))if small else grey
 def sc(p):return tuple(x*f for x in p)
 def blend(p):w=max(0,min(1,(p[2]/f-1.30)/.40));return{'Spine':1-w,'Head':w}
 loft('specific pear silhouette',[(z*f,x*f,y*f,c*f)for z,x,y,c in[(.08,.27,.25,0),(.21,.51,.38,0),(.53,.67,.48,0),(.90,.70,.51,0),(1.22,.65,.47,0),(1.52,.52,.36,0),(1.72,.36,.28,0),(1.81,.12,.14,0),(1.82,.015,.02,0)]],body,weight=blend,sides=64)
 for s,x in[('L',1),('R',-1)]:
  tube('long tapered ear '+s,[sc((x*.28,0,1.65)),sc((x*.35,0,1.92)),sc((x*.36,.01,2.15))],[.10*f,.087*f,.007*f],body,'Head',20,4)
  eye('round eye '+s,sc((x*.25,.329,1.52)),.075*f,.023*f)
  if not small:
   tube('heavy low arm '+s,[sc((x*.53,0,1.19)),sc((x*.69,.01,.87)),sc((x*.68,.14,.68))],[.14*f,.15*f,.10*f],grey,'Arm_'+s,24,4)
   for j in range(3):tube('arm ivory claw '+s+str(j),[sc((x*.68+(j-1)*.06,.16,.69)),sc((x*.68+(j-1)*.055,.22,.62))],[.027*f,.003*f],cream,'Arm_'+s,10,2)
   orb('wide short foot '+s,sc((x*.25,.12,.09)),sc((.21,.29,.10)),grey,'Leg_'+s,28,14)
   for j in range(3):tube('foot claw '+s+str(j),[sc((x*.25+(j-1)*.09,.34,.075)),sc((x*.25+(j-1)*.08,.42,.055))],[.035*f,.004*f],cream,'Leg_'+s,10,2)
   for j in range(3):face_line('long whisker '+s+str(j),[sc((x*.37,.30,1.36-j*.07)),sc((x*.68,.31,1.38-j*.09)),sc((x*.94,.30,1.46-j*.12))],ink,.006*f)
  else:orb('small body low foot '+s,sc((x*.24,.14,.09)),sc((.16,.22,.09)),body,'Leg_'+s,24,12)
 orb('small dark nose',sc((0,.423 if not small else .373,1.39)),sc((.073,.04,.033)),ink,'Head',24,12)
 if not small:
  orb('closed ivory smile',sc((0,.46,1.255)),sc((.30,.046,.075)),cream,'Head',40,16)
  for i in range(-3,4):face_line('tooth subtle separation '+str(i),[sc((i*.075,.501,1.20)),sc((i*.075,.506,1.30))],ink,.0045*f)
  panel('actual leaf on head',[sc((-.27,.01,1.81)),sc((-.10,.20,1.86)),sc((.24,.08,1.81)),sc((.10,-.17,1.82))],green,'Head',.015*f)
 fused=fuse_parts(body,.014*f)
 if not small:cylindrical_paint(fused,body,[(.08,.27,.25,0),(.21,.51,.38,0),(.53,.67,.48,0),(.90,.70,.51,0),(1.22,.65,.47,0),(1.52,.52,.36,0),(1.72,.36,.28,0),(1.82,.015,.02,0)],2.15,(.32,.34,.33),(.77,.72,.53),.70,(.53,.52),True)

def kodama(row):
 simple_rig(row,.42,.70,.12,.20);white=material('kodama_bone',(.78,.82,.70));dark=material('kodama_deep_holes',(.035,.07,.07),.95)
 loft('bean body',[(.16,.09,.065,0),(.28,.10,.075,0),(.44,.075,.07,0),(.50,.06,.05,0)],white,sides=36)
 orb('asymmetric tilted head',(-.022,.015,.665),(.215,.135,.19),white,'Head',40,24)
 for s,x in[('L',.085),('R',-.085)]:
  tube('slender curved arm '+s,[(x,.0,.44),(x*1.30,.03,.33),(x*1.45,.04,.25)],[.033,.027,.025],white,'Arm_'+s,18,4)
  tube('soft bent leg '+s,[(x*.65,0,.22),(x*.72,.02,.13),(x*.80,.035,.065)],[.041,.037,.034],white,'Leg_'+s,18,4);orb('soft foot '+s,(x*.8,.065,.045),(.045,.075,.045),white,'Leg_'+s,24,12)
 for name,p,r in[('large eccentric eye',(.065,.147,.68),(.055,.023,.063)),('small offcentre eye',(-.10,.135,.72),(.033,.025,.039)),('low small mouth',(-.06,.145,.586),(.030,.024,.033))]:orb(name,p,r,dark,'Head',28,16)
 fuse_parts(white,.009)

def jiji(row):
 defs=[('Root',(0,0,0),(0,0,.08),None),('Spine',(0,-.12,.18),(0,.14,.27),'Root'),('Head',(0,.12,.27),(0,.22,.47),'Spine'),('Tail',(0,-.25,.23),(0,-.46,.40),'Spine'),('TailTip',(0,-.46,.40),(.08,-.58,.57),'Tail')]
 for s,x in[('L',.072),('R',-.072)]:
  for e,y in[('Front',.13),('Back',-.17)]:defs.append((e+'_'+s,(x,y,.24),(x,y,.045),'Spine'))
 rig(row,defs);black=material('jiji_near_black',(.019,.025,.035));pink=material('jiji_ear_inside',(.29,.17,.23));nose=material('jiji_nose',(.09,.08,.10));eyeWhite=material('jiji_eye_cream',(.88,.86,.72),.5)
 orb('specific slender cat torso',(0,-.03,.245),(.11,.235,.15),black,'Spine',40,22);orb('large triangular cat head',(0,.20,.40),(.145,.13,.14),black,'Head',40,24)
 for s,x in[('L',.1),('R',-.1)]:
  panel('pointed volumetric outer ear '+s,[(x-.075,.19,.48),(x+.065,.18,.49),(x*1.31,.16,.66)],black,'Head',.045)
  panel('small inner ear '+s,[(x-.044,.215,.49),(x+.033,.21,.50),(x*1.24,.195,.605)],pink,'Head',.008)
  eye('huge cream eye '+s,(x*.71,.318,.425),.065,.019,eyeWhite,black)
  for e,y in[('Front',.14),('Back',-.18)]:tube('slender real cat leg '+e+s,[(x*.73,y,.25),(x*.74,y,.12),(x*.74,y+.025,.032)],[.034,.027,.026],black,e+'_'+s,18,4);orb('cat paw '+e+s,(x*.74,y+.04,.027),(.037,.066,.027),black,e+'_'+s,22,12)
 orb('small triangular nose',(0,.344,.367),(.025,.018,.018),nose,'Head',20,12)
 tube('long upright curved tail',[(0,-.24,.24),(0,-.40,.31),(.025,-.50,.45),(.08,-.54,.57),(.10,-.48,.61)],[.035,.030,.026,.023,.014],black,'Tail',18,5)
 fuse_parts(black,.006)

def calcifer(row):
 simple_rig(row,.40,.75,.33,.15);orange=material('calcifer_orange',(.92,.22,.025),.45,.6);gold=material('calcifer_gold_core',(.96,.63,.055),.45,.4);red=material('calcifer_inner_mouth',(.43,.065,.025),.6,.1);wood=material('calcifer_burnt_log',(.15,.065,.025),.9)
 loft('sculpted living flame body',[(.16,.10,.11,0),(.28,.29,.15,0),(.48,.35,.19,0),(.68,.29,.15,0),(.86,.19,.10,0),(.99,.08,.04,0),(1.05,.003,.003,0)],orange,sides=56,folds=.06)
 for x,z,length in[(-.23,.63,.26),(.19,.73,.24),(-.12,.82,.25),(.28,.44,.22)]:tube('distinct flame tongue '+str(x),[(x,0,z),(x*1.2,.01,z+length*.5),(x*.8,.01,z+length)],[.11,.07,.003],orange,'Head',20,5)
 for s,x in[('L',.28),('R',-.28)]:
  tube('raised fire arm '+s,[(x,.02,.48),(x*1.50,.03,.61),(x*1.72,.04,.68)],[.075,.05,.012],gold,'Arm_'+s,18,4)
  for j in range(3):tube('fire finger '+s+str(j),[(x*1.48,.03,.61),(x*(1.70+j*.09),.03,.67+(j-1)*.065)],[.030,.002],gold,'Arm_'+s,10,3)
 eye('left broad eye',(-.13,.209,.65),.071,.025);eye('right broad eye',(.13,.209,.65),.071,.025)
 orb('curved red open smile',(0,.211,.405),(.17,.024,.065),red,'Head',32,16)
 for j in range(3):tube('actual charred log '+str(j),[(-.35,-.09+j*.08,.075),(.35,.08-j*.08,.075)],.065,wood,'Root',18,4)
 fused=fuse_parts(orange,.009);cylindrical_paint(fused,orange,[(.16,.10,.11,0),(.28,.29,.15,0),(.48,.35,.19,0),(.68,.29,.15,0),(.86,.19,.10,0),(1.05,.003,.003,0)],1.10,(.92,.22,.025),(.96,.63,.055),.46,(.28,.28))

def turnip(row):
 # The official frame shows a black suit, blue waistcoat and purple bow. This
 # recipe follows those observed colors, not the initial roster shorthand.
 defs=[('Root',(0,0,0),(0,0,.1),None),('Spine',(0,0,.95),(0,0,1.53),'Root'),('Head',(0,0,1.53),(0,0,1.87),'Spine'),('Arm_L',(.22,0,1.46),(.76,0,1.51),'Spine'),('Arm_R',(-.22,0,1.46),(-.76,0,1.51),'Spine'),('Leg_L',(0,0,.97),(0,0,.15),'Root'),('Leg_R',(.04,0,.97),(.04,0,.15),'Root')];rig(row,defs)
 cloth=material('turnip_black_wool',(.055,.035,.052));blue=material('turnip_blue_waistcoat',(.15,.26,.37));purple=material('turnip_purple_bow',(.27,.18,.35));cream=material('turnip_root_skin',(.79,.77,.62));wood=material('turnip_branch',(.20,.105,.045));ink=material('ink',(.012,.015,.018),.35);pink=material('turnip_hat_band',(.46,.21,.28))
 tube('single wooden support pole',[(0,0,.04),(0,0,.98)],[.025,.034],wood,'Leg_L',20,8)
 loft('fitted black tailcoat torso',[(.92,.12,.09,0),(1.12,.20,.12,0),(1.40,.23,.13,0),(1.49,.16,.10,0)],cloth,sides=40)
 panel('blue waistcoat with real seam',[(-.12,.13,1.40),(.12,.13,1.40),(.10,.145,1.03),(0,.16,.98),(-.10,.145,1.03)],blue,thickness=.014)
 for x in[-1,1]:
  panel('long separate flapping coat tail '+str(x),[(x*.06,-.075,1.05),(x*.21,-.10,1.14),(x*.39,-.11,.65),(x*.17,-.08,.72)],cloth,thickness=.02)
  panel('tailcoat lapel '+str(x),[(x*.035,.14,1.47),(x*.18,.13,1.40),(x*.10,.17,1.19)],cloth,thickness=.025)
  tube('slender outspread sleeve '+str(x),[(x*.2,0,1.42),(x*.48,.01,1.48),(x*.73,.025,1.50)],[.075,.06,.042],cloth,'Arm_L'if x>0 else'Arm_R',20,5)
  tube('white cuff '+str(x),[(x*.70,.025,1.50),(x*.77,.025,1.51)],[.047,.049],cream,'Arm_L'if x>0 else'Arm_R',18,3)
  for j in range(4):tube('distinct long glove fingers '+str(x)+str(j),[(x*.77,.025,1.51),(x*(.92+j*.022),.06+(j-1.5)*.035,1.51+(j-1.5)*.02)],[.019,.008],cream,'Arm_L'if x>0 else'Arm_R',10,3)
  orb('purple bow loop '+str(x),(x*.10,.18,1.45),(.10,.045,.075),purple,'Spine',28,16)
 orb('bow centre',(0,.21,1.45),(.045,.035,.05),purple,'Spine',24,12)
 for z in[1.15,1.29]:orb('waistcoat gold button '+str(z),(0,.17,z),(.015,.008,.015),material('old_gold',(.58,.40,.13),.45),'Spine',16,8)
 loft('sculpted radish head',[(1.54,.07,.07,0),(1.59,.16,.13,0),(1.72,.20,.16,0),(1.84,.17,.145,0),(1.88,.11,.10,0)],cream,'Head',sides=48)
 for x in[-.075,.075]:orb('simple eye '+str(x),(x,.153,1.76),(.014,.009,.021),ink,'Head',20,12)
 face_line('wide curved smile',[(-.12,.148,1.70),(-.07,.167,1.66),(0,.173,1.65),(.07,.167,1.66),(.12,.148,1.70)],ink,.007)
 orb('actual tall hat brim',(0,0,1.87),(.31,.24,.029),cloth,'Head',48,12);loft('actual very tall hat crown',[(1.88,.135,.125,0),(2.03,.13,.12,0),(2.22,.14,.13,0)],cloth,'Head',sides=40);loft('pink fabric hat band',[(1.88,.14,.13,0),(1.95,.14,.13,0)],pink,'Head',sides=40)
 tube('single top shoot',[(0,0,2.22),(.025,.01,2.30),(.02,.03,2.37)],[.014,.01,.003],wood,'Head',12,3)

def oshira(row):
 simple_rig(row,1.15,1.88,.70,.3);white=material('oshira_radish_white',(.82,.81,.69));red=material('oshira_red_bowl',(.57,.06,.035),.6);ink=material('ink',(.012,.015,.018),.35)
 loft('huge asymmetric radish torso',[(.10,.25,.25,0),(.25,.49,.36,0),(.75,.65,.45,0),(1.25,.61,.42,0),(1.62,.49,.36,0),(1.88,.39,.30,0)],white,sides=64)
 orb('wide gentle head',(0,.0,1.74),(.47,.35,.35),white,'Head',48,28)
 for s,x in[('L',1),('R',-1)]:
  tube('low soft side arm '+s,[(x*.53,.0,1.40),(x*.71,.01,1.04),(x*.70,.12,.71)],[.18,.17,.12],white,'Arm_'+s,24,5);orb('radish short foot '+s,(x*.27,.12,.105),(.22,.30,.11),white,'Leg_'+s,28,14)
  orb('tiny calm eye '+s,(x*.15,.337,1.78),(.033,.014,.017),ink,'Head',24,12)
  for j in range(3):face_line('fine cheek whisker '+s+str(j),[(x*.26,.29,1.67-j*.045),(x*.39,.28,1.70-j*.06)],ink,.007)
 orb('red shallow bowl brim',(0,-.01,2.01),(.55,.39,.035),red,'Head',56,14);loft('red bowl upturned dome',[(2.01,.43,.30,-.01),(2.10,.34,.23,-.01),(2.14,.06,.05,-.01)],red,'Head',sides=48)
 face_line('tiny closed mouth',[(-.055,.361,1.62),(0,.366,1.61),(.055,.361,1.62)],ink,.009)
 fuse_parts(white,.018)

def boh(row):
 simple_rig(row,.66,1.31,.40,.30);skin=material('boh_warm_skin',(.77,.55,.35),.72);red=material('boh_red_bib',(.65,.075,.045));ivory=material('boh_bib_ink',(.83,.83,.69));ink=material('boh_soft_face',(.16,.09,.06),.8)
 orb('large baby belly',(0,0,.57),(.40,.27,.43),skin,'Spine',48,28);orb('oversized bald baby head',(0,.01,1.07),(.45,.31,.43),skin,'Head',56,32)
 for s,x in[('L',1),('R',-1)]:
  orb('soft large cheek '+s,(x*.235,.20,.93),(.17,.075,.14),skin,'Head',32,20);orb('round low ear '+s,(x*.428,.025,1.01),(.065,.045,.11),skin,'Head',28,16)
  tube('thick rounded infant arm '+s,[(x*.30,0,.75),(x*.46,.01,.59),(x*.48,.12,.42)],[.13,.14,.10],skin,'Arm_'+s,28,5);orb('baby hand '+s,(x*.47,.14,.40),(.10,.11,.085),skin,'Arm_'+s,28,16)
  tube('short infant leg '+s,[(x*.20,0,.34),(x*.24,.02,.19),(x*.24,.1,.10)],[.14,.13,.10],skin,'Leg_'+s,28,4);orb('baby foot '+s,(x*.24,.14,.085),(.12,.20,.09),skin,'Leg_'+s,28,16)
  eye('baby small eye '+s,(x*.17,.29,1.075),.038,.021)
  face_line('arched eyebrow '+s,[(x*.11,.29,1.17),(x*.18,.285,1.19),(x*.25,.26,1.16)],ink,.012)
 orb('short baby nose',(0,.32,1.015),(.055,.045,.037),skin,'Head',28,16);face_line('mild infant smile',[(-.09,.305,.882),(0,.34,.87),(.09,.305,.882)],ink,.009)
 # The bib is an actual fitted cloth panel. Its white 坊 is mesh text, not a
 # label floating above an otherwise unrelated mannequin.
 orb('red curved bib front',(0,.246,.55),(.35,.055,.35),red,'Spine',48,28)
 for x in[-1,1]:tube('bib shoulder cord '+str(x),[(x*.29,.14,.80),(x*.19,.25,.83)],[.022,.02],red,'Spine',12,3)
 font=bpy.data.curves.new('Boh original bib character','FONT');font.body='坊';font.size=.42;font.align_x='CENTER';font.align_y='CENTER'
 for p in[Path('C:/Windows/Fonts/msyh.ttc'),Path('C:/Windows/Fonts/simhei.ttf')]:
  if p.exists():font.font=bpy.data.fonts.load(str(p));break
 o=bpy.data.objects.new('boh__actual_bib_character',font);bpy.context.scene.collection.objects.link(o);o.location=(0,.308,.56);o.rotation_euler=(math.pi/2,0,0);o.scale.x=-1;o.data.extrude=.001;bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o;bpy.ops.object.convert(target='MESH');o=bpy.context.object;bpy.ops.object.transform_apply(location=True,rotation=True,scale=True);o.parent=CTX['root'];o.data.materials.append(ivory);g=o.vertex_groups.new(name=CTX['prefix']+'Spine');g.add(list(range(len(o.data.vertices))),1,'REPLACE');mod=o.modifiers.new('Bib skeletal motion','ARMATURE');mod.object=CTX['rig'];uv=o.data.uv_layers.new(name='AuthoredUV')
 for loop in o.data.loops:uv.data[loop.index].uv=(.5,.5)
 PARTS.append(o)
 fuse_parts(skin,.012)

RECIPES={'totoro':lambda r:totoro(r),'totoro-small':lambda r:totoro(r,True),'kodama':kodama,'jiji':jiji,'calcifer':calcifer,'turnip-head':turnip,'oshira':oshira,'boh':boh}

def clips(row):
 r=CTX['rig'];prefix=CTX['prefix'];defs=CTX['defs'];names=[d[0]for d in defs]
 for label,duration in[('idle',4),('walk',1.2),('greet',2.2),('parade',2.4)]:
  name=row['id']+'__'+label;action=bpy.data.actions.new(name);r.animation_data_create();r.animation_data.action=action
  for f in range(0,int(duration*FPS)+1,3):
   t=f/FPS;u=t/duration;wave=math.sin(u*TAU);envelope=math.sin(u*math.pi)**2
   for b in r.pose.bones:b.rotation_euler=(0,0,0);b.location=(0,0,0);b.scale=(1,1,1)
   def setb(n,rot=None,loc=None):
    if n not in names:return
    b=r.pose.bones[prefix+n]
    if rot:b.rotation_euler=rot
    if loc:b.location=loc
   if label=='idle':setb('Spine',loc=(0,0,.007*wave));setb('Head',rot=(.012*wave,0,.018*wave))
   elif label=='greet':setb('Head',rot=(.12*envelope,0,.11*envelope*wave));setb('Arm_L',rot=(.12*envelope,.05*envelope,.5*envelope));setb('Fore_L',rot=(-.35*envelope,0,0));setb('Spine',rot=(.035*envelope,0,0))
   else:
    for n in names:
     if n.startswith(('Leg_','Front_','Back_')):
      sign=1 if n.endswith('L')else-1
      if n.startswith('Back_'):sign*=-1
      if n.startswith('Leg_')and len(n.split('_'))>2 and n.split('_')[1].isdigit()and int(n.split('_')[1])%2:sign*=-1
      setb(n,rot=(wave*.30*sign,0,0))
     if n.startswith('Arm_'):setb(n,rot=(-wave*.16*(1 if n.endswith('L')else-1),0,0))
     if n.startswith('Segment_'):setb(n,rot=(.025*math.sin(u*TAU+int(n.split('_')[1])*.6),.018*math.cos(u*TAU+int(n.split('_')[1])*.6),0))
     if n.startswith('Shin_'):setb(n,rot=(max(0,-wave*(1 if n.endswith('L')else-1))*.38,0,0))
     if n.startswith('Coat_'):setb(n,rot=(.035*math.sin(u*TAU+(.6 if n.endswith('L')else-.6)),0,.025*wave))
    setb('Spine',loc=(0,0,.015*math.sin(u*TAU*2)**2));setb('Head',rot=(.025*wave,0,.025*wave))
    if 'Tail'in names:setb('Tail',rot=(0,0,.16*wave))
   if row['id']=='kodama':setb('Head',rot=(.03*wave,.06*wave,.19*math.sin(u*TAU*2)))
   if row['id']=='calcifer':setb('Head',loc=(.02*wave,0,.025*math.sin(u*TAU*2)));setb('Arm_L',rot=(.12*wave,0,.12*wave));setb('Arm_R',rot=(-.1*wave,0,-.12*wave))
   if row['id']=='turnip-head'and label in['walk','parade']:setb('Root',loc=(0,0,.10*max(0,math.sin(u*TAU*2))));setb('Spine',rot=(0,.08*wave,.08*wave));setb('Arm_L',rot=(0,.08*wave,.04*wave));setb('Arm_R',rot=(0,-.08*wave,.04*wave))
   for b in r.pose.bones:
    b.keyframe_insert(data_path='rotation_euler',frame=f);b.keyframe_insert(data_path='location',frame=f);b.keyframe_insert(data_path='scale',frame=f)
  track=r.animation_data.nla_tracks.new();track.name=name;track.strips.new(name,0,action)
 r.animation_data.action=None

def merge_runtime(roots):
 for root in roots:
  buckets={}
  for o in list(root.children):
   if o.type=='MESH':
    # Preserve editable sculpt density on disk. The derivative keeps every
    # real silhouette, socket, material and skin but removes redundant smooth
    # voxel samples. Eyes, text, claws and costume details are untouched.
    if '__continuous_'in o.name and len(o.data.polygons)>4500:
     bpy.context.view_layer.objects.active=o;d=o.modifiers.new('Runtime smooth surface derivative','DECIMATE');d.ratio=4000/len(o.data.polygons);bpy.ops.object.modifier_apply(modifier=d.name)
    buckets.setdefault(o.data.materials[0].name,[]).append(o)
  for name,objects in buckets.items():
   bpy.ops.object.select_all(action='DESELECT')
   for o in objects:o.select_set(True)
   bpy.context.view_layer.objects.active=objects[0]
   if len(objects)>1:bpy.ops.object.join()
   bpy.context.object.name=root.name+'__'+name

def build():
 roster=json.loads((OUT/'roster.json').read_text(encoding='utf-8'));ids=args.characters.split(',')if args.characters else BATCH;rows=[r for r in roster['characters']if r['id']in ids]
 if any(r['id']not in RECIPES or not r.get('referenceImages')for r in rows):raise RuntimeError('No unreferenced or generic fallback character may be exported')
 if len(rows)!=len(ids):raise RuntimeError('Unknown or duplicate character selector')
 TARGET.mkdir(parents=True,exist_ok=True);(TARGET/'textures').mkdir(exist_ok=True);source=TARGET/'editable.blend'
 if source.exists():raise RuntimeError('Keep existing editable source; use a new --batch revision')
 bpy.ops.wm.read_factory_settings(use_empty=True);roots=[];metadata=[]
 for row in rows:
  RECIPES[row['id']](row);clips(row);root=CTX['root'];roots.append(root);root['name']=row['name'];root['source']=row['source'];root['matchingFeatures']='; '.join(row['matchingFeatures']);root['visualAcceptance']='Pending actual render review'
  sockets={'totoro':((0,0,1.54),(0,.40,1.26)),'totoro-small':((0,0,.40),(0,.1,.35)),'kodama':((-.022,.015,.665),(-.06,.15,.586)),'jiji':((0,.2,.4),(0,.34,.35)),'calcifer':((0,0,.65),(0,.24,.405)),'turnip-head':((0,0,1.73),(0,.18,1.66)),'oshira':((0,0,1.74),(0,.37,1.62)),'boh':((0,.01,1.07),(0,.34,.87))}
  socket_points=CTX.get('socketPoints',sockets.get(row['id']))
  if not socket_points:raise RuntimeError('Every performer requires authored actual head and mouth socket positions')
  for kind,point in zip(['HEAD','MOUTH'],socket_points):
   ob=empty(root.name+'_'+kind+'_SOCKET');ob.parent=CTX['rig'];ob.parent_type='BONE';ob.parent_bone=CTX['prefix']+'Head';bpy.context.view_layer.update();ob.matrix_world=Matrix.Translation(point)
  pts=[o.matrix_world@v.co for o in PARTS if o.parent==root for v in o.data.vertices];lo=[min(p[i]for p in pts)for i in range(3)];hi=[max(p[i]for p in pts)for i in range(3)]
  metadata.append({**{k:row[k]for k in['id','name','source','region','locomotion','matchingFeatures','referenceImages','characterRoot','rig','clips']},'height':hi[2]-lo[2],'radius':max(abs(lo[0]),abs(hi[0])),'headSocket':root.name+'_HEAD_SOCKET','mouthSocket':root.name+'_MOUTH_SOCKET','forwardAxis':'-Z','upAxis':'Y','boundsNative':{'min':lo,'max':hi},'actualSourceModeled':True,'visualReviewed':False})
  print('PARADE_CHARACTER_AUTHORED',row['id'],flush=True)
 bpy.context.scene.frame_set(0);bpy.context.scene.render.fps=FPS;bpy.ops.wm.save_as_mainfile(filepath=str(source));merge_runtime(roots);stage=TARGET/'staging';stage.mkdir(exist_ok=True);glb=stage/'characters.glb'
 bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_cameras=False,export_lights=False)
 asset={'schemaVersion':1,'id':'parade-cast-'+args.batch,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':sha(source),'runtime':glb.relative_to(ROOT).as_posix(),'runtimeSha256':sha(glb),'upAxis':'Y','forwardAxis':'-Z','characters':metadata,'runtimeIntegrated':False,'userApproved':False,'reviewStatus':'Native authored models with four clips each; actual render review pending','sourceCredits':['Original Blender fan rendition meshes, original local material texture maps and skeletal performances; official movie stills viewed only as modeling reference. No downloaded character mesh, image projection or movie footage in runtime.']};write(TARGET/'layout.json',asset);write(stage/'layout.json',asset)
 print('PARADE_BATCH_EXPORTED',json.dumps({'id':asset['id'],'characters':len(rows),'bytes':glb.stat().st_size,'sourceSha256':asset['sourceSha256']}),flush=True)

def render():
 layout=json.loads((TARGET/'layout.json').read_text(encoding='utf-8'));assert sha(ROOT/layout['source'])==layout['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']));scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=18;scene.cycles.use_denoising=True;scene.render.resolution_x=960;scene.render.resolution_y=960;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX';scene.frame_set(0)
 if args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for d in prefs.devices:d.use=d.type!='CPU'
  scene.cycles.device='GPU'
 world=bpy.data.worlds.new('Parade physical review');world.use_nodes=True;world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.27,.34,.42,1);world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.6;scene.world=world
 camera=bpy.data.cameras.new('Parade source review camera');cam=bpy.data.objects.new(camera.name,camera);scene.collection.objects.link(cam);camera.type='ORTHO';scene.camera=cam
 data=bpy.data.lights.new('Parade review large softbox','AREA');key=bpy.data.objects.new(data.name,data);scene.collection.objects.link(key);data.size=4;data.energy=450
 for o in bpy.data.objects:
  if o.type=='MESH':o.hide_render=True
 floor_mat=bpy.data.materials.new('Source review floor');floor_mat.diffuse_color=(.13,.16,.17,1);bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.02));floor=bpy.context.object;floor.data.materials.append(floor_mat)
 records=[]
 for row in layout['characters']:
  if args.characters and row['id']not in args.characters.split(','):continue
  root=bpy.data.objects[row['characterRoot']];objects=[o for o in root.children_recursive if o.type=='MESH']
  for o in objects:o.hide_render=False
  h=row['height'];bounds=row.get('boundsNative',{'min':[-row['radius'],0,0],'max':[row['radius'],0,h]});target=Vector(tuple((bounds['min'][i]+bounds['max'][i])/2 for i in range(3)));cam.location=target+Vector((h*1.4,h*2,h*.61));cam.rotation_euler=(target-Vector(cam.location)).to_track_quat('-Z','Y').to_euler();camera.ortho_scale=max(h*1.30,row['radius']*2.8,(bounds['max'][1]-bounds['min'][1])*1.05);key.location=target+Vector((h,h*1.6,h*1.6));key.rotation_euler=(target-Vector(key.location)).to_track_quat('-Z','Y').to_euler()
  path=TARGET/(row['id']+'-source-review.png');scene.render.filepath=str(path);bpy.ops.render.render(write_still=True);records.append({'id':row['id'],'path':path.relative_to(ROOT).as_posix(),'sha256':sha(path),'actualBlenderRender':True,'sourceSha256':layout['sourceSha256']})
  for o in objects:o.hide_render=True
 write(TARGET/'render-index.json',{'scope':'Actual individual source renders, not integrated game captures or user approval','records':records})

if __name__=='__main__':
 if args.render_only:render()
 elif args.export_only:
  layout=json.loads((TARGET/'layout.json').read_text(encoding='utf-8'));assert sha(ROOT/layout['source'])==layout['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']));merge_runtime([bpy.data.objects[r['characterRoot']]for r in layout['characters']]);target=ROOT/layout['runtime'];bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_cameras=False,export_lights=False);layout['runtimeSha256']=sha(target);layout['runtimeDerivative']='Continuous sculpt surfaces capped near 8k triangles each; source retains dense sculpt and all detailed features remain native.';write(TARGET/'layout.json',layout);write(TARGET/'staging/layout.json',layout)
 else:build()
