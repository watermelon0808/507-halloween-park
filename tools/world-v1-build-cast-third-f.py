"""Third individually referenced fan-cast batch: 19 reserved IDs, staged small batches.
Low-level geometry/skin/export helpers reused from the reviewed second cast.
"""
from pathlib import Path
import argparse,bpy,bmesh,hashlib,json,math,sys
import numpy as np
from mathutils import Vector,Matrix
from mathutils.bvhtree import BVHTree
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/cast-third-f'
P=argparse.ArgumentParser();P.add_argument('--batch',choices=['a','b','c'],default='a');P.add_argument('--revision',default='third-a-01');P.add_argument('--render-only',action='store_true');P.add_argument('--pose-only',action='store_true');P.add_argument('--gpu',action='store_true');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
TARGET=OUT/args.revision;TAU=math.tau;FPS=30;PARTS=[];M={};CTX={}
BATCHES={'a':['medama-oyaji','ittan-momen','nurikabe','kitaro','nezumi-otoko','neko-musume','misuzu'],'b':['natsume','hiiragi','natori','nie-xiaoqian','ning-caichen','yan-chixia'],'c':['tree-granny','jiu-shu','qiusheng','wencai','ma-xiaoling','kuang-tianyou']}
IDS=BATCHES[args.batch];sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,o):Path(p).write_text(json.dumps(o,ensure_ascii=False,indent=2)+'\n',encoding='utf8')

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
 name=CTX['id']+'__'+name;data=bpy.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update();bm=bmesh.new();bm.from_mesh(data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free();o=bpy.data.objects.new(name,data);bpy.context.scene.collection.objects.link(o);o.parent=CTX['root'];data.materials.append(mat)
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

def tube(name,points,radii,mat,bone='Spine',sides=16,steps=3,weight=None):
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
 faces.extend([tuple(range(sides-1,-1,-1)),tuple((len(centres)-1)*sides+j for j in range(sides))]);return mesh(name,verts,faces,mat,bone,uv,weight)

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

def rig(row,defs):
 prefix='C_'+row['id'].replace('-','_')+'_';root=empty(row['characterRoot']);data=bpy.data.armatures.new(row['rig']);r=bpy.data.objects.new(row['rig'],data);bpy.context.scene.collection.objects.link(r);r.parent=root;bpy.context.view_layer.objects.active=r;r.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for name,h,t,parent in defs:
  b=data.edit_bones.new(prefix+name);b.head=h;b.tail=t
  if parent:b.parent=data.edit_bones[prefix+parent]
 bpy.ops.object.mode_set(mode='OBJECT');r.select_set(False)
 for b in r.pose.bones:b.rotation_mode='XYZ'
 CTX.clear();CTX.update(id=row['id'],root=root,rig=r,prefix=prefix,defs=defs)
 return r

def eye(name,p,r=.05,iris=.022,white=None,dark=None,bone='Head'):
 white=white or material('eye_white',(.83,.82,.71),.4);dark=dark or material('ink',(.012,.015,.018),.35);orb(name+' white',p,(r,r*.38,r),white,bone,28,14);orb(name+' pupil',(p[0],p[1]+r*.32,p[2]),(iris,r*.17,iris),dark,bone,24,12)

def face_line(name,points,mat,r=.008,bone='Head'):return tube(name,points,r,mat,bone,8,3)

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

def box(name,p,size,mat,bone='Spine',bevel=.008):
 x,y,z=p;a,b,c=[v/2 for v in size];verts=[(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),(x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)];o=mesh(name,verts,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],mat,bone)
 if bevel:
  m=o.modifiers.new('Actual rounded edge','BEVEL');m.width=bevel;m.segments=2;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_move_up(modifier=m.name);bpy.ops.object.modifier_apply(modifier=m.name)
 return o

def lathe(name,p,profiles,mat,bone='Root',sides=48):
 verts=[];faces=[]
 for r,h in profiles:
  for i in range(sides):a=i/sides*TAU;verts.append((p[0]+r*math.cos(a),p[1]+r*math.sin(a),p[2]+h))
 for j in range(len(profiles)-1):
  for i in range(sides):a=j*sides+i;b=j*sides+(i+1)%sides;faces.append((a,b,b+sides,a+sides))
 return mesh(name,verts,faces,mat,bone)

def repack(node):
 im=node.image;im.update();im.save();fresh=bpy.data.images.load(im.filepath_raw,check_existing=False);fresh.colorspace_settings.name=im.colorspace_settings.name;fresh.pack();node.image=fresh

def medama(row):
 rig(row,[('Root',(0,0,0),(0,0,.04),None),('Spine',(0,0,.15),(0,0,.25),'Root'),('Head',(0,0,.25),(0,0,.36),'Spine'),('Arm_L',(.035,0,.23),(.065,.03,.17),'Spine'),('Arm_R',(-.035,0,.23),(-.065,.03,.17),'Spine'),('Leg_L',(.019,0,.16),(.022,.03,.08),'Root'),('Leg_R',(-.019,0,.16),(-.022,.03,.08),'Root')]);skin=material('medama_pale_peach',(.80,.61,.43));white=material('medama_eye_white',(.85,.86,.79),.38);red=material('medama_crimson_iris',(.55,.055,.08),.44);ink=material('medama_pupil',(.01,.015,.02),.25);blue=material('medama_ceramic_blue',(.22,.35,.43),.28);cream=material('medama_ceramic_inner',(.80,.77,.63),.3);tea=material('medama_tea',(.35,.19,.055),.35)
 orb('tiny distinct bare torso',(0,0,.195),(.037,.025,.057),skin,'Spine',28,16);orb('single huge eye head',(0,0,.35),(.119,.115,.119),white,'Head',56,34);orb('large red iris',(0,.108,.35),(.060,.018,.060),red,'Head',40,24);orb('round black pupil',(0,.125,.35),(.032,.009,.033),ink,'Head',32,18);orb('small reflected eye catchlight',(-.015,.135,.37),(.012,.006,.012),white,'Head',20,12)
 for side,s in[(1,'L'),(-1,'R')]:
  tube('tiny flexible arm '+s,[(side*.033,0,.23),(side*.064,.01,.205),(side*.06,.035,.175)],[.011,.009,.007],skin,'Arm_'+s,14,4);orb('little three finger hand '+s,(side*.06,.035,.17),(.009,.007,.012),skin,'Arm_'+s,18,12)
  tube('tiny bent leg '+s,[(side*.019,0,.16),(side*.022,.01,.105),(side*.024,.04,.087)],[.013,.010,.008],skin,'Leg_'+s,14,4);orb('small rounded foot '+s,(side*.024,.05,.082),(.014,.023,.010),skin,'Leg_'+s,18,12)
 lathe('real open ceramic bathing teacup',(0,0,0),[(.07,0),(.08,.018),(.14,.026),(.18,.085),(.19,.125),(.175,.13),(.16,.09),(.12,.045),(.02,.032)],blue)
 lathe('cream cup rolled inside lip',(0,0,0),[(.175,.124),(.175,.13),(.166,.131),(.16,.12)],cream)
 mesh('actual visible tea surface',[(0,0,.083)]+[(.15*math.cos(i/48*TAU),.15*math.sin(i/48*TAU),.083)for i in range(48)],[(0,1+i,1+(i+1)%48)for i in range(48)],tea,'Root')

def ittan(row):
 defs=[('Root',(0,0,0),(0,0,.12),None),('Spine',(0,0,.60),(0,0,1.02),'Root'),('Head',(0,0,1.02),(0,0,1.4),'Spine'),('Arm_L',(.25,0,1.04),(.53,.02,.93),'Spine'),('Arm_R',(-.25,0,1.04),(-.53,.02,1.17),'Spine'),('Tail1',(0,0,.60),(0,-.48,.22),'Spine'),('Tail2',(0,-.48,.22),(0,-.93,.30),'Tail1'),('Tail3',(0,-.93,.30),(0,-1.4,.73),'Tail2')];rig(row,defs);white=material('ittan_real_woven_ivory',(.83,.85,.76),.82);blue=material('ittan_official_navy_eyes',(.035,.08,.22),.7)
 verts=[];faces=[];rows=32;cols=16
 for j in range(rows+1):
  t=j/rows;z=.6+.95*t;width=.24+.08*t
  for i in range(cols+1):u=i/cols*2-1;verts.append((u*width,.018*math.cos(u*math.pi)*math.sin(t*math.pi),z+.025*u*u*math.cos(t*math.pi)))
 for j in range(rows):
  for i in range(cols):a=j*(cols+1)+i;faces.append((a,a+1,a+cols+2,a+cols+1))
 def upperweight(p):w=max(0,min(1,(p[2]-1.0)/.3));return{'Spine':1-w,'Head':w}
 o=mesh('distinct broad cloth leading face',verts,faces,white,weight=upperweight);m=o.modifiers.new('Woven cloth has physical thickness','SOLIDIFY');m.thickness=.016;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_move_up(modifier=m.name);bpy.ops.object.modifier_apply(modifier=m.name)
 verts=[];faces=[];rows=42;cols=12
 for j in range(rows+1):
  t=j/rows;z=.60-.50*math.sin(t*math.pi)+.15*t;n=-1.4*t;width=.24*(1-.9*t)
  for i in range(cols+1):u=i/cols*2-1;verts.append((u*width+.07*t*math.sin(t*TAU),n,z+u*.03*math.sin(t*TAU*2)))
 for j in range(rows):
  for i in range(cols):a=j*(cols+1)+i;faces.append((a,a+1,a+cols+2,a+cols+1))
 def tailweight(p):t=max(0,min(.999,-p[1]/1.4))*2;k=int(t);f=t-k;return{['Tail1','Tail2'][k]:1-f,['Tail2','Tail3'][k]:f}
 o=mesh('long genuinely skinned undulating cloth tail',verts,faces,white,weight=tailweight);m=o.modifiers.new('Tail cloth edge thickness','SOLIDIFY');m.thickness=.016;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_move_up(modifier=m.name);bpy.ops.object.modifier_apply(modifier=m.name)
 for side,s in[(1,'L'),(-1,'R')]:
  panel('slanted official blue eye '+s,[(side*.045,.037,1.27),(side*.15,.035,1.31),(side*.11,.039,1.23)],blue,'Head',.006)
  points=[(side*.24,0,1.05),(side*.40,.01,1.02),(side*.53,.02,.93 if side==1 else 1.17)];tube('short cloth arm '+s,points,[.035,.027,.016],white,'Arm_'+s,14,5)
  for i in range(3):tube('separate little cloth finger '+s+str(i),[points[-1],(side*(.58+i*.015),.025,.94+(i-1)*.05 if side==1 else 1.18+(i-1)*.05)],[.010,.003],white,'Arm_'+s,10,3)

def nurikabe(row):
 rig(row,[('Root',(0,0,0),(0,0,.12),None),('Spine',(0,0,.9),(0,0,1.5),'Root'),('Head',(0,0,1.5),(0,0,1.8),'Spine'),('Arm_L',(.77,0,1.2),(.94,.02,1.02),'Spine'),('Arm_R',(-.77,0,1.2),(-.94,.02,1.02),'Spine'),('Leg_L',(.26,0,.32),(.28,.04,.06),'Root'),('Leg_R',(-.26,0,.32),(-.28,.04,.06),'Root')]);stone=material('nurikabe_mossy_mineral_stone',(.43,.49,.44),.97);dark=material('nurikabe_tired_eye_dark',(.09,.13,.11),.95);chalk=material('nurikabe_eye_chalk',(.59,.63,.55),.9)
 verts=[];faces=[];rows=36;sides=64;spow=lambda x,e:math.copysign(abs(x)**e,x)
 for j in range(rows+1):
  a=.001+(math.pi-.002)*j/rows
  for i in range(sides):b=i/sides*TAU;verts.append((.78*spow(math.sin(a),.24)*spow(math.cos(b),.24),.17*spow(math.sin(a),.24)*spow(math.sin(b),.24),1.26+1.0*spow(math.cos(a),.24)))
 for j in range(rows):
  for i in range(sides):a=j*sides+i;b=j*sides+(i+1)%sides;faces.append((a,b,b+sides,a+sides))
 mesh('sculpted rounded broad stone wall volume',verts,faces,stone)
 for side,s in[(1,'L'),(-1,'R')]:
  orb('tiny tired wall eye '+s,(side*.20,.174,1.58),(.048,.013,.025),chalk,'Head',28,16);orb('very small wall pupil '+s,(side*.20,.188,1.58),(.011,.007,.015),dark,'Head',20,12)
  tube('short wall arm '+s,[(side*.77,0,1.22),(side*.86,.02,1.12),(side*.94,.04,1.04)],[.045,.040,.025],stone,'Arm_'+s,18,5);bone_hand('tiny stone fingers '+s,(side*.94,.04,1.04),stone,'Arm_'+s,.028)
  tube('short stone leg '+s,[(side*.26,0,.31),(side*.27,.02,.12),(side*.28,.07,.055)],[.045,.038,.028],stone,'Leg_'+s,18,5);orb('short stone foot '+s,(side*.28,.09,.05),(.047,.08,.038),stone,'Leg_'+s,24,14)
 face_line('subtle lower stone hairline crack',[(-.62,.17,.70),(-.58,.176,.61),(-.61,.18,.53)],dark,.004,'Spine')

def kitaro(row):
 humanoid(row,.55,.94,1.08,1.24,.16,.075);skin=material('kitaro_warm_skin',(.70,.49,.29));blue=material('kitaro_deep_blue_uniform',(.035,.20,.32));hair=material('kitaro_chestnut_hair',(.20,.070,.035));yellow=material('kitaro_yellow_black_chanchanko',(.65,.52,.12));ink=material('kitaro_eye_and_straps',(.018,.025,.028));eyeWhite=material('kitaro_eye_ivory',(.82,.82,.70));wood=material('kitaro_geta_real_wood',(.35,.19,.075));button=material('kitaro_small_yellow_buttons',(.67,.48,.09))
 for node in yellow.node_tree.nodes:
  if node.type=='TEX_IMAGE'and 'basecolor'in node.image.name:
   im=node.image;a=np.empty(len(im.pixels),np.float32);im.pixels.foreach_get(a);a=a.reshape((256,256,4));mask=(np.arange(256)//32)%2==1;a[mask,:,:3]=(.025,.03,.033);im.pixels.foreach_set(a.ravel());repack(node)
 loft('boy blue shirt under striped vest',[(.55,.14,.09,0),(.80,.17,.10,0),(.99,.17,.10,0),(1.05,.10,.07,0)],blue,sides=40)
 loft('specific yellow horizontal striped vest',[(.58,.155,.10,0),(.81,.184,.115,0),(.99,.184,.112,0),(1.04,.115,.078,0)],yellow,sides=48)
 panel('blue exposed shirt placket',[(-.039,.12,.60),(.039,.12,.60),(.039,.12,1.02),(-.039,.12,1.02)],blue,thickness=.008)
 for z in[.72,.83,.94]:orb('small yellow shirt button '+str(z),(0,.13,z),(.014,.007,.014),button,'Spine',16,10)
 for side,s in[(1,'L'),(-1,'R')]:
  for prefix,r in[('Arm',(.058,.045)),('ForeArm',(.045,.035))]:d=next(d for d in CTX['defs']if d[0]==prefix+'_'+s);tube('blue sleeve '+prefix+s,[d[1],d[2]],r,blue,prefix+'_'+s,22,4)
  d=next(d for d in CTX['defs']if d[0]=='ForeArm_'+s);bone_hand('child hand '+s,d[2],skin,'ForeArm_'+s,.032)
  tube('blue short trouser leg '+s,[(side*.075,0,.59),(side*.075,.01,.44)],[.087,.080],blue,'Leg_'+s,24,4);tube('exposed boy shin '+s,[(side*.075,.01,.44),(side*.075,.03,.14)],[.040,.031],skin,'Shin_'+s,22,5);orb('bare foot on sandal '+s,(side*.075,.10,.13),(.045,.095,.035),skin,'Shin_'+s,24,14)
  box('raised geta wood sole '+s,(side*.075,.09,.082),(.13,.23,.045),wood,'Shin_'+s,.009)
  for n in[.01,.17]:box('individual geta bearing tooth '+s+str(n),(side*.075,n,.035),(.11,.045,.05),wood,'Shin_'+s,.005)
  tube('geta black V strap '+s,[(side*.075-.05,.07,.12),(side*.075,.13,.16),(side*.075+.05,.07,.12)],.010,ink,'Shin_'+s,10,3)
 tube('short bare boy neck',[(0,0,1.01),(0,0,1.15)],.050,skin,'Head',20,4);orb('round child head with one visible eye',(0,0,1.23),(.15,.12,.16),skin,'Head',48,28);eye('single unobscured eye',(-.067,.113,1.25),.044,.017,eyeWhite,ink);face_line('small calm mouth',[(-.031,.114,1.15),(.025,.116,1.15)],ink,.0035)
 loft('rounded chestnut hair back',[(1.11,.13,.09,-.055),(1.25,.17,.115,-.045),(1.36,.13,.095,-.01),(1.405,.018,.02,0)],hair,'Head',sides=48)
 for i in range(17):
  t=i/16;x=-.14+.28*t;tube('asymmetric swept fringe lock '+str(i),[(x,-.005,1.37),(.02+x*.65,.115,1.33),(.06+x*.57,.135,1.20-.055*t)],[.024,.028,.003],hair,'Head',10,5)

def nezumi(row):
 humanoid(row,.76,1.19,1.48,1.67,.22,.10);cloth=material('nezumi_official_slategrey_robe',(.18,.27,.34),.92);skin=material('nezumi_tan_muzzle',(.66,.48,.29));ink=material('nezumi_thin_ink_whisker',(.025,.025,.02));ivory=material('nezumi_eyes_and_incisors',(.79,.77,.63));paper=material('nezumi_park_ticket_paper',(.44,.41,.18))
 loft('long deeply draped ragged robe',[(.06,.30,.18,0),(.30,.28,.17,0),(.65,.25,.15,0),(1.01,.28,.16,0),(1.26,.26,.15,0),(1.38,.18,.10,0)],cloth,folds=.05,sides=56)
 loft('tall pointed folded slate hood',[(1.30,.19,.13,-.02),(1.52,.23,.16,-.035),(1.76,.16,.12,-.015),(1.90,.05,.045,-.06),(1.92,.008,.01,-.10)],cloth,'Head',sides=48)
 orb('long peach rat muzzle face',(0,.11,1.57),(.155,.11,.22),skin,'Head',48,30);orb('long projecting blunt mouse nose',(0,.24,1.55),(.065,.11,.075),skin,'Head',32,20)
 for side in[-1,1]:
  eye('narrow high rat eye '+str(side),(side*.065,.17,1.72),.041,.012,ivory,ink)
  for i in range(3):face_line('three long characteristic whiskers '+str(side)+str(i),[(side*.10,.20,1.61-i*.019),(side*.23,.23,1.63-i*.025),(side*.32,.21,1.65-i*.038)],ink,.0025)
  box('two protruding little incisors '+str(side),(side*.019,.228,1.38),(.027,.021,.05),ivory,'Head',.005)
 for side,s in[(1,'L'),(-1,'R')]:
  tube('wide pointed cloak sleeve '+s,[(side*.22,0,1.18),(side*.36,.02,.98),(side*.39,.08,.75)],[.14,.13,.06],cloth,'Arm_'+s,28,5);bone_hand('bare clever rat hand '+s,(side*.39,.08,.73),skin,'ForeArm_'+s,.039);orb('small bare robe foot '+s,(side*.10,.12,.038),(.052,.13,.035),skin,'Shin_'+s,24,14)
 panel('actual fictional park ticket in hand',[(.36,.12,.75),(.47,.12,.78),(.52,.12,.95),(.41,.12,.93)],paper,'ForeArm_L',.008);circle('ticket seal',(.44,.127,.85),.024,.024,ink,'ForeArm_L',.003)

def neko(row):
 humanoid(row,.83,1.23,1.43,1.57,.155,.085);skin=material('nekomusume_pale_skin',(.78,.59,.43));white=material('nekomusume_white_blouse',(.82,.82,.72));red=material('nekomusume_red_pinafore',(.55,.035,.065));hair=material('nekomusume_plum_hair',(.17,.035,.15));ink=material('nekomusume_eyeliner',(.022,.019,.027));iris=material('nekomusume_gold_green_iris',(.34,.34,.10));button=material('nekomusume_red_heels',(.39,.015,.04),.48)
 blouse=loft('white fitted long sleeve blouse',[(.79,.13,.09,0),(1.06,.14,.09,0),(1.26,.16,.09,0),(1.34,.08,.055,0)],white,sides=44)
 loft('flared pleated red pinafore skirt',[(.55,.28,.16,0),(.70,.24,.14,0),(.88,.145,.10,0),(1.02,.13,.09,0)],red,sides=64,folds=.045)
 pieces=[('solid red pinafore chest bib',[(-.10,.12,.96),(.10,.12,.96),(.105,.10,1.23),(-.105,.10,1.23)])]
 for side in[-1,1]:pieces.append(('actual pinafore shoulder strap '+str(side),[(side*.075,.112,1.00),(side*.10,.095,1.31),(side*.13,.085,1.29),(side*.105,.114,.99)]))
 for name,points in pieces:
  front=fitted_patch(name,points,red,blouse);mesh(name+' fitted back',[(v.co.x,-v.co.y,v.co.z)for v in front.data.vertices],[tuple(reversed(p.vertices))for p in front.data.polygons],red)
 for side,s in[(1,'L'),(-1,'R')]:
  for prefix,r in[('Arm',(.053,.040)),('ForeArm',(.040,.03))]:d=next(d for d in CTX['defs']if d[0]==prefix+'_'+s);tube('long white sleeve '+prefix+s,[d[1],d[2]],r,white,prefix+'_'+s,22,4)
  d=next(d for d in CTX['defs']if d[0]=='ForeArm_'+s);bone_hand('slender cat-girl hand '+s,d[2],skin,'ForeArm_'+s,.030)
  tube('slender bare thigh '+s,[(side*.085,0,.84),(side*.085,.01,.43)],[.064,.043],skin,'Leg_'+s,24,5);tube('slender bare shin '+s,[(side*.085,.01,.43),(side*.085,.04,.105)],[.043,.030],skin,'Shin_'+s,24,5);orb('red high heel toe '+s,(side*.085,.12,.055),(.050,.12,.043),button,'Shin_'+s,28,16);box('separate red heel support '+s,(side*.085,-.005,.045),(.025,.03,.075),button,'Shin_'+s,.004);tube('thin ankle strap '+s,[(side*.085,.035,.102),(side*.085,.035,.115)],.034,red,'Shin_'+s,24,1)
  panel('pointed white blouse collar '+s,[(side*.01,.105,1.34),(side*.10,.086,1.29),(side*.06,.12,1.20)],white,thickness=.007)
 tube('slender bare neck',[(0,0,1.28),(0,0,1.48)],.044,skin,'Head',24,4);orb('slim oval adult anime head',(0,0,1.56),(.125,.10,.15),skin,'Head',48,28)
 for side in[-1,1]:eye('large attentive cat-girl eye '+str(side),(side*.053,.097,1.59),.035,.020,white,iris);face_line('sharp upper lash '+str(side),[(side*.027,.11,1.61),(side*.06,.12,1.626),(side*.092,.096,1.612)],ink,.003)
 face_line('small friendly smile',[(-.032,.10,1.50),(0,.11,1.495),(.032,.10,1.50)],ink,.003)
 loft('rounded plum hair back cap',[(1.45,.12,.075,-.045),(1.57,.14,.09,-.025),(1.69,.10,.07,-.015),(1.72,.01,.01,0)],hair,'Head',sides=48)
 for i in range(13):x=-.11+i*.018;tube('individual swept plum bangs '+str(i),[(x,0,1.70),(x*.9,.08,1.67),(x*.95,.10,1.62+.03*math.sin(i))],[.014,.017,.003],hair,'Head',10,4)
 orb('high plum ponytail bun',(0,-.035,1.74),(.08,.07,.085),hair,'Head',32,20)
 for side in[-1,1]:orb('large red hair bow loop '+str(side),(side*.070,-.02,1.77),(.070,.03,.043),red,'Head',28,18)
 orb('red hair bow knot',(0,.01,1.77),(.025,.023,.025),red,'Head',22,14)

def misuzu(row):
 humanoid(row,1.25,2.22,2.63,3.04,.53,.20);robe=material('misuzu_official_grey_lavender_robe',(.40,.35,.40),.9);skin=material('misuzu_charcoal_horse_skin',(.09,.085,.085),.8);mane=material('misuzu_pale_rose_white_mane',(.64,.54,.52),.88);ivory=material('misuzu_horn_and_teeth',(.75,.72,.56));gold=material('misuzu_brass_ear_bells',(.61,.47,.12),.5);ink=material('misuzu_nostril',(.016,.017,.017));red=material('misuzu_eye_rim',(.31,.08,.10))
 loft('giant human bodied grey purple robe',[(.08,.57,.29,0),(.45,.60,.31,0),(1.10,.49,.29,0),(1.65,.55,.31,0),(2.20,.68,.34,0),(2.42,.43,.27,0),(2.58,.22,.20,0)],robe,sides=64,folds=.018)
 for side,s in[(1,'L'),(-1,'R')]:
  tube('wide giant robe sleeve '+s,[(side*.55,0,2.21),(side*.73,0,1.96),(side*.78,.10,1.74)],[.21,.20,.12],robe,'Arm_'+s,32,5)
  if side==1:bone_hand('asymmetric human left hand',(side*.78,.12,1.72),skin,'ForeArm_'+s,.085)
  else:orb('asymmetric actual horse right hoof',(side*.78,.12,1.71),(.105,.12,.15),skin,'ForeArm_'+s,30,20);face_line('split hoof cleft',[(side*.78,.24,1.78),(side*.78,.24,1.61)],ink,.006,'ForeArm_'+s)
 tube('thick horse neck',[(0,0,2.40),(0,.03,2.79)],[.22,.18],skin,'Head',32,5);orb('elongated unmistakable black horse head',(0,.06,2.97),(.235,.24,.34),skin,'Head',56,34);tube('long horse muzzle',[(0,.15,2.93),(0,.42,2.81),(0,.63,2.74)],[.18,.17,.145],skin,'Head',36,6)
 for side in[-1,1]:
  orb('deep horse nostril '+str(side),(side*.09,.755,2.77),(.037,.014,.026),ink,'Head',28,18);orb('red rim horse eye '+str(side),(side*.194,.20,3.07),(.063,.043,.075),red,'Head',32,22);orb('pale alert horse eye '+str(side),(side*.20,.23,3.073),(.046,.026,.057),ivory,'Head',30,20);orb('black horse pupil '+str(side),(side*.20,.252,3.073),(.019,.012,.033),ink,'Head',24,16)
  panel('long pointed black horse ear '+str(side),[(side*.20,-.02,3.18),(side*.47,-.07,3.48),(side*.40,.015,3.14)],skin,'Head',.055)
  tube('curved pale forehead horn '+str(side),[(side*.14,.035,3.22),(side*.20,.03,3.43),(side*.21,-.09,3.58)],[.055,.040,.003],ivory,'Head',20,5)
  for i in range(2):orb('round little golden ear bell '+str(side)+str(i),(side*(.35+i*.05),.03,3.12-i*.05),(.045,.038,.05),gold,'Head',24,16);face_line('bell slit '+str(side)+str(i),[(side*(.35+i*.05),.067,3.10-i*.05),(side*(.35+i*.05),.067,3.15-i*.05)],ink,.003)
  face_line('friendly non-bloody horse grin '+str(side),[(side*.13,.66,2.69),(side*.16,.45,2.64),(side*.17,.27,2.66)],ivory,.008)
 def hairweight(p):w=max(0,min(1,(p[2]-2.15)/.65));return{'Spine':1-w,'Head':w}
 for i in range(35):
  a=i/34*math.pi;side=math.cos(a);n=-.01-.20*math.sin(a);x=.26*side
  # Each rounded lock is actual geometry; the long mane has blended head and
  # shoulder weights instead of swinging as a single rigid face billboard.
  end=1.35+.78*(.5+.5*math.sin(i*1.71));points=[(x,n,3.33),(x*1.35,n-.02,3.08),(x*1.8,n-.03,2.67),(x*2.1,n-.05,2.26),(x*1.8,n-.04,1.80+.22*math.sin(i)),(x*(1.45+.2*math.sin(i)),n-.03,end)]
  o=tube('long flowing pale mane strand '+str(i),points,[.050,.060,.065,.060,.045,.006],mane,'Head',14,5)
  o.vertex_groups.clear();groups={}
  for v in o.data.vertices:
   for b,w in hairweight(v.co).items():
    if w>0:g=groups.setdefault(b,o.vertex_groups.get(CTX['prefix']+b)or o.vertex_groups.new(name=CTX['prefix']+b));g.add([v.index],w,'REPLACE')
 for i in range(11):
  x=-.23+i*.032;end=2.94+.12*math.sin(i*.9);tube('asymmetric flowing forehead mane '+str(i),[(x,-.005,3.35),(x*.95,.18,3.26),(x*.9-.02,.255,3.14),(x*.85-.025,.27,end)],[.035,.045,.038,.004],mane,'Head',14,5)
 for side in[-1,1]:
  for i in range(6):x=side*(.25+i*.025);tube('loose long side mane '+str(side)+str(i),[(x,.04,3.30),(x*1.2,.10,3.02),(x*1.35,.15,2.70),(x*1.45,.11,2.30-.10*i)],[.04,.05,.045,.004],mane,'Head',14,5)

def human_face(name,z,skin,hair,ink,width=.137,depth=.115,chin=.75,eyes=.025,brow=.009,age=False):
 # Jaw, cheeks, brow and skull have independently authored rings. A face is
 # not a photo/card; nose, eyelids, ears, lips and hairline are real volumes.
 ivory=material('warm_eye_ivory',(.83,.81,.73),.42)
 loft(name+' distinct jaw cheeks and brow',[(z-.15,width*.36*chin,.06,.015),(z-.10,width*.74*chin,.09,.008),(z-.035,width*.96,.111,0),(z+.045,width,.119,-.006),(z+.12,width*.84,.10,-.014),(z+.17,.01,.012,-.015)],skin,'Head',sides=56)
 for side in[-1,1]:
  orb(name+' anatomically placed ear '+str(side),(side*width*.98,-.006,z-.005),(.024,.030,.045),skin,'Head',24,16)
  p=(side*width*.43,.111,z+.015);orb(name+' narrow almond eye '+str(side),p,(eyes,.012,eyes*.52),ivory,'Head',28,16);orb(name+' dark iris '+str(side),(p[0],.123,p[2]),(eyes*.39,.005,eyes*.46),ink,'Head',22,12)
  face_line(name+' raised upper eyelid '+str(side),[(p[0]-eyes,.119,p[2]),(p[0],.125,p[2]+eyes*.55),(p[0]+eyes,.119,p[2])],skin,.004)
  face_line(name+' individual eyebrow '+str(side),[(p[0]-eyes*1.2,.111,z+.053),(p[0],.120,z+.059),(p[0]+eyes*1.2,.111,z+.050)],hair,brow)
  if age:face_line(name+' eye age crease '+str(side),[(side*.065,.114,z-.007),(side*.09,.105,z-.022)],hair,.0025)
 orb(name+' modeled nasal bridge',(0,.111,z-.006),(.017,.024,.043),skin,'Head',28,18);orb(name+' nose tip',(0,.137,z-.030),(.023,.022,.016),skin,'Head',24,14)
 lips=material('natural_muted_lips',(.34,.14,.12),.84);face_line(name+' closed mouth',[(-.027,.100,z-.090),(0,.110,z-.087),(.027,.100,z-.090)],lips,.0035)

def short_hair(name,z,mat,style='side',width=.145):
 loft(name+' sculpted occipital haircut',[(z-.04,width*.92,.075,-.075),(z+.07,width*1.08,.115,-.045),(z+.16,width*.88,.09,-.02),(z+.20,.02,.025,-.02)],mat,'Head',sides=48)
 for i in range(9):
  t=i/8;x=-width+2*width*t;endz=z+.035+.04*math.cos(t*math.pi)
  if style=='blunt':endz=z+.055+.008*math.sin(t*17)
  if style=='actor':endz=z+.11+.035*math.sin(t*math.pi);endx=x*.97-.018
  elif style=='police':endz=z+.060+.040*math.sin(t*math.pi);endx=x*.94-.021
  elif style=='aged':endz=z+.065+.024*math.cos(t*math.pi);endx=x*.91+.012
  else:endx=x*.8+(0 if style=='blunt'else .04)
  tube(name+' broad tapered swept fringe '+str(i),[(x*.65-.025,-.005,z+.17),(x*.85,.085,z+.145),(endx,.126,endz)],[.028,.032,.003],mat,'Head',14,5)
 if style=='actor':
  for i in range(4):tube(name+' raised loose crown tuft '+str(i),[(.04-i*.028,-.012,z+.16),(.09-i*.032,.020,z+.22),(.11-i*.029,.025,z+.20)],[.027,.020,.002],mat,'Head',12,4)

def tailored_limb(name,side,upper,lower,mat,skin,hand=.035):
 a=next(x for x in CTX['defs']if x[0]=='Arm_'+side);d=next(x for x in CTX['defs']if x[0]=='ForeArm_'+side)
 def weights(p):f=max(0,min(1,(a[2][2]+.08-p[2])/.16));return{'Arm_'+side:1-f,'ForeArm_'+side:f}
 tube(name+' seamless continuous weighted sleeve '+side,[a[1],a[2],d[2]],[upper[0],(upper[1]+lower[0])*.5,lower[1]],mat,sides=28,steps=8,weight=weights)
 orb(name+' continuous rounded shoulder cloth cap '+side,a[1],(upper[0]*1.14,upper[0]*1.10,upper[0]*1.10),mat,'Arm_'+side,32,20)
 bone_hand(name+' articulated hand '+side,d[2],skin,'ForeArm_'+side,hand)

def trousers(name,hip,legx,cloth,shoe,wide=.07):
 for side,s in[(1,'L'),(-1,'R')]:
  knee=(side*legx,.01,hip*.51)
  def weights(p,s=s):f=max(0,min(1,(knee[2]+.08-p[2])/.16));return{'Leg_'+s:1-f,'Shin_'+s:f}
  tube(name+' continuous tailored weighted trouser '+s,[(side*legx,0,hip+.04),knee,(side*legx,.04,.11)],[wide,wide*.83,wide*.70],cloth,sides=28,steps=8,weight=weights);orb(name+' genuine rounded shoe '+s,(side*legx,.105,.065),(wide*.9,.14,.059),shoe,'Shin_'+s,28,16)

def book(name,p,size,cover,pages,bone='ForeArm_L'):
 x,n,z=p;w,d,h=size;box(name+' individual book page block',p,(w*.93,d*.79,h*.92),pages,bone,.004)
 for sign in[-1,1]:box(name+' separate cloth bound cover '+str(sign),(x,n+sign*d*.47,z),(w,d*.065,h),cover,bone,.004)
 box(name+' rounded binding spine',(x-w*.48,n,z),(.018,d,h),cover,bone,.006)
 for i in range(6):face_line(name+' individual visible page seam '+str(i),[(x-w*.43,n-d*.32+i*d*.125,z+h*.465),(x+w*.45,n-d*.32+i*d*.125,z+h*.465)],cover,.0015,bone)

def natsume(row):
 humanoid(row,.83,1.34,1.45,1.61,.17,.082);skin=material('natsume_gentle_light_skin',(.78,.63,.48));hair=material('natsume_official_ash_blond',(.47,.35,.22));ink=material('natsume_soft_brown_eyes',(.07,.052,.037));white=material('natsume_official_short_hoodie',(.80,.79,.71));trouser=material('natsume_official_bluegray_trouser',(.20,.26,.32));shoe=material('natsume_dark_student_shoe',(.09,.105,.12));green=material('natsume_book_friends_green',(.22,.35,.19));pages=material('natsume_book_friends_aged_pages',(.73,.67,.43));leather=material('natsume_satchel_brown',(.24,.13,.055))
 torso=loft('slim teenage white short sleeve hoodie',[(.81,.14,.088,0),(1.05,.17,.103,0),(1.29,.18,.11,0),(1.39,.13,.075,0)],white,sides=48)
 loft('real folded hood behind neck',[(1.32,.14,.095,-.02),(1.42,.13,.105,-.045),(1.45,.08,.065,-.04)],white,sides=40)
 for s in['L','R']:
  a=next(x for x in CTX['defs']if x[0]=='Arm_'+s);mid=tuple(Vector(a[1]).lerp(Vector(a[2]),.64));tube('hoodie actual short sleeve '+s,[a[1],mid],[.065,.067],white,'Arm_'+s,24,4);orb('rounded actual hoodie shoulder cloth cap '+s,a[1],(.074,.072,.072),white,'Arm_'+s,32,20);d=next(x for x in CTX['defs']if x[0]=='ForeArm_'+s)
  def weights(p,s=s):f=max(0,min(1,(a[2][2]+.07-p[2])/.14));return{'Arm_'+s:1-f,'ForeArm_'+s:f}
  tube('continuous bare student arm '+s,[mid,a[2],d[2]],[.042,.035,.026],skin,sides=24,steps=7,weight=weights);bone_hand('student relaxed hand '+s,d[2],skin,'ForeArm_'+s,.029)
 trousers('natsume',.83,.082,trouser,shoe,.071);tube('slender student neck',[(0,0,1.35),(0,0,1.48)],.043,skin,'Head',24,4);human_face('natsume gentle teenager',1.60,skin,hair,ink,.129,chin=.81,eyes=.024,brow=.005);short_hair('ash blond teen',1.60,hair,width=.14)
 book('actual closed Book of Friends',(.33,.113,.91),(.17,.045,.24),green,pages)
 tube('green woven book tie',[(.252,.14,.79),(.252,.143,1.04),(.414,.143,1.04),(.414,.143,.79),(.252,.143,.79)],.0045,leather,'ForeArm_L',10,2)
 box('real student satchel',(-.19,-.035,.92),(.19,.12,.22),leather,'Spine',.022);tube('cross body leather shoulder strap',[(-.23,-.012,1.02),(-.10,.105,1.25),(.13,.075,1.37)],.015,leather,'Spine',10,5)
 for x in[-.024,.024]:tube('two hoodie cords '+str(x),[(x,.083,1.38),(x,.115,1.26)],.0035,white,'Spine',8,3)

def hiiragi(row):
 humanoid(row,.82,1.28,1.45,1.64,.20,.09,extra=[('Hem',(0,-.03,.81),(0,-.03,.20),'Spine')]);black=material('hiiragi_official_black_kimono',(.035,.035,.043));ivory=material('hiiragi_ivory_single_eye_mask',(.80,.76,.62));inner=material('hiiragi_white_inner_robe',(.74,.73,.65));hair=material('hiiragi_official_blond_bob',(.55,.46,.30));purple=material('hiiragi_purple_obi',(.20,.10,.25));ink=material('hiiragi_mask_black_ink',(.014,.012,.018));wood=material('hiiragi_closed_sheath_brown',(.19,.10,.055));gold=material('hiiragi_tiny_bells',(.51,.35,.085),.3)
 def hw(p):f=max(0,min(1,(.85-p[2])/.5));return{'Spine':1-f,'Hem':f}
 loft('white folded kimono underrobe',[(.10,.24,.16,0),(.40,.23,.15,0),(.84,.19,.12,0),(1.22,.21,.13,0),(1.39,.12,.075,0)],inner,folds=.045,weight=hw)
 robe=loft('actual black wide outer kimono',[(.12,.28,.18,-.012),(.56,.26,.17,-.012),(.91,.22,.14,-.012),(1.26,.25,.14,-.012),(1.42,.13,.08,-.012)],black,folds=.05,weight=hw)
 fitted_patch('white diagonal inner collar L',[(-.14,.1,1.39),(-.045,.1,1.39),(.11,.1,1.17),(.06,.1,1.12)],inner,robe);fitted_patch('white diagonal inner collar R',[(.14,.1,1.39),(.065,.1,1.39),(-.08,.1,1.22),(-.03,.1,1.16)],inner,robe)
 loft('wide specific purple obi',[(.86,.23,.15,-.012),(.98,.23,.15,-.012)],purple,sides=48)
 for side,s in[(1,'L'),(-1,'R')]:
  tailored_limb('broad kimono hanging sleeve',s,[.14,.125],[.125,.085],black,ivory,.034);orb('small white tabi foot '+s,(side*.09,.09,.06),(.06,.13,.042),inner,'Shin_'+s,26,14)
 orb('full rounded pale oval mask',(0,.026,1.61),(.13,.11,.18),ivory,'Head',48,32)
 orb('one central black mask eye',(0,.135,1.655),(.026,.009,.040),ink,'Head',28,18);face_line('crescent black mask smile',[(-.065,.12,1.56),(-.033,.139,1.535),(0,.144,1.527),(.033,.139,1.535),(.065,.12,1.56)],ink,.007)
 loft('light blonde bob at back',[(1.42,.14,.095,-.07),(1.63,.15,.105,-.065),(1.75,.11,.09,-.035),(1.79,.02,.02,-.02)],hair,'Head',sides=48)
 for side in[-1,1]:
  for i in range(6):tube('straight blond bob side lock '+str(side)+str(i),[(side*(.09+i*.009),.015,1.75),(side*(.13+i*.005),.055,1.58),(side*(.13+i*.005),.045,1.43)],[.017,.016,.005],hair,'Head',10,4)
  tube('two actual pale mask horns '+str(side),[(side*.075,0,1.74),(side*.085,.018,1.86),(side*.10,.01,1.95)],[.026,.017,.0015],ivory,'Head',20,5)
 tube('closed diagonal brown back sheath',[(-.21,-.19,.76),(0,-.19,1.15),(.26,-.19,1.65)],[.028,.027,.025],wood,'Spine',20,5)
 for i in range(3):orb('small actual hanging brass bell '+str(i),(.26+i*.024,-.19,1.59-i*.06),(.019,.019,.021),gold,'Spine',20,12)

def natori(row):
 humanoid(row,.95,1.43,1.62,1.79,.21,.095);skin=material('natori_warm_actor_skin',(.73,.55,.39));hair=material('natori_golden_short_hair',(.43,.29,.12));ink=material('natori_black_shirt_glasses',(.025,.027,.027));olive=material('natori_official_olive_blazer',(.23,.28,.145));beige=material('natori_official_beige_trouser',(.48,.42,.31));shoe=material('natori_brown_leather_shoe',(.16,.08,.035));page=material('natori_folded_fan_ivory',(.72,.66,.45));red=material('natori_gecko_yokai',(.24,.065,.045))
 loft('black fitted inner shirt',[(.91,.15,.095,0),(1.24,.18,.115,0),(1.48,.20,.12,0),(1.56,.10,.075,0)],ink,sides=48)
 torso=loft('olive blazer fitted body',[(.91,.18,.115,-.008),(1.20,.19,.126,-.008),(1.43,.23,.13,-.008),(1.56,.12,.075,-.008)],olive,sides=48)
 fitted_patch('black open shirt V',[(-.105,0,1.55),(.105,0,1.55),(.04,0,1.21),(-.04,0,1.21)],ink,torso)
 for side,s in[(1,'L'),(-1,'R')]:
  fitted_patch('distinct pointed jacket lapel '+s,[(side*.11,0,1.55),(side*.19,0,1.42),(side*.105,0,1.33),(side*.04,0,1.20)],olive,torso);tailored_limb('olive blazer',s,[.075,.062],[.060,.041],olive,skin,.035)
 trousers('natori',.95,.095,beige,shoe,.075);tube('actor neck',[(0,0,1.48),(0,0,1.65)],.052,skin,'Head',24,4);human_face('natori angular smiling adult',1.77,skin,hair,ink,.136,chin=.70,eyes=.023,brow=.005);short_hair('golden actor haircut',1.77,hair,style='actor',width=.146)
 for side in[-1,1]:
  circle('thin true oval spectacle rim '+str(side),(side*.059,.135,1.79),.038,.024,ink,'Head',.0026);face_line('spectacle temple '+str(side),[(side*.096,.128,1.79),(side*.135,.015,1.80)],ink,.0028)
 face_line('spectacle narrow bridge',[(-.022,.138,1.79),(0,.146,1.795),(.022,.138,1.79)],ink,.0025)
 tube('real raised gecko on left temple',[(-.109,.084,1.71),(-.121,.084,1.73),(-.127,.076,1.76),(-.126,.067,1.79)],[.002,.005,.006,.003],red,'Head',8,3)
 for z in[1.74,1.76]:
  for s in[-1,1]:face_line('tiny gecko spread leg '+str(z)+str(s),[(-.125,.081,z),(-.125+s*.014,.09,z+.007)],red,.0018)
 # Closed fan remains a three-dimensional personal prop; actor's olive
 # suit is the observed official variant, not the provisional white suit.
 box('actual folded fan in actor hand',(.35,.105,1.02),(.025,.028,.23),page,'ForeArm_L',.004)
 for i in range(4):face_line('folded fan separate visible rib '+str(i),[(.341+i*.006,.122,.91),(.341+i*.006,.122,1.13)],hair,.0016,'ForeArm_L')

def nie(row):
 extra=[('RibbonL',(.34,0,1.02),(.46,-.12,.65),'ForeArm_L'),('RibbonLTip',(.46,-.12,.65),(.56,-.34,.15),'RibbonL'),('RibbonR',(-.34,0,1.02),(-.46,-.12,.65),'ForeArm_R'),('RibbonRTip',(-.46,-.12,.65),(-.56,-.34,.15),'RibbonR'),('Hem',(0,0,.86),(0,-.10,.18),'Spine')];humanoid(row,.88,1.36,1.47,1.66,.18,.075,extra=extra)
 skin=material('nie_xiaoqian_pale_porcelain_skin',(.80,.66,.54));hair=material('nie_xiaoqian_gloss_black_coiffure',(.016,.021,.027),.48);ivory=material('nie_white_flowing_fan_hanfu',(.78,.79,.74));silver=material('nie_silver_hairpins',(.46,.51,.54),.28);pearl=material('nie_real_pearl_earrings',(.82,.80,.68),.25);ink=material('nie_dark_gentle_eyes',(.035,.025,.028));belt=material('nie_subtle_silver_gray_sash',(.49,.53,.54))
 def hw(p):f=max(0,min(1,(.91-p[2])/.65));return{'Spine':1-f,'Hem':f}
 torso=loft('long true layered white flowing gown',[(.06,.31,.21,-.04),(.20,.32,.21,-.02),(.55,.25,.16,0),(.94,.16,.10,0),(1.15,.18,.11,0),(1.38,.20,.115,0),(1.44,.105,.07,0)],ivory,folds=.075,sides=64,weight=hw)
 for side,s in[(1,'L'),(-1,'R')]:
  tailored_limb('wide floating silk sleeve',s,[.12,.17],[.17,.095],ivory,skin,.029)
  fitted_patch('silver edged crossed neckline '+s,[(side*.12,0,1.44),(side*.15,0,1.38),(-side*.04,0,1.17),(-side*.06,0,1.20)],belt,torso)
  verts=[];faces=[]
  for j in range(29):
   t=j/28
   for edge in[-1,1]:verts.append((side*(.34+.22*t)+edge*.04*(1-.5*t),-.02-.35*t+.06*math.sin(t*TAU),1.0-.85*t))
  for j in range(28):a=j*2;faces.append((a,a+1,a+3,a+2))
  def w(p,s=s):f=max(0,min(1,(.68-p[2])/.35));return{'Ribbon'+s:1-f,'Ribbon'+s+'Tip':f}
  o=mesh('long independently skinned silk ribbon '+s,verts,faces,ivory,weight=w);m=o.modifiers.new('Silk actual edge','SOLIDIFY');m.thickness=.008;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_move_up(modifier=m.name);bpy.ops.object.modifier_apply(modifier=m.name)
 loft('broad wrapped waist sash',[(.91,.17,.112,0),(1.02,.17,.112,0)],belt,sides=48);tube('fine pale neck',[(0,0,1.38),(0,0,1.52)],.044,skin,'Head',24,4);human_face('nie long oval classical beauty',1.65,skin,hair,ink,.130,chin=.73,eyes=.025,brow=.005)
 loft('long black cascading hair back',[(.98,.14,.07,-.12),(1.20,.15,.08,-.12),(1.51,.15,.10,-.09),(1.74,.13,.10,-.02),(1.79,.03,.03,-.02)],hair,'Head',sides=56)
 orb('distinct high sculpted black updo',(0,-.005,1.88),(.105,.085,.14),hair,'Head',40,26)
 for side in[-1,1]:
  for i in range(5):tube('fine temple hair arc '+str(side)+str(i),[(0,-.005,1.85),(side*(.07+i*.014),.05,1.80),(side*.133,.04,1.54)],[.012,.011,.002],hair,'Head',10,4)
  tube('silver long sculptural hairpin '+str(side),[(side*.03,-.01,1.92),(side*.18,-.01,1.95)],[.006,.003],silver,'Head',10,2);orb('hairpin pearl '+str(side),(side*.18,-.01,1.95),(.017,.017,.017),pearl,'Head',20,12);face_line('dangling earring chain '+str(side),[(side*.132,.014,1.62),(side*.135,.025,1.51)],silver,.0025);orb('long pearl earring '+str(side),(side*.135,.025,1.49),(.010,.010,.023),pearl,'Head',20,14)

def ning(row):
 humanoid(row,.87,1.35,1.52,1.70,.19,.09);skin=material('ning_caichen_fair_scholar_skin',(.75,.59,.43));hair=material('ning_caichen_scholar_black_hair',(.023,.024,.029));navy=material('ning_caichen_ink_blue_robe',(.07,.11,.16));scarf=material('ning_caichen_long_ivory_scarf',(.72,.70,.61));ink=material('ning_caichen_soft_black_eyes',(.025,.026,.026));bamboo=material('ning_caichen_real_bamboo_book_basket',(.40,.28,.10));pages=material('ning_caichen_basket_books_pages',(.61,.55,.36));cover=material('ning_caichen_old_blue_books',(.10,.18,.23));paper=material('ning_caichen_actual_oilpaper_umbrella',(.50,.35,.17));shoe=material('ning_caichen_cloth_shoes',(.06,.06,.06))
 body=loft('long narrow scholars dark blue robe',[(.08,.24,.16,0),(.43,.23,.15,0),(.88,.19,.12,0),(1.20,.20,.12,0),(1.40,.21,.12,0),(1.47,.10,.07,0)],navy,folds=.045,sides=56)
 for side,s in[(1,'L'),(-1,'R')]:tailored_limb('scholar hanging sleeve',s,[.105,.11],[.11,.065],navy,skin,.031);orb('cloth scholar shoe '+s,(side*.09,.105,.057),(.064,.14,.05),shoe,'Shin_'+s,26,16)
 for side in[-1,1]:fitted_patch('real broad pale scholar scarf '+str(side),[(side*.12,0,1.46),(side*.055,0,1.46),(side*.015,0,1.13),(side*.08,0,.99),(side*.15,0,1.06)],scarf,body)
 tube('long scholar neck',[(0,0,1.43),(0,0,1.57)],.044,skin,'Head',24,4);human_face('ning narrow gentle scholarly face',1.69,skin,hair,ink,.131,chin=.66,eyes=.023,brow=.005);short_hair('black hair below scholar hat',1.69,hair,width=.138)
 loft('real tall folded cloth scholar hat',[(1.78,.145,.115,-.01),(1.91,.13,.10,-.015),(2.02,.08,.075,-.02),(2.06,.02,.02,-.02)],hair,'Head',sides=40)
 for side in[-1,1]:panel('outward folded scholar hat wing '+str(side),[(side*.10,-.02,1.91),(side*.28,-.02,1.95),(side*.26,-.02,1.84),(side*.12,-.02,1.83)],hair,'Head',.022)
 # Real slatted backpack, closed books and retaining cords; not a flat icon.
 for x in[-.19,.19]:tube('basket structural side '+str(x),[(x,-.20,.77),(x,-.20,1.43)],.018,bamboo,'Spine',12,2)
 for k in range(7):
  x=-.18+k*.06;box('individual basket rear bamboo slat '+str(k),(x,-.32,1.08),(.026,.024,.61),bamboo,'Spine',.004)
 for z in[.79,.99,1.20,1.39]:box('basket horizontal cross slat '+str(z),(0,-.325,z),(.41,.024,.025),bamboo,'Spine',.004)
 for i in range(3):book('actual blue scholars volume '+str(i),(-.12+i*.12,-.24,1.23),(.09,.09,.37),cover,pages,'Spine')
 for side in[-1,1]:tube('basket actual shoulder strap '+str(side),[(side*.13,-.20,1.42),(side*.16,.055,1.42),(side*.14,.11,1.10),(side*.17,-.20,.88)],.012,bamboo,'Spine',10,4)
 # Offset parasol leaves the face visible, includes real ribs and dome.
 cx=.57;cn=-.035;top=2.24;rim=2.06;r=.48;verts=[(cx,cn,top)];faces=[]
 for ring in[.35,.7,1.]:
  for i in range(48):a=i/48*TAU;verts.append((cx+r*ring*math.cos(a),cn+r*ring*math.sin(a),top-(top-rim)*ring**1.4))
 for i in range(48):faces.append((0,1+i,1+(i+1)%48))
 for ring in range(2):
  for i in range(48):a=1+ring*48+i;b=1+ring*48+(i+1)%48;faces.append((a,b,b+48,a+48))
 o=mesh('actual domed paper parasol canopy',verts,faces,paper,'ForeArm_L');m=o.modifiers.new('Paper canopy thickness','SOLIDIFY');m.thickness=.005;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_move_up(modifier=m.name);bpy.ops.object.modifier_apply(modifier=m.name)
 tube('actual curved umbrella handle',[(.35,.08,.84),(.46,.08,.87),(cx,cn,1.00),(cx,cn,top+.035)],.012,bamboo,'ForeArm_L',14,4)
 for i in range(12):a=i/12*TAU;tube('actual radial parasol rib '+str(i),[(cx,cn,top-.008),(cx+r*.5*math.cos(a),cn+r*.5*math.sin(a),top-.075),(cx+r*math.cos(a),cn+r*math.sin(a),rim-.006)],.0045,bamboo,'ForeArm_L',8,4)

def yan(row):
 humanoid(row,.90,1.43,1.58,1.78,.285,.13);skin=material('yan_chixia_weathered_tan_face',(.56,.34,.18));hair=material('yan_chixia_thick_black_beard',(.047,.034,.025));red=material('yan_chixia_rough_redbrown_robe',(.28,.095,.045));inner=material('yan_chixia_inner_linen',(.35,.31,.21));belt=material('yan_chixia_leather_broad_belt',(.105,.066,.037));wood=material('yan_chixia_closed_wood_sword_box',(.26,.11,.040));metal=material('yan_chixia_brass_sword_box_bindings',(.40,.29,.105),.37);ink=material('yan_chixia_dark_eyes',(.02,.017,.014));shoe=material('yan_chixia_sturdy_black_boots',(.065,.047,.035))
 robe=loft('broad stocky martial robe',[(.11,.29,.19,0),(.54,.30,.19,0),(.91,.25,.17,0),(1.16,.29,.19,0),(1.44,.31,.18,0),(1.53,.14,.095,0)],red,folds=.06,sides=56)
 fitted_patch('coarse inner folded robe V',[(-.16,0,1.52),(.14,0,1.52),(.10,0,1.27),(0,0,1.09),(-.11,0,1.28)],inner,robe)
 loft('broad wrapped leather martial belt',[(.87,.27,.182,0),(1.01,.27,.182,0)],belt,sides=48)
 for side,s in[(1,'L'),(-1,'R')]:tailored_limb('rugged redbrown martial sleeve',s,[.13,.12],[.12,.072],red,skin,.047);tube('sturdy tall boot '+s,[(side*.13,0,.12),(side*.13,0,.38)],[.09,.085],shoe,'Shin_'+s,28,4);orb('wide martial boot sole '+s,(side*.13,.105,.064),(.091,.165,.06),shoe,'Shin_'+s,28,16)
 tube('strong thick neck',[(0,0,1.48),(0,0,1.66)],.066,skin,'Head',24,4);human_face('yan broad weathered bearded head',1.77,skin,hair,ink,.168,chin=1.04,eyes=.026,brow=.016,age=True);short_hair('yan dark swept hair',1.77,hair,width=.175);orb('actual high martial topknot',(0,-.055,2.03),(.076,.070,.095),hair,'Head',32,22)
 for i in range(17):
  t=i/16;x=-.13+.26*t;tube('thick long wild individual beard lock '+str(i),[(x,.14,1.68),(x*.87,.235,1.52),(x*.58,.235,1.34+.06*math.cos(t*TAU))],[.024,.029,.002],hair,'Head',12,5)
 for side in[-1,1]:tube('big sweeping moustache '+str(side),[(0,.164,1.70),(side*.068,.177,1.67),(side*.13,.15,1.62)],[.022,.027,.008],hair,'Head',14,5)
 box('actual tall closed wooden sword box',(0,-.235,1.26),(.24,.15,1.10),wood,'Spine',.022)
 for z in[.78,1.12,1.60]:box('sword box brass retaining band '+str(z),(0,-.237,z),(.258,.165,.034),metal,'Spine',.004)
 tube('closed blade grip above box',[(0,-.235,1.77),(0,-.235,2.05)],[.025,.023],belt,'Spine',16,3);box('closed grip cross guard',(0,-.235,1.82),(.20,.042,.034),metal,'Spine',.008)
 for side in[-1,1]:tube('actual diagonal sword box carrying strap '+str(side),[(side*.18,-.18,1.56),(-side*.18,.16,1.18),(side*.18,-.18,.81)],.023,belt,'Spine',12,5)

def disk(name,p,r,mat,bone='Spine'):
 return mesh(name,[p]+[(p[0]+r*math.cos(i/64*TAU),p[1],p[2]+r*math.sin(i/64*TAU))for i in range(64)],[(0,i+1,(i+1)%64+1)for i in range(64)],mat,bone)

def taiji(name,p,r,white,black,bone='Spine',trigrams=False):
 disk(name+' ivory medallion',p,r,white,bone);pts=[]
 for i in range(33):a=math.pi*.5+math.pi*i/32;pts.append((p[0]+r*math.cos(a),p[1]+.003,p[2]+r*math.sin(a)))
 for i in range(1,33):a=-math.pi*.5+math.pi*i/32;pts.append((p[0]+r*.5*math.cos(a),p[1]+.003,p[2]-r*.5+r*.5*math.sin(a)))
 for i in range(1,33):a=-math.pi*.5-math.pi*i/32;pts.append((p[0]+r*.5*math.cos(a),p[1]+.003,p[2]+r*.5+r*.5*math.sin(a)))
 panel(name+' true curved dark half',pts,black,bone,.002);disk(name+' lower ivory dot',(p[0],p[1]+.006,p[2]-r*.5),r*.15,white,bone);disk(name+' upper dark dot',(p[0],p[1]+.006,p[2]+r*.5),r*.15,black,bone)
 if trigrams:
  for k in range(8):
   a=k/8*TAU;u=Vector((math.cos(a),0,math.sin(a)));v=Vector((-math.sin(a),0,math.cos(a)))
   for j in range(3):
    mid=Vector(p)+u*r*(1.30+j*.18)+Vector((0,.002,0));span=r*.27
    if(k>>j)&1:
     face_line(name+' broken trigram L'+str(k)+str(j),[mid-v*span,mid-v*span*.24],black,r*.045,bone);face_line(name+' broken trigram R'+str(k)+str(j),[mid+v*span*.24,mid+v*span],black,r*.045,bone)
    else:face_line(name+' full trigram '+str(k)+str(j),[mid-v*span,mid+v*span],black,r*.045,bone)

def granny(row):
 humanoid(row,.99,1.47,1.65,1.85,.27,.12,extra=[('Hem',(0,-.03,.98),(0,-.05,.22),'Spine')]);skin=material('tree_granny_pale_theatrical_face',(.61,.57,.40));ink=material('tree_granny_coiled_black_headdress',(.025,.023,.026));robe=material('tree_granny_black_burgundy_silk',(.10,.028,.045));red=material('tree_granny_muted_coral_lip',(.32,.045,.07));wood=material('tree_granny_actual_bark_roots',(.19,.10,.055));gold=material('tree_granny_filigree_gold',(.48,.31,.095),.32);green=material('tree_granny_observed_teal_eyeshadow',(.06,.27,.18));pearl=material('tree_granny_drop_pearls',(.67,.66,.51),.27)
 def hw(p):f=max(0,min(1,(1.01-p[2])/.7));return{'Spine':1-f,'Hem':f}
 torso=loft('wide burgundy dark root silk robe',[(.05,.42,.24,0),(.20,.39,.22,0),(.61,.31,.20,0),(1.06,.27,.18,0),(1.40,.30,.17,0),(1.57,.16,.11,0)],robe,folds=.09,sides=64,weight=hw)
 loft('broad black layered shoulder mantle',[(1.29,.33,.19,-.02),(1.43,.38,.22,-.02),(1.55,.23,.14,-.02),(1.62,.12,.085,-.02)],ink,sides=56)
 for side,s in[(1,'L'),(-1,'R')]:
  tailored_limb('granny broad draped sleeve',s,[.16,.18],[.18,.08],robe,wood,.043)
  for i in range(3):tube('elongated woody finger '+s+str(i),[(side*(.40+i*.014),.10,.96),(side*(.43+i*.025),.13,.82),(side*(.48+i*.035),.15,.79+i*.025)],[.010,.008,.002],wood,'ForeArm_'+s,10,4)
  for i in range(4):tube('actual branching shoulder root '+s+str(i),[(side*.10,-.07,1.46),(side*(.26+i*.033),-.08,1.59+i*.025),(side*(.40+i*.05),-.04,1.54+i*.05)],[.028,.017,.0015],wood,'Spine',14,4)
 tube('old pale neck',[(0,0,1.53),(0,0,1.70)],.06,skin,'Head',24,4);human_face('granny theatrical long jaw',1.84,skin,ink,ink,.145,chin=.67,eyes=.027,brow=.010,age=True)
 for side in[-1,1]:
  face_line('observed green dramatic eyeshadow '+str(side),[(side*.025,.117,1.89),(side*.061,.127,1.91),(side*.095,.105,1.90)],green,.012)
  face_line('sharply rising theatrical eyebrow '+str(side),[(side*.025,.115,1.935),(side*.07,.11,1.965),(side*.115,.087,1.985)],ink,.006)
  face_line('gold headdress dangling chain '+str(side),[(side*.17,.015,1.96),(side*.17,.02,1.68)],gold,.003);orb('large earring pearl '+str(side),(side*.17,.02,1.65),(.016,.016,.028),pearl,'Head',22,14)
 face_line('dark coral theatrical lips',[(-.034,.105,1.75),(0,.114,1.755),(.034,.105,1.75)],red,.007)
 loft('true tall black root crown base',[(1.95,.17,.13,-.02),(2.08,.16,.13,-.035),(2.18,.095,.09,-.06)],ink,'Head',sides=56)
 for i in range(9):
  t=i/8;x=-.22+.44*t;top=2.28+.16*math.sin(t*math.pi);tube('individual twisting black root crown tine '+str(i),[(x*.55,-.02,2.04),(x,-.02,2.20),(x*.88+.035*math.sin(i),-.02,top)],[.027,.022,.002],ink,'Head',14,5)
  orb('small individual gold root ornament '+str(i),(x,-.004,2.19),(.012,.012,.017),gold,'Head',18,12)
 loft('continuous long black back hair beneath root crown',[(1.23,.14,.06,-.13),(1.62,.16,.095,-.095),(1.89,.16,.11,-.055),(2.03,.10,.075,-.025)],ink,'Head',sides=56)
 for side in[-1,1]:tube('black long hair side '+str(side),[(side*.12,-.06,1.99),(side*.17,-.08,1.68),(side*.18,-.10,1.18)],[.065,.055,.008],ink,'Head',22,5)

def jiushu(row):
 humanoid(row,.87,1.35,1.49,1.67,.21,.095);skin=material('jiushu_lam_aged_warm_skin',(.65,.45,.28));gray=material('jiushu_distinct_silver_hair_brows',(.46,.44,.37));ink=material('jiushu_black_ink_robe_details',(.027,.029,.028));yellow=material('jiushu_saffron_taoist_woven_robe',(.62,.38,.055));ivory=material('jiushu_taiji_white_and_inner',(.72,.69,.57));wood=material('jiushu_real_peachwood_sword',(.34,.15,.055));red=material('jiushu_cinnabar_talisman_marks',(.36,.045,.035));paper=material('jiushu_talisman_paper',(.64,.49,.16))
 body=loft('long layered saffron taoist robe',[(.08,.27,.18,0),(.39,.25,.17,0),(.86,.22,.15,0),(1.18,.23,.145,0),(1.40,.24,.14,0),(1.45,.105,.075,0)],yellow,folds=.05,sides=56)
 for side,s in[(1,'L'),(-1,'R')]:
  tailored_limb('broad saffron ritual sleeve',s,[.12,.14],[.14,.07],yellow,skin,.035);orb('taoist black cloth shoe '+s,(side*.095,.10,.057),(.065,.14,.05),ink,'Shin_'+s,24,14)
  fitted_patch('black diagonal ritual robe collar '+s,[(side*.13,0,1.44),(side*.06,0,1.44),(-side*.07,0,1.22),(-side*.10,0,1.27)],ink,body)
 loft('black ritual waist sash',[(.85,.23,.16,0),(.94,.23,.16,0)],ink,sides=48);taiji('actual chest bagua',(0,.158,1.12),.082,ivory,ink,trigrams=True)
 tube('aged slim neck',[(0,0,1.42),(0,0,1.54)],.05,skin,'Head',24,4);human_face('jiushu aged angular expressive face',1.66,skin,gray,ink,.138,chin=.73,eyes=.024,brow=.010,age=True);short_hair('jiushu short silver hair',1.66,gray,style='aged',width=.143)
 for side in[-1,1]:face_line('iconic thin dark moustache '+str(side),[(0,.146,1.602),(side*.024,.14,1.605),(side*.050,.12,1.592)],ink,.006)
 box('real black ritual crown base',(0,-.018,1.87),(.25,.17,.11),ink,'Head',.026);loft('actual tapered black ritual crown',[(1.87,.12,.08,-.018),(1.99,.085,.065,-.018),(2.04,.05,.04,-.018)],ink,'Head',sides=36);taiji('small crown yin yang',(0,.070,1.94),.038,ivory,yellow,'Head')
 for side in[-1,1]:face_line('gold crown edge '+str(side),[(side*.12,.07,1.83),(side*.10,.07,1.97),(side*.045,.055,2.04)],yellow,.006)
 # A wooden ceremonial object kept pointing down, never a combat blade.
 tube('peachwood ritual sword grip',[(-.35,.08,.88),(-.35,.08,1.05)],[.014,.012],wood,'ForeArm_R',12,3);box('wooden ceremonial crossguard',(-.35,.08,.85),(.16,.028,.027),wood,'ForeArm_R',.008);panel('solid peachwood ceremonial sword blade',[(-.376,.08,.85),(-.372,.08,.36),(-.35,.08,.28),(-.328,.08,.36),(-.324,.08,.85)],wood,'ForeArm_R',.024)
 panel('real talisman paper held in left hand',[(.335,.12,.88),(.39,.12,.88),(.39,.12,1.08),(.335,.12,1.08)],paper,'ForeArm_L',.005)
 for i in range(5):face_line('original park talisman ink line '+str(i),[(.345,.125,1.05-i*.028),(.38,.125,1.035-i*.028),(.35,.125,1.02-i*.028)],red,.0025,'ForeArm_L')

def qiusheng(row):
 humanoid(row,.91,1.39,1.55,1.74,.23,.10);skin=material('qiusheng_warm_young_skin',(.67,.47,.30));hair=material('qiusheng_wavy_black_hair',(.029,.026,.025));navy=material('qiusheng_inkblue_martial_short_jacket',(.055,.105,.16));white=material('qiusheng_pale_inner_collar',(.68,.65,.55));ink=material('qiusheng_dark_eyes_trouser',(.035,.033,.029));cloth=material('qiusheng_gray_black_trousers',(.13,.14,.135));paper=material('qiusheng_visible_talisman_pouch',(.54,.39,.12));cord=material('qiusheng_pouch_brown_cord',(.17,.095,.04))
 body=loft('athletic young short martial jacket',[(.87,.18,.12,0),(1.12,.21,.13,0),(1.37,.25,.14,0),(1.48,.11,.075,0)],navy,sides=48)
 for side,s in[(1,'L'),(-1,'R')]:tailored_limb('qiusheng cuffed jacket',s,[.085,.073],[.073,.044],navy,skin,.036);fitted_patch('pale inner mandarin collar '+s,[(side*.11,0,1.48),(side*.05,0,1.48),(-side*.014,0,1.33),(-side*.035,0,1.37)],white,body)
 for z in[.98,1.10,1.22,1.34]:face_line('actual Chinese frog jacket closure '+str(z),[(-.04,.139,z),(.04,.139,z)],ink,.006,'Spine');orb('frog closure knot '+str(z),(.015,.144,z),(.010,.008,.010),ink,'Spine',16,10)
 trousers('qiusheng martial',.91,.10,cloth,ink,.085);tube('young athletic neck',[(0,0,1.45),(0,0,1.59)],.056,skin,'Head',24,4);human_face('qiusheng distinct young strong jaw',1.73,skin,hair,ink,.146,chin=.92,eyes=.025,brow=.009);short_hair('qiusheng wavy short black cut',1.73,hair,style='actor',width=.151)
 for side in[-1,1]:tube('qiusheng loose wavy temple curl '+str(side),[(side*.105,0,1.91),(side*.125,.095,1.85),(side*.085,.12,1.82)],[.021,.016,.002],hair,'Head',12,5)
 box('real hip talisman cloth pouch',(.235,.015,.96),(.12,.085,.16),cord,'Spine',.018)
 for i in range(3):box('three actual paper charms in pouch '+str(i),(.208+i*.028,.022,1.061+i*.008),(.021,.016,.084),paper,'Spine',.002)
 tube('actual pouch shoulder cord',[(.23,.015,1.02),(.16,.13,1.25),(-.14,.055,1.44)],.008,cord,'Spine',10,4)

def wencai(row):
 humanoid(row,.77,1.25,1.39,1.58,.225,.115);skin=material('wencai_round_warm_comic_face',(.69,.49,.30));hair=material('wencai_black_bowl_fringe',(.032,.027,.022));brown=material('wencai_observed_brown_frog_shirt',(.32,.20,.105));ink=material('wencai_dark_loose_trouser',(.06,.06,.05));sack=material('wencai_rice_bag_woven_flax',(.48,.37,.19));rice=material('wencai_actual_glutinous_rice',(.75,.72,.58));cord=material('wencai_dark_brown_drawstring',(.16,.09,.035))
 body=loft('round loose brown Chinese short shirt',[(.73,.22,.145,0),(1.00,.255,.17,0),(1.23,.245,.15,0),(1.33,.13,.085,0)],brown,folds=.025,sides=56)
 for s in['L','R']:tailored_limb('wencai loose brown sleeve',s,[.10,.085],[.085,.055],brown,skin,.038)
 for z in[.85,.98,1.11,1.24]:face_line('actual brown shirt frog button '+str(z),[(-.045,.172,z),(.045,.172,z)],cord,.006,'Spine');orb('shirt button cord knot '+str(z),(.015,.178,z),(.012,.008,.010),cord,'Spine',18,12)
 trousers('wencai baggy',.77,.115,ink,cord,.102);tube('short broad comic neck',[(0,0,1.30),(0,0,1.46)],.061,skin,'Head',24,4);human_face('wencai broad round cheeked comic face',1.57,skin,hair,ink,.158,chin=1.0,eyes=.027,brow=.006);orb('wencai round broad comic nose',(0,.146,1.54),(.035,.028,.024),skin,'Head',28,18);short_hair('wencai blunt thick fringe',1.57,hair,style='blunt',width=.166)
 # The source still's glasses are a comic performance accessory. They are
 # included as genuine thin rims; no false photographic face texture.
 for side in[-1,1]:circle('wencai round wire spectacle '+str(side),(side*.067,.140,1.59),.039,.037,cord,'Head',.0025)
 face_line('wencai wire glasses bridge',[(-.026,.142,1.59),(0,.151,1.594),(.026,.142,1.59)],cord,.0025)
 bag_start=len(PARTS);bag=loft('real rounded full rice sack',[(.53,.075,.065,.10),(.58,.105,.085,.10),(.76,.11,.09,.10),(.86,.072,.07,.10),(.89,.07,.068,.10)],sack,'ForeArm_L',folds=.09,sides=40)
 for v in bag.data.vertices:v.co.x+=.37
 tube('real gathered sack mouth drawstring',[(.37+.073*math.cos(i/40*TAU),.10+.068*math.sin(i/40*TAU),.867)for i in range(41)],.005,cord,'ForeArm_L',8,2)
 for i in range(32):
  a=i*2.39996;r=.058*math.sqrt((i+.5)/32);orb('individual visible rice grain '+str(i),(.37+r*math.cos(a),.10+r*math.sin(a),.882+.007*math.sin(i)),(.004,.009,.004),rice,'ForeArm_L',12,8)
 for ob in PARTS[bag_start:]:
  for vertex in ob.data.vertices:vertex.co.z-=.12

def ma(row):
 humanoid(row,.93,1.36,1.50,1.69,.17,.082,extra=[('Skirt',(0,0,.93),(0,0,.64),'Spine')]);skin=material('ma_xiaoling_pale_warm_skin',(.78,.60,.46));hair=material('ma_xiaoling_observed_long_chestnut_curls',(.17,.075,.032));white=material('ma_xiaoling_observed_white_soft_jacket',(.82,.81,.74));blue=material('ma_xiaoling_observed_blue_skirt',(.16,.30,.43));ink=material('ma_xiaoling_warm_dark_eyes',(.031,.023,.025));metal=material('ma_xiaoling_exorcist_case_metal',(.36,.39,.40),.35);gray=material('ma_xiaoling_case_dark_edge',(.09,.105,.11));pearl=material('ma_xiaoling_ear_stud',(.74,.73,.63),.25)
 jacket=loft('fitted white soft cropped jacket',[(.94,.145,.095,0),(1.15,.18,.11,0),(1.36,.185,.11,0),(1.43,.105,.075,0)],white,sides=48)
 for s in['L','R']:tailored_limb('ma soft white jacket sleeve',s,[.072,.067],[.067,.045],white,skin,.029)
 # Physically modelled pleat ridges with real thickness and skirt bones.
 loft('blue flared pleated skirt',[(.66,.225,.14,0),(.75,.203,.13,0),(.94,.15,.10,0)],blue,'Skirt',folds=.07,sides=80)
 for side,s in[(1,'L'),(-1,'R')]:
  d=next(x for x in CTX['defs']if x[0]=='Leg_'+s);tube('natural uncovered leg above boot '+s,[d[1],d[2]],[.058,.045],skin,'Leg_'+s,28,5);tube('white tall boot calf '+s,[(side*.082,.01,.49),(side*.082,.035,.12)],[.056,.042],white,'Shin_'+s,28,6);orb('white high boot rounded toe '+s,(side*.082,.105,.068),(.051,.145,.055),white,'Shin_'+s,28,16);box('actual white boot heel '+s,(side*.082,-.006,.032),(.06,.065,.06),white,'Shin_'+s,.006)
 loft('large cozy white folded scarf',[(1.39,.12,.085,0),(1.46,.13,.09,0),(1.50,.08,.06,0)],white,sides=48);tube('slim adult neck',[(0,0,1.42),(0,0,1.56)],.045,skin,'Head',24,4);human_face('ma xiaoling long gentle adult face',1.68,skin,hair,ink,.128,chin=.74,eyes=.025,brow=.005)
 loft('long brown hair continuous back volume',[(1.12,.09,.05,-.115),(1.23,.125,.08,-.11),(1.62,.13,.10,-.07),(1.81,.11,.08,-.02),(1.85,.02,.02,-.015)],hair,'Head',sides=48);orb('full crown scalp under hair band',(0,-.025,1.76),(.137,.112,.115),hair,'Head',48,30)
 for i in range(13):
  x=-.112+i*.224/12;phase=i*.8;tube('physically exposed cascading back curl '+str(i),[(x*.70,-.145,1.76),(x+.008*math.sin(phase),-.190,1.57),(x-.012*math.sin(phase),-.218,1.39),(x+.016*math.cos(phase),-.21,1.21),(x-.012*math.sin(phase),-.17,1.04+.03*math.cos(phase))],[.015,.018,.019,.018,.002],hair,'Head',12,5)
 for side in[-1,1]:
  for i in range(7):
   x=side*(.139+i*.008);tube('individually wavy long chestnut curl '+str(side)+str(i),[(x*.65,-.015,1.82),(x,.035,1.66),(x+side*.022,.015,1.43),(x-side*.018,-.025,1.21),(x+side*.028,-.05,1.08)],[.018,.019,.018,.014,.003],hair,'Head',12,5)
  orb('small genuine ear pearl '+str(side),(side*.13,.016,1.64),(.008,.008,.009),pearl,'Head',18,12)
 for i in range(6):tube('short side swept brown forelock '+str(i),[(-.035+i*.023,-.005,1.82),(.005+i*.022,.08,1.78),(.075+i*.012,.104,1.70-i*.008)],[.018,.022,.002],hair,'Head',12,4)
 tube('wide actual white hair band',[(-.14,-.015,1.72),(-.11,-.035,1.81),(0,-.045,1.86),(.11,-.035,1.81),(.14,-.015,1.72)],.019,white,'Head',16,5)
 box('real closed exorcist aluminium tool case',(.35,.085,.67),(.23,.10,.22),metal,'ForeArm_L',.016)
 for x in[.244,.456]:box('tool case dark edge '+str(x),(x,.085,.67),(.012,.11,.23),gray,'ForeArm_L',.004)
 tube('actual case carrying handle',[(.30,.085,.78),(.30,.085,.84),(.40,.085,.84),(.40,.085,.78)],.010,gray,'ForeArm_L',12,3)
 for x in[.28,.42]:box('two genuine case latches '+str(x),(x,.143,.745),(.019,.008,.025),gray,'ForeArm_L',.003)

def kuang(row):
 humanoid(row,.96,1.46,1.64,1.83,.23,.10,extra=[('Coat',(0,-.03,.98),(0,-.06,.60),'Spine')]);skin=material('kuang_tianyou_warm_mature_skin',(.67,.47,.32));hair=material('kuang_tianyou_short_dark_brown_hair',(.085,.046,.024));coat=material('kuang_tianyou_observed_black_leather_coat',(.033,.038,.041),.45);knit=material('kuang_tianyou_observed_black_turtleneck',(.045,.047,.043));pant=material('kuang_tianyou_dark_trouser',(.07,.075,.078));ink=material('kuang_tianyou_dark_eyes_shoes',(.019,.019,.018));silver=material('kuang_tianyou_thin_oval_sunglasses_rim',(.48,.50,.46),.25);lens=material('kuang_tianyou_gray_sunglasses_lens',(.13,.15,.145),.30)
 loft('black tall fitted turtleneck',[(.93,.16,.105,0),(1.29,.20,.12,0),(1.49,.21,.125,0),(1.60,.085,.07,0)],knit,sides=48)
 def cw(p):f=max(0,min(1,(1.00-p[2])/.37));return{'Spine':1-f,'Coat':f}
 body=loft('long genuine black leather coat',[(.60,.25,.16,-.02),(.82,.23,.15,-.02),(1.15,.21,.145,-.02),(1.45,.255,.15,-.02),(1.58,.13,.085,-.02)],coat,sides=56,weight=cw)
 fitted_patch('exposed turtleneck opening',[(-.10,0,1.58),(.10,0,1.58),(.045,0,1.15),(-.045,0,1.15)],knit,body)
 for side,s in[(1,'L'),(-1,'R')]:
  tailored_limb('black leather coat sleeve',s,[.085,.075],[.075,.048],coat,skin,.035);fitted_patch('large pointed leather trench lapel '+s,[(side*.11,0,1.57),(side*.22,0,1.42),(side*.13,0,1.34),(side*.055,0,1.12)],coat,body)
  for z in[1.01,1.21,1.37]:orb('observed large circular coat button '+s+str(z),(side*.115,.141,z),(.018,.008,.018),silver,'Spine',22,14)
 trousers('kuang',.96,.10,pant,ink,.077);tube('mature broad neck',[(0,0,1.54),(0,0,1.69)],.056,skin,'Head',24,4);human_face('kuang mature angular strong jaw',1.82,skin,hair,ink,.145,chin=.94,eyes=.025,brow=.007,age=True);short_hair('kuang irregular short brown hair',1.82,hair,style='police',width=.151)
 for side in[-1,1]:
  orb('real shallow oval gray sunglass lens '+str(side),(side*.061,.134,1.84),(.040,.006,.028),lens,'Head',28,18);circle('thin silver oval sunglass rim '+str(side),(side*.061,.142,1.84),.043,.030,silver,'Head',.0026);face_line('sunglasses actual side arm '+str(side),[(side*.10,.135,1.85),(side*.146,-.01,1.85)],silver,.003)
 face_line('silver sunglass bridge',[(-.019,.143,1.845),(0,.15,1.85),(.019,.143,1.845)],silver,.0025)

RECIPES={'medama-oyaji':medama,'ittan-momen':ittan,'nurikabe':nurikabe,'kitaro':kitaro,'nezumi-otoko':nezumi,'neko-musume':neko,'misuzu':misuzu,'natsume':natsume,'hiiragi':hiiragi,'natori':natori,'nie-xiaoqian':nie,'ning-caichen':ning,'yan-chixia':yan,'tree-granny':granny,'jiu-shu':jiushu,'qiusheng':qiusheng,'wencai':wencai,'ma-xiaoling':ma,'kuang-tianyou':kuang}
SOCKETS={'medama-oyaji':((0,0,.35),(0,.13,.30)),'ittan-momen':((0,0,1.30),(0,.04,1.15)),'nurikabe':((0,0,1.60),(0,.18,1.42)),'kitaro':((0,0,1.24),(0,.12,1.15)),'nezumi-otoko':((0,.10,1.64),(0,.22,1.39)),'neko-musume':((0,0,1.57),(0,.11,1.50)),'misuzu':((0,.05,3.02),(0,.64,2.69)),'natsume':((0,0,1.60),(0,.11,1.51)),'hiiragi':((0,.02,1.65),(0,.14,1.54)),'natori':((0,0,1.77),(0,.11,1.68)),'nie-xiaoqian':((0,0,1.65),(0,.11,1.56)),'ning-caichen':((0,0,1.69),(0,.11,1.60)),'yan-chixia':((0,0,1.77),(0,.12,1.68))}
SOCKETS.update({'tree-granny':((0,0,1.84),(0,.11,1.75)),'jiu-shu':((0,0,1.66),(0,.11,1.57)),'qiusheng':((0,0,1.73),(0,.11,1.64)),'wencai':((0,0,1.57),(0,.11,1.48)),'ma-xiaoling':((0,0,1.68),(0,.11,1.59)),'kuang-tianyou':((0,0,1.82),(0,.11,1.73))})

def clips(row):
 r=CTX['rig'];prefix=CTX['prefix'];names={d[0]for d in CTX['defs']};id=row['id']
 for label,duration in[('idle',4),('walk',1.8 if id=='nurikabe'else 1.2),('greet',2.4),('parade',2.4)]:
  action=bpy.data.actions.new(id+'__'+label);r.animation_data_create();r.animation_data.action=action
  for f in range(0,round(duration*FPS)+1,3):
   u=f/FPS/duration;wave=math.sin(u*TAU);env=math.sin(u*math.pi)**2
   for b in r.pose.bones:b.rotation_euler=(0,0,0);b.location=(0,0,0);b.scale=(1,1,1)
   def pose(name,rot=None,loc=None):
    if name not in names:return
    b=r.pose.bones[prefix+name]
    if rot is not None:b.rotation_euler=rot
    if loc is not None:b.location=loc
   pose('Spine',loc=(0,.004*wave,0));pose('Head',rot=(.012*wave,.025*wave,0))
   if label in['walk','parade']:
    for s,sign in[('L',1),('R',-1)]:pose('Leg_'+s,rot=(.28*wave*sign,0,0));pose('Shin_'+s,rot=(max(0,-wave*sign)*.22,0,0));pose('Arm_'+s,rot=(-.12*wave*sign,0,0))
   if label=='greet':pose('Head',rot=(.07*env,.05*wave*env,0));pose('Arm_L',rot=(.1*env,0,.18*env));pose('ForeArm_L',rot=(.15*env,.12*wave*env,0))
   if id=='medama-oyaji':pose('Spine',loc=(0,.003*wave,0));pose('Head',rot=(.015*wave,.10*wave,0));pose('Arm_L',rot=(.12*env if label=='greet'else .02*wave,0,.16*env if label=='greet'else 0))
   if id=='ittan-momen':
    pose('Root',loc=(0,.035*wave,0));pose('Head',rot=(.04*wave,.025*wave,0));pose('Tail1',rot=(.12*wave,0,.03*wave));pose('Tail2',rot=(.16*math.sin(u*TAU-.7),0,.04*wave));pose('Tail3',rot=(.22*math.sin(u*TAU-1.3),0,.06*wave));pose('Arm_L',rot=(.08*wave,0,.08*env));pose('Arm_R',rot=(-.08*wave,0,-.08*env))
   if id=='nurikabe':pose('Head',rot=(0,0,0));pose('Spine',rot=(0,.012*wave,.012*wave),loc=(0,.004*wave,0));pose('Arm_L',rot=(.05*wave,0,.12*env if label=='greet'else 0));pose('Arm_R',rot=(-.05*wave,0,0))
   if id=='kitaro'and label=='greet':pose('Head',rot=(.10*env,.04*wave*env,0));pose('Arm_L',rot=(.16*env,0,.2*env))
   if id=='nezumi-otoko':pose('Head',rot=(.02*wave,.05*wave,0));pose('ForeArm_L',rot=(.07*env if label=='greet'else .02*wave,0,.05*env))
   if id=='neko-musume'and label=='greet':pose('Head',rot=(.04*env,.06*env,0));pose('Arm_L',rot=(.10*env,0,.18*env));pose('ForeArm_L',rot=(.25*env,.16*wave*env,0))
   if id=='misuzu':pose('Head',rot=(.045*env if label=='greet'else .015*wave,.035*wave,0));pose('Spine',rot=(.018*wave,0,0));pose('Arm_R',rot=(.04*wave,0,-.08*env if label=='greet'else 0))
   if id=='natsume':
    pose('ForeArm_L',rot=(.10*env if label=='greet'else .018*wave,0,.025*env));pose('Head',rot=(.09*env if label=='greet'else .012*wave,.035*wave*env,0))
   if id=='hiiragi':
    pose('Head',rot=(.12*env if label=='greet'else .016*wave,.025*wave,0));pose('Hem',rot=(.02*wave,0,.018*wave));pose('Arm_L',rot=(.04*wave,0,.07*env));pose('Arm_R',rot=(-.04*wave,0,-.07*env))
   if id=='natori':
    pose('Head',rot=(.035*env,.06*wave*env,0));pose('Arm_L',rot=(.09*env,0,.09*env));pose('ForeArm_L',rot=(.20*env,.11*wave*env,0))
   if id=='nie-xiaoqian':
    pose('Root',loc=(0,.02*wave,0));pose('Head',rot=(.055*env if label=='greet'else .012*wave,.03*wave,0));pose('Hem',rot=(.028*wave,0,.018*wave));pose('Arm_L',rot=(.015*wave,0,.08*env));pose('Arm_R',rot=(-.015*wave,0,-.08*env))
    for s,phase in [('L',0),('R',1.2)]:pose('Ribbon'+s,rot=(.08*math.sin(u*TAU+phase),0,.035*wave));pose('Ribbon'+s+'Tip',rot=(.14*math.sin(u*TAU+phase-.8),0,.05*wave))
   if id=='ning-caichen':
    # The umbrella hand is kept steady during steps; a restrained bow does
    # not throw a two metre parasol through the scholar's face.
    pose('Arm_L',rot=(.012*wave,0,.025*env));pose('ForeArm_L',rot=(.012*wave,0,0));pose('Head',rot=(.10*env if label=='greet'else .012*wave,.02*wave,0));pose('Arm_R',rot=(.06*wave if label in['walk','parade']else .045*env,0,-.04*env))
   if id=='yan-chixia':
    pose('Head',rot=(.085*env if label=='greet'else .018*wave,.025*wave,0));pose('Arm_L',rot=(.15*env,0,.12*env));pose('ForeArm_L',rot=(.18*env,0,0));pose('Arm_R',rot=(.12*env,0,-.12*env));pose('ForeArm_R',rot=(.18*env,0,0))
   if id=='tree-granny':
    pose('Head',rot=(.035*env,.065*wave,0));pose('Arm_L',rot=(.025*wave,0,.11*env));pose('Arm_R',rot=(-.025*wave,0,-.11*env));pose('Hem',rot=(.02*wave,0,.018*wave))
   if id=='jiu-shu':
    pose('Head',rot=(.085*env if label=='greet'else .01*wave,.025*wave,0));pose('Arm_L',rot=(.10*env,0,.08*env));pose('ForeArm_L',rot=(.24*env,.07*wave*env,0));pose('Arm_R',rot=(.015*wave,0,-.025*env));pose('ForeArm_R',rot=(.02*wave,0,0))
   if id=='qiusheng'and label=='greet':pose('Head',rot=(.08*env,.025*wave*env,0));pose('Arm_R',rot=(.18*env,0,-.12*env));pose('ForeArm_R',rot=(.34*env,0,0))
   if id=='wencai':pose('Head',rot=(.06*env if label=='greet'else .02*wave,.035*wave,0));pose('Arm_L',rot=(.06*env,0,.04*env));pose('ForeArm_L',rot=(.10*env,.04*wave*env,0));pose('Arm_R',rot=(.03*wave,0,-.08*env))
   if id=='ma-xiaoling':
    pose('Head',rot=(.03*env,.035*wave,0));pose('Arm_L',rot=(.012*wave,0,.02*env));pose('ForeArm_L',rot=(.02*wave,0,0));pose('Arm_R',rot=(.12*env,0,-.17*env));pose('ForeArm_R',rot=(.20*env,.13*wave*env,0));pose('Skirt',rot=(.012*wave,0,.008*wave))
   if id=='kuang-tianyou':pose('Head',rot=(.045*env if label=='greet'else .01*wave,.045*wave,0));pose('Coat',rot=(.02*wave,0,.008*wave));pose('Arm_R',rot=(.08*env,0,-.09*env));pose('ForeArm_R',rot=(.14*env,0,0))
   for b in r.pose.bones:
    b.keyframe_insert(data_path='rotation_euler',frame=f);b.keyframe_insert(data_path='location',frame=f);b.keyframe_insert(data_path='scale',frame=f)
  track=r.animation_data.nla_tracks.new();track.name=action.name;track.strips.new(action.name,0,action)
 r.animation_data.action=None

def humanoid(row,hip,chest,neck,head,shoulder,legx,extra=()):
 defs=[('Root',(0,0,0),(0,0,.1),None),('Spine',(0,0,hip),(0,0,neck),'Root'),('Head',(0,0,neck),(0,0,head),'Spine')]
 for s,sign in [('L',1),('R',-1)]:
  elbow=(sign*(shoulder+.12),0,chest-.25);hand=(sign*(shoulder+.15),.08,chest-.49);knee=(sign*legx,.01,hip*.51)
  defs.extend([('Arm_'+s,(sign*shoulder,0,chest),elbow,'Spine'),('ForeArm_'+s,elbow,hand,'Arm_'+s),('Leg_'+s,(sign*legx,0,hip),knee,'Root'),('Shin_'+s,knee,(sign*legx,.04,.10),'Leg_'+s)])
 defs.extend(extra);return rig(row,defs)

def circle(name,p,rx,rz,mat,bone='Spine',r=.007):
 return tube(name,[(p[0]+rx*math.cos(i/48*TAU),p[1],p[2]+rz*math.sin(i/48*TAU))for i in range(49)],r,mat,bone,8,1)

def fitted_patch(name,points,mat,body):
 from mathutils.geometry import tessellate_polygon
 bpy.context.view_layer.update();tree=BVHTree.FromObject(body,bpy.context.evaluated_depsgraph_get());tris=tessellate_polygon([[Vector(p)for p in points]]);verts=[];faces=[];steps=22
 def project(p):
  x=p.x
  for _ in range(20):
   hit,_,_,_=tree.ray_cast(Vector((x,1,p.z)),Vector((0,-1,0)),3)
   if hit:return (hit.x,hit.y+.014,hit.z)
   x*=.97
  raise RuntimeError('Cloth patch misses body: '+name)
 for tri in tris:
  a,b,c=[Vector(points[index])for index in tri]if isinstance(tri[0],int)else tri
  indices={}
  for i in range(steps+1):
   for j in range(steps+1-i):indices[(i,j)]=len(verts);verts.append(project(a+(b-a)*(i/steps)+(c-a)*(j/steps)))
  for i in range(steps):
   for j in range(steps-i):
    faces.append((indices[i,j],indices[i+1,j],indices[i,j+1]))
    if i+j<steps-1:faces.append((indices[i+1,j],indices[i+1,j+1],indices[i,j+1]))
 return mesh(name,verts,faces,mat)

def bone_hand(name,p,mat,bone,scale=.04):
 orb(name+' palm',p,(scale,scale*.60,scale*1.3),mat,bone,20,12)
 for i in range(4):x=p[0]+(i-1.5)*scale*.4;tube(name+' individual finger '+str(i),[(x,p[1],p[2]-.01),(x,p[1]+scale*.2,p[2]-scale*1.7),(x,p[1]+scale*.5,p[2]-scale*2.3)],[scale*.16,scale*.13,scale*.08],mat,bone,8,3)


def build():
 TARGET.mkdir(exist_ok=True,parents=True);(TARGET/'textures').mkdir(exist_ok=True);source=TARGET/'editable.blend'
 if source.exists():raise RuntimeError('Editable source exists; preserve it and use a new --revision')
 roster=json.loads((OUT/'roster-assignment.json').read_text(encoding='utf8'));references=json.loads((OUT/'references/reviewed.json').read_text(encoding='utf8'));rows=[r for id in IDS for r in roster['characters']if r['id']==id];bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0;roots=[];metadata=[]
 for row in rows:
  row={**row,'matchingFeatures':references[row['id']].get('features',row['matchingFeatures'])}
  assert references[row['id']]['reviewed'],'No unreviewed reference fallback';RECIPES[row['id']](row);clips(row);root=CTX['root'];roots.append(root);root['name']=row['name'];root['source']=row['source'];root['matchingFeatures']='; '.join(row['matchingFeatures'])
  for kind,p in zip(['HEAD','MOUTH'],SOCKETS[row['id']]):
   ob=empty(root.name+'_'+kind+'_SOCKET');ob.parent=CTX['rig'];ob.parent_type='BONE';ob.parent_bone=CTX['prefix']+'Head';bpy.context.view_layer.update();ob.matrix_world=Matrix.Translation(p)
  points=[o.matrix_world@v.co for o in PARTS if o.parent==root for v in o.data.vertices];lo=[min(p[i]for p in points)for i in range(3)];hi=[max(p[i]for p in points)for i in range(3)]
  metadata.append({**{k:row[k]for k in['id','name','source','region','locomotion','matchingFeatures','characterRoot','rig','clips']},'referenceImages':references[row['id']]['images'],'referenceReview':references[row['id']]['notes'],'height':hi[2]-lo[2],'radius':max(abs(lo[0]),abs(hi[0])),'headSocket':root.name+'_HEAD_SOCKET','mouthSocket':root.name+'_MOUTH_SOCKET','forwardAxis':'-Z','upAxis':'Y','boundsNative':{'min':lo,'max':hi},'actualSourceModeled':True,'visualReviewed':False})
  print('CAST_THIRD_MODELED',row['id'],flush=True)
 bpy.context.scene.frame_set(0);bpy.context.scene.render.fps=FPS;bpy.ops.wm.save_as_mainfile(filepath=str(source));merge_runtime(roots);stage=TARGET/'staging';stage.mkdir(exist_ok=True);glb=stage/'characters.glb';bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_cameras=False,export_lights=False)
 raw=glb.read_bytes();import struct;length=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+length]);triangles=sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes']for p in m['primitives']);layout={'schemaVersion':1,'id':'parade-cast-'+args.revision,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':sha(source),'runtime':glb.relative_to(ROOT).as_posix(),'runtimeSha256':sha(glb),'forwardAxis':'-Z','upAxis':'Y','characters':metadata,'triangles':triangles,'runtimeIntegrated':False,'userApproved':False,'reviewStatus':'Individually referenced Blender fan models; actual source render review pending','sourceCredits':['Original fan rendition geometry, native rig and performances; low-level geometry helpers reused from reviewed cast tools.','Toei, Natsume animation/licensed game, Hong Kong Film Archive and Fortune Star images are visual reference only; no source image projection, downloaded character model or movie footage in runtime.']};write(TARGET/'layout.json',layout);write(stage/'layout.json',layout);print('CAST_THIRD_EXPORTED',json.dumps({'bytes':len(raw),'characters':len(metadata),'triangles':triangles,'animations':len(g.get('animations',[]))}),flush=True)

def render():
 layout=json.loads((TARGET/'layout.json').read_text(encoding='utf8'));assert sha(ROOT/layout['source'])==layout['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']));scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=20;scene.cycles.use_denoising=True;scene.render.resolution_x=900;scene.render.resolution_y=1000;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX';scene.frame_set(0)
 if args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for d in prefs.devices:d.use=d.type!='CPU'
  scene.cycles.device='GPU'
 world=bpy.data.worlds.new('Second cast physical reference review');world.use_nodes=True;world.node_tree.nodes['Background'].inputs['Color'].default_value=(.22,.27,.34,1);world.node_tree.nodes['Background'].inputs['Strength'].default_value=.65;scene.world=world
 cd=bpy.data.cameras.new('Second cast actual source camera');cam=bpy.data.objects.new(cd.name,cd);scene.collection.objects.link(cam);cd.type='ORTHO';scene.camera=cam;ld=bpy.data.lights.new('Second cast softbox','AREA');ld.energy=500;ld.size=4;lamp=bpy.data.objects.new(ld.name,ld);scene.collection.objects.link(lamp)
 for o in bpy.data.objects:
  if o.type=='MESH':o.hide_render=True
 records=[]
 for row in layout['characters']:
  root=bpy.data.objects[row['characterRoot']];objects=[o for o in root.children_recursive if o.type=='MESH']
  for o in objects:o.hide_render=False
  if args.pose_only:
   for rig_object in [o for o in bpy.data.objects if o.type=='ARMATURE']:
    for track in rig_object.animation_data.nla_tracks:track.mute=track.name!=row['clips']['greet']
   scene.frame_set(36)
  else:scene.frame_set(0)
  h=row['height'];lo=row['boundsNative']['min'];hi=row['boundsNative']['max'];target=Vector(tuple((lo[k]+hi[k])/2 for k in range(3)));cd.ortho_scale=max(h*1.27,row['radius']*2.65,(hi[1]-lo[1])*1.25);lamp.location=target+Vector((h,h*1.8,h*1.5));lamp.rotation_euler=(target-lamp.location).to_track_quat('-Z','Y').to_euler()
  views=[('greet',target+Vector((h*.8,h*2.8,h*.4)))]if args.pose_only else[('front',target+Vector((h*.8,h*2.8,h*.4))),('back',target+Vector((-h*.8,-h*2.8,h*.4)))]
  for view,location in views:
   cam.location=location;cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();path=TARGET/(row['id']+'-'+view+'.png');scene.render.filepath=str(path);bpy.ops.render.render(write_still=True);records.append({'id':row['id'],'view':view,'path':path.relative_to(ROOT).as_posix(),'sha256':sha(path),'sourceSha256':layout['sourceSha256'],'actualBlenderRender':True})
  for o in objects:o.hide_render=True
 write(TARGET/('pose-index.json'if args.pose_only else'render-index.json'),{'scope':'Actual native greet pose'if args.pose_only else'Actual source front/back renders, not integrated gameplay or user approval','records':records})

if args.render_only or args.pose_only:render()
else:build()
