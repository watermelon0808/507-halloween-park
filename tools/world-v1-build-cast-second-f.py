"""Second reviewed fan-cast batch. Distinct authored character silhouettes.
Shared geometry/rig helpers copied from the existing first-cast production tool;
no first-cast source or roster status is modified.
"""
from pathlib import Path
import argparse,bpy,hashlib,json,math,sys
import numpy as np
from mathutils import Vector,Matrix
from mathutils.bvhtree import BVHTree
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/cast-second-f'
P=argparse.ArgumentParser();P.add_argument('--render-only',action='store_true');P.add_argument('--pose-only',action='store_true');P.add_argument('--gpu',action='store_true');P.add_argument('--revision',default='second-01');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
TARGET=OUT/args.revision;TAU=math.tau;FPS=30;PARTS=[];M={};CTX={}
IDS=['jack-skellington','sally','zero','oogie-boogie','halloween-mayor','miguel','hector']
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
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

def humanoid(row,hip,chest,neck,head,shoulder,legx):
 defs=[('Root',(0,0,0),(0,0,.1),None),('Spine',(0,0,hip),(0,0,neck),'Root'),('Head',(0,0,neck),(0,0,head),'Spine')]
 for s,sign in [('L',1),('R',-1)]:
  elbow=(sign*(shoulder+.12),0,chest-.25);hand=(sign*(shoulder+.15),.08,chest-.49);knee=(sign*legx,.01,hip*.51)
  defs.extend([('Arm_'+s,(sign*shoulder,0,chest),elbow,'Spine'),('ForeArm_'+s,elbow,hand,'Arm_'+s),('Leg_'+s,(sign*legx,0,hip),knee,'Root'),('Shin_'+s,knee,(sign*legx,.04,.10),'Leg_'+s)])
 return rig(row,defs)

def circle(name,p,rx,rz,mat,bone='Spine',r=.007):
 return tube(name,[(p[0]+rx*math.cos(i/48*TAU),p[1],p[2]+rz*math.sin(i/48*TAU))for i in range(49)],r,mat,bone,8,1)

def stripe_material():
 m=material('jack_real_pinstripe_wool',(.025,.028,.04),.78);tex=next(n for n in m.node_tree.nodes if n.type=='TEX_IMAGE'and 'basecolor'in n.image.name);im=tex.image;arr=np.empty(len(im.pixels),np.float32);im.pixels.foreach_get(arr);arr=arr.reshape((256,256,4));arr[:,::16,:3]=(.56,.57,.59);arr[:,1::16,:3]=(.30,.32,.34);im.pixels.foreach_set(arr.ravel());im.update();im.save();reloaded=bpy.data.images.load(im.filepath_raw,check_existing=False);reloaded.pack();tex.image=reloaded;return m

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

def skull(name,p,r,white,ink,large=False):
 x,y,z=p;rx,ry,rz=r;orb(name+' sculpted skull',(x,y,z),r,white,'Head',48,30)
 for s in [-1,1]:orb(name+' deep orbital socket '+str(s),(x+s*rx*.43,y+ry*.88,z+rz*.14),(rx*.30,ry*.16,rz*.37),ink,'Head',32,20)
 for s in [-1,1]:orb(name+' small nasal aperture '+str(s),(x+s*rx*.105,y+ry*.993,z-rz*.22),(rx*.075,ry*.045,rz*.11),ink,'Head',18,12)
 points=[(x+rx*.83*t,y+ry*.72+ry*.25*(1-t*t),z-rz*.43+rz*.21*t*t)for t in[-1,-.75,-.5,-.25,0,.25,.5,.75,1]];face_line(name+' carved crescent mouth',points,ink,.008 if large else .004)
 for i in range(-5,6):t=i/6;face_line(name+' small stitched tooth '+str(i),[(x+rx*.80*t,y+ry*.92,z-rz*.42+rz*.18*t*t-.025),(x+rx*.80*t,y+ry*.94,z-rz*.42+rz*.18*t*t+.025)],ink,.0035)

def jack(row):
 humanoid(row,1.04,1.61,1.82,2.09,.21,.075);white=material('jack_ivory',(.86,.86,.76),.57);ink=material('deep_ink',(.008,.012,.019),.7);cloth=stripe_material()
 loft('extremely slim pinstripe coat',[(1.00,.095,.075,0),(1.18,.105,.082,0),(1.47,.15,.085,0),(1.64,.22,.095,0),(1.73,.14,.075,0)],cloth,sides=40)
 panel('white open shirt triangle',[(-.09,.10,1.69),(.09,.10,1.69),(0,.13,1.28)],white,thickness=.008)
 for side,s in [(1,'L'),(-1,'R')]:
  panel('long tapered coat tail '+s,[(side*.02,-.08,1.14),(side*.12,-.07,1.18),(side*.23,-.10,.67),(side*.09,-.10,.73)],cloth,thickness=.015)
  tube('long pinstripe upper leg '+s,[(side*.075,0,1.05),(side*.075,.01,.54)],[.044,.033],cloth,'Leg_'+s,18,4);tube('long pinstripe shin '+s,[(side*.075,.01,.54),(side*.075,.04,.10)],[.033,.027],cloth,'Shin_'+s,18,4);orb('tiny pointed shoe '+s,(side*.075,.10,.055),(.048,.13,.05),ink,'Shin_'+s,24,12)
  tube('long coat upper sleeve '+s,[(side*.20,0,1.62),(side*.32,0,1.36)],[.055,.035],cloth,'Arm_'+s,18,4);tube('long coat lower sleeve '+s,[(side*.32,0,1.36),(side*.35,.08,1.12)],[.035,.027],cloth,'ForeArm_'+s,18,4);bone_hand('long ivory hand '+s,(side*.35,.08,1.10),white,'ForeArm_'+s,.045)
  wing=[(side*.035,.145,1.72),(side*.17,.13,1.78),(side*.33,.12,1.85),(side*.25,.13,1.72),(side*.34,.12,1.67),(side*.18,.14,1.69),(side*.21,.13,1.61),(side*.07,.15,1.67)];panel('recognizable bat bow wing '+s,wing,ink,thickness=.014)
  face_line('fine bat wing highlight '+s,[(side*.03,.16,1.72),(side*.17,.15,1.75),(side*.30,.14,1.82)],white,.002)
 orb('bat bow head',(0,.16,1.71),(.046,.028,.040),ink,'Spine',24,14);tube('long bare neck',[(0,0,1.70),(0,0,1.92)],.036,white,'Head',24,4);skull('wide round pumpkin-king skull',(0,0,2.06),(.235,.19,.225),white,ink,True)

def sally(row):
 humanoid(row,.77,1.28,1.49,1.65,.18,.10);skin=material('sally_muted_blue_skin',(.34,.61,.61),.8);hair=material('sally_red_brown_hair',(.26,.065,.045),.82);ink=material('stitch_black',(.025,.025,.035),.9);yellow=material('sally_ochre_patch',(.58,.43,.15));pink=material('sally_dusty_rose_patch',(.48,.20,.27));green=material('sally_sage_patch',(.20,.34,.25));black=material('sally_charcoal_patch',(.055,.065,.065));ivory=material('sally_eye_ivory',(.84,.86,.75),.45)
 dress=loft('tapered patchwork dress volume',[(.43,.25,.14,0),(.55,.24,.14,0),(.85,.19,.12,0),(1.10,.19,.12,0),(1.30,.19,.10,0),(1.37,.12,.075,0)],yellow,sides=48)
 for name,points,mat in [('rose chest',[(-.19,.106,1.30),(.06,.127,1.27),(-.07,.14,1.04),(-.20,.12,1.08)],pink),('black diagonal',[(.07,.126,1.28),(.20,.105,1.29),(.20,.13,.94),(-.04,.145,1.04)],black),('green skirt',[(-.20,.13,1.06),(.20,.13,.93),(.24,.14,.63),(-.25,.14,.70)],green),('rose hem',[(-.25,.14,.69),(.23,.14,.63),(.26,.13,.44),(-.25,.13,.49)],pink)]:fitted_patch('specific fitted '+name+' cloth patch',points,mat,dress)
 bpy.context.view_layer.update();tree=BVHTree.FromObject(dress,bpy.context.evaluated_depsgraph_get())
 for i in range(9):
  z=.72+i*.025;points=[]
  for j in range(17):
   t=j/16;x=-.15+.28*t;h=z-.1*t;hit,_,_,_=tree.ray_cast(Vector((x,1,h)),Vector((0,-1,0)),3);assert hit is not None;points.append((hit.x,hit.y+.022,hit.z))
  face_line('fitted black skirt fabric stripe '+str(i),points,black,.0025,'Spine')
 for side,s in [(1,'L'),(-1,'R')]:
  tube('blue upper arm '+s,[(side*.18,0,1.28),(side*.30,0,1.03)],[.052,.040],skin,'Arm_'+s,22,4);tube('blue forearm '+s,[(side*.30,0,1.03),(side*.33,.08,.79)],[.040,.033],skin,'ForeArm_'+s,22,4);bone_hand('delicate sewn hand '+s,(side*.33,.08,.77),skin,'ForeArm_'+s,.035)
  tube('long blue leg '+s,[(side*.10,0,.78),(side*.10,.01,.40)],[.059,.045],skin,'Leg_'+s,22,4);tube('blue lower leg '+s,[(side*.10,.01,.40),(side*.10,.04,.11)],[.045,.039],skin,'Shin_'+s,22,4);orb('small black shoe '+s,(side*.10,.105,.065),(.065,.14,.065),black,'Shin_'+s,24,14)
  for j in range(4):tube('striped sock '+s+str(j),[(side*.10,.04,.12+j*.025),(side*.10,.04,.132+j*.025)],.044,black,'Shin_'+s,20,1)
  for z in[.29,.37,1.03]:face_line('sewn limb seam '+s+str(z),[(side*(.10 if z<.5 else.30)-.04,.045,z),(side*(.10 if z<.5 else.30)+.04,.045,z)],ink,.003,'Shin_'+s if z<.5 else'ForeArm_'+s)
 tube('long blue neck',[(0,0,1.34),(0,0,1.56)],.056,skin,'Head',24,4);orb('long oval blue head',(0,0,1.65),(.16,.125,.195),skin,'Head',48,28)
 for side in[-1,1]:eye('wide doll eye '+str(side),(side*.069,.114,1.695),.057,.018,ivory,ink)
 face_line('soft purple sewn smile',[(-.085,.112,1.59),(-.03,.13,1.57),(.035,.13,1.574),(.08,.112,1.596)],material('sally_plum_lips',(.30,.055,.15)),.009)
 for side in[-1,1]:
  face_line('facial stitched seam '+str(side),[(side*.055,.13,1.63),(side*.12,.10,1.60)],ink,.0035)
  for i in range(4):x=side*(.064+i*.014);face_line('small cheek stitch '+str(side)+str(i),[(x,.13-i*.006,1.63-i*.007-.01),(x,.13-i*.006,1.63-i*.007+.01)],ink,.003)
 for i in range(21):a=i/20*math.pi;x=.157*math.cos(a);n=-.045-.12*math.sin(a);tube('long individually rounded hair strand '+str(i),[(x,n,1.81),(x*1.05,n-.02,1.57),(x*1.15,n-.02,1.24),(x*1.03,n-.01,1.01)],[.026,.026,.024,.009],hair,'Head',10,4)
 loft('rounded hair crown over actual scalp',[(1.79,.148,.119,-.01),(1.83,.102,.087,-.014),(1.855,.015,.015,-.015)],hair,'Head',sides=48)
 for side in[-1,1]:
  for i in range(7):n=-.08+i*.024;tube('parted crown hair strand '+str(side)+str(i),[(0,n,1.86),(side*.095,n,1.842),(side*.157,n-.02,1.79)],[.009,.011,.007],hair,'Head',8,4)

def zero(row):
 rig(row,[('Root',(0,0,0),(0,0,.1),None),('Spine',(0,0,.3),(0,0,.55),'Root'),('Head',(0,.02,.55),(0,.20,.78),'Spine'),('Ear_L',(.12,.08,.78),(.40,-.15,.84),'Head'),('Ear_R',(-.12,.08,.78),(-.40,-.15,.84),'Head'),('Tail',(0,-.2,.33),(0,-.4,.12),'Spine')]);white=material('zero_warm_white_cloth',(.86,.89,.84),.55,.12);ink=material('zero_eye_black',(.015,.02,.022),.8);orange=material('zero_pumpkin_nose',(.95,.22,.025),.5,.75);red=material('zero_faded_red_collar',(.49,.075,.08))
 verts=[];faces=[];sides=64;rows=24
 for j in range(rows+1):
  t=j/rows;rad=.045+.31*t;z=.57-.43*t
  for i in range(sides):a=i/sides*TAU;wave=t**3*.07*math.sin(a*5);verts.append((rad*math.cos(a),rad*.85*math.sin(a)-.10*t,z+wave))
 for j in range(rows):
  for i in range(sides):a=j*sides+i;b=j*sides+(i+1)%sides;faces.append((a,b,b+sides,a+sides))
 o=mesh('flowing actual white cloth ghost body',verts,faces,white,'Spine',weight=lambda p:{'Spine':1-max(0,min(.8,(.35-p[2])/.25)),'Tail':max(0,min(.8,(.35-p[2])/.25))});solid=o.modifiers.new('Real sheet thickness','SOLIDIFY');solid.thickness=.015;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_move_up(modifier=solid.name);bpy.ops.object.modifier_apply(modifier=solid.name)
 orb('specific dog skull head',(0,.09,.72),(.13,.15,.15),white,'Head',40,24);tube('long curved dachshund muzzle',[(0,.17,.70),(0,.33,.69),(0,.44,.76)],[.09,.055,.025],white,'Head',24,5)
 for side,s in[(1,'L'),(-1,'R')]:
  orb('small dark dog eye '+s,(side*.105,.173,.77),(.030,.021,.038),ink,'Head',24,14)
  tube('long floating ear '+s,[(side*.10,.07,.79),(side*.27,-.04,.87),(side*.39,-.20,.77),(side*.54,-.29,.82)],[.047,.047,.037,.008],white,'Ear_'+s,18,5)
 tube('little red neck collar',[(0,.04,.57),(0,.04,.62)],.073,red,'Head',32,2);orb('orange glowing pumpkin nose',(0,.45,.77),(.041,.040,.042),orange,'Head',32,20)
 for x in[-1,1]:orb('pumpkin nose carved eye '+str(x),(x*.013,.486,.78),(.007,.006,.009),ink,'Head',12,8)

def oogie(row):
 humanoid(row,.52,1.26,1.64,1.94,.50,.22);burlap=material('oogie_coarse_natural_burlap',(.48,.37,.19),.94);ink=material('oogie_seam_and_shadow',(.025,.035,.022),.95)
 # Actual woven channels in the authored normal/colour texture, not a smooth
 # capsule with a name tag. Green light is a regional mood, not the skin base.
 for node in burlap.node_tree.nodes:
  if node.type!='TEX_IMAGE':continue
  im=node.image;values=np.empty(len(im.pixels),np.float32);im.pixels.foreach_get(values);values=values.reshape((256,256,4))
  if 'basecolor'in im.name:values[::5,:,:3]*=.78;values[:,::5,:3]*=.8
  elif 'normal'in im.name:values[:,:,0]=.5+.075*np.sin(np.arange(256)[None,:]*TAU/5);values[:,:,1]=.5+.075*np.cos(np.arange(256)[:,None]*TAU/5)
  im.pixels.foreach_set(values.ravel());im.update();im.save();reloaded=bpy.data.images.load(im.filepath_raw,check_existing=False);reloaded.colorspace_settings.name=im.colorspace_settings.name;reloaded.pack();node.image=reloaded
 def blend(p):w=max(0,min(1,(p[2]-1.5)/.34));return{'Spine':1-w,'Head':w}
 o=loft('broad unmistakable stitched sack silhouette',[(.16,.26,.25,0),(.35,.62,.37,0),(.75,.76,.42,0),(1.12,.75,.39,0),(1.39,.57,.31,0),(1.66,.43,.25,0),(1.88,.32,.20,0),(2.08,.20,.12,0),(2.20,.018,.02,0)],burlap,sides=64,folds=.018,weight=blend)
 for v in o.data.vertices:v.co.x+=.22*max(0,(v.co.z-1.6)/.6)**2
 for side,s in[(1,'L'),(-1,'R')]:
  tube('wide tapered sack arm '+s,[(side*.49,0,1.29),(side*.76,.01,1.21),(side*.97,.12,1.34)],[.22,.19,.025],burlap,'Arm_'+s,30,6);tube('short pointed sack foot '+s,[(side*.22,0,.36),(side*.24,.17,.12),(side*.38,.26,.035)],[.20,.15,.012],burlap,'Leg_'+s,28,5)
  face_line('curved outer sewn seam '+s,[(side*.45,.26,1.4),(side*.65,.30,1.1),(side*.70,.31,.75),(side*.56,.28,.39)],ink,.010,'Spine')
  for i in range(14):z=.42+i*.064;x=side*(.55+.12*math.sin((z-.4)*3));face_line('individual burlap cross stitch '+s+str(i),[(x-.035,.32,z-.012),(x+.035,.33,z+.012)],ink,.006,'Spine')
 bpy.context.view_layer.update();head_tree=BVHTree.FromObject(o,bpy.context.evaluated_depsgraph_get())
 for side in[-1,1]:
  hit,_,_,_=head_tree.ray_cast(Vector((side*.14,1,1.85)),Vector((0,-1,0)),3);assert hit is not None
  orb('drooping deep soft sack eye '+str(side),(hit.x,hit.y+.008,hit.z),(.067,.030,.105),ink,'Head',32,20)
 orb('deep broad sack mouth',(0,.32,1.53),(.25,.055,.12),ink,'Head',40,22)
 face_line('raised rolled mouth rim',[(-.26,.33,1.58),(-.15,.38,1.66),(.05,.38,1.65),(.24,.33,1.58)],burlap,.037,'Head')

def mayor(row):
 rig(row,[('Root',(0,0,0),(0,0,.1),None),('Spine',(0,0,.32),(0,0,.86),'Root'),('Head',(0,0,.86),(0,0,1.16),'Spine'),('Arm_L',(.25,0,.78),(.46,.10,.62),'Spine'),('Arm_R',(-.25,0,.78),(-.43,.04,.61),'Spine'),('Leg_L',(.13,0,.35),(.13,.03,.06),'Root'),('Leg_R',(-.13,0,.35),(-.13,.03,.06),'Root')]);grey=material('mayor_dark_tweed',(.095,.11,.13));skin=material('mayor_warm_face',(.70,.54,.34));black=material('mayor_black_hat',(.019,.023,.026));ivory=material('mayor_white_shirt',(.80,.78,.65));orange=material('mayor_orange_rosette',(.76,.30,.045));ink=material('mayor_face_ink',(.025,.025,.022))
 loft('wide triangular mayor suit',[(.27,.39,.24,0),(.40,.43,.25,0),(.68,.33,.20,0),(.86,.24,.14,0)],grey,sides=48)
 panel('large triangular shirt',[(-.21,.155,.84),(.21,.155,.84),(0,.28,.48)],ivory,thickness=.012)
 for side,s in[(1,'L'),(-1,'R')]:
  tube('short suit sleeve '+s,[(side*.25,0,.77),(side*.43,.04,.62)],[.11,.08],grey,'Arm_'+s,24,4);orb('small gloved hand '+s,(side*.44,.07,.61),(.07,.055,.07),ivory,'Arm_'+s,24,14);tube('short pinstripe leg '+s,[(side*.13,0,.34),(side*.13,.03,.08)],[.062,.043],grey,'Leg_'+s,20,4);orb('short dress shoe '+s,(side*.13,.10,.045),(.066,.12,.043),black,'Leg_'+s,22,12)
 loft('double faced tapered conical head',[(.87,.25,.16,0),(.94,.26,.18,0),(1.14,.15,.13,0),(1.28,.07,.07,0)],skin,'Head',sides=48)
 # Both expressions are modelled on opposite sides of the same rotating head.
 for face in[1,-1]:
  for side in[-1,1]:orb(('happy'if face==1 else'worried')+' eye '+str(side),(side*.085,face*.155,1.095),(.042,.026,.055),ink,'Head',28,16)
  points=[(-.16,face*.16,.98),(-.08,face*.19,.955 if face==1 else 1.01),(0,face*.20,.945 if face==1 else 1.025),(.10,face*.18,.965 if face==1 else 1.01),(.17,face*.15,1.0)];face_line('two sided expression '+str(face),points,ink,.007)
  panel('long pointed mayor nose '+str(face),[(0,face*.17,1.16),(-.035,face*.19,1.04),(.035,face*.19,1.04),(0,face*.25,1.07)],ink,'Head',.008)
 loft('unusually tall black stovepipe hat',[(1.25,.29,.22,0),(1.28,.29,.22,0),(1.29,.12,.105,0),(1.71,.075,.07,0),(1.75,.075,.07,0)],black,'Head',sides=48)
 for side in[-1,1]:panel('wide black suit lapel '+str(side),[(side*.05,.18,.84),(side*.26,.145,.79),(side*.20,.245,.51)],black,thickness=.012)
 orb('orange campaign rosette',(-.22,.205,.62),(.095,.028,.095),orange,'Spine',32,18)
 for side in[-1,1]:panel('campaign ribbon tail '+str(side),[(-.22+side*.045,.215,.59),(-.22+side*.065,.215,.45),(-.22+side*.015,.215,.47)],orange,thickness=.009)
 for side in[-1,1]:face_line('spider tie leg '+str(side),[(0,.207,.79),(side*.05,.22,.74),(side*.075,.23,.69)],black,.009,'Spine')
 orb('spider tie body',(0,.21,.78),(.026,.015,.045),black,'Spine',20,14)
 # Hollow megaphone flare in the hand, no fake menu billboard.
 verts=[];faces=[];profile=[(.12,.035),(.22,.06),(.40,.13),(.40,.115),(.22,.045),(.12,.022)];sides=40
 for n,r in profile:
  for i in range(sides):a=i/sides*TAU;verts.append((.45+r*math.cos(a),n,.65+r*math.sin(a)))
 for j in range(len(profile)):
  for i in range(sides):a=j*sides+i;b=j*sides+(i+1)%sides;c=((j+1)%len(profile))*sides+(i+1)%sides;d=((j+1)%len(profile))*sides+i;faces.append((a,b,c,d))
 mesh('actual hollow cream megaphone flare',verts,faces,ivory,'Arm_L')

def guitar_rig(row,hip,chest,neck,head,shoulder,legx):
 defs=[('Root',(0,0,0),(0,0,.1),None),('Spine',(0,0,hip),(0,0,neck),'Root'),('Head',(0,0,neck),(0,0,head),'Spine')]
 for s,sign in[('L',1),('R',-1)]:
  elbow=(sign*(shoulder+.07),.10,chest-.15);hand=(.16 if sign==1 else-.05,.30,chest+.04 if sign==1 else chest-.18);knee=(sign*legx,.01,hip*.51)
  defs.extend([('Arm_'+s,(sign*shoulder,0,chest),elbow,'Spine'),('ForeArm_'+s,elbow,hand,'Arm_'+s),('Leg_'+s,(sign*legx,0,hip),knee,'Root'),('Shin_'+s,knee,(sign*legx,.04,.09),'Leg_'+s)])
 return rig(row,defs)

def guitar(name,center,scale,bodymat,trim,bone='Spine'):
 x,y,z=center;ink=material('guitar_hole_and_strings',(.025,.023,.021));outline=[(0,-.20),(.12,-.18),(.16,-.10),(.14,-.02),(.085,.045),(.12,.10),(.10,.18),(.035,.21),(-.035,.21),(-.10,.18),(-.12,.10),(-.085,.045),(-.14,-.02),(-.16,-.10),(-.12,-.18)]
 panel(name+' sculpted double bout body',[(x+a*scale,y,z+b*scale)for a,b in outline],bodymat,bone,.07*scale);circle(name+' gold rosette',(x,y+.041*scale,z+.06*scale),.058*scale,.058*scale,trim,bone,.008*scale);orb(name+' inset dark sound hole',(x,y+.045*scale,z+.06*scale),(.048*scale,.008*scale,.048*scale),ink,bone,32,18)
 tube(name+' long neck',[(x+.035*scale,y,z+.18*scale),(x+.31*scale,y,z+.47*scale)],[.028*scale,.025*scale],trim,bone,12,4);orb(name+' decorated headstock',(x+.35*scale,y,z+.51*scale),(.052*scale,.026*scale,.075*scale),bodymat,bone,24,14)
 for i in range(6):offset=(i-2.5)*.007*scale;face_line(name+' true individual string '+str(i),[(x+offset,y+.05*scale,z-.1*scale),(x+.035*scale+offset,y+.035*scale,z+.18*scale),(x+.35*scale+offset,y+.03*scale,z+.54*scale)],ink,.0018*scale,bone)
 for side in[-1,1]:
  for i in range(3):orb(name+' tuning peg '+str(side)+str(i),(x+.35*scale+side*.055*scale,y,z+(.46+i*.04)*scale),(.016*scale,.018*scale,.012*scale),trim,bone,12,8)

def miguel(row):
 guitar_rig(row,.57,.96,1.14,1.28,.17,.085);skin=material('miguel_warm_skin',(.56,.28,.13),.7);red=material('miguel_red_cotton_hoodie',(.57,.045,.028),.84);blue=material('miguel_worn_blue_denim',(.07,.19,.29),.93);hair=material('miguel_near_black_hair',(.025,.018,.013));white=material('miguel_zip_and_sneakers',(.84,.83,.72));ink=material('miguel_dark_sole',(.025,.03,.035));gold=material('miguel_guitar_gold',(.56,.35,.085),.55)
 loft('child sized red zip hoodie torso',[(.55,.15,.105,0),(.67,.17,.11,0),(.89,.18,.12,0),(1.02,.16,.10,0),(1.08,.105,.075,0)],red,sides=48)
 tube('visible full white zip seam',[(0,.118,.57),(0,.131,.86),(0,.10,1.06)],.007,white,'Spine',8,4)
 tube('folded back red hood rim',[(-.10,-.065,1.02),(-.14,-.11,1.11),(0,-.16,1.15),(.14,-.11,1.11),(.10,-.065,1.02)],.045,red,'Spine',20,4)
 for s,sign in[('L',1),('R',-1)]:
  for prefix,matradii in [('Arm',(.075,.064)),('ForeArm',(.064,.047))]:
   d=next(d for d in CTX['defs']if d[0]==prefix+'_'+s);tube('relaxed bent hoodie '+prefix+s,[d[1],d[2]],matradii,red,prefix+'_'+s,24,5)
  d=next(d for d in CTX['defs']if d[0]=='ForeArm_'+s);orb('guitar holding child hand '+s,d[2],(.050,.04,.05),skin,'ForeArm_'+s,24,14)
  tube('denim upper leg '+s,[(sign*.085,0,.59),(sign*.085,.01,.30)],[.080,.064],blue,'Leg_'+s,24,4);tube('denim lower leg '+s,[(sign*.085,.01,.30),(sign*.085,.04,.08)],[.064,.058],blue,'Shin_'+s,24,4);orb('white sneaker '+s,(sign*.085,.11,.057),(.072,.15,.057),white,'Shin_'+s,28,16);tube('dark sneaker sole '+s,[(sign*.085,.08,.024),(sign*.085,.15,.024)],.064,ink,'Shin_'+s,20,2)
 tube('child neck',[(0,0,1.06),(0,0,1.19)],.066,skin,'Head',24,4);orb('specific warm rounded boy face',(0,.015,1.265),(.155,.135,.18),skin,'Head',48,28)
 for sign in[-1,1]:orb('rounded child ear '+str(sign),(sign*.15,.012,1.27),(.034,.028,.054),skin,'Head',24,16);eye('large bright child eye '+str(sign),(sign*.062,.135,1.30),.042,.023,white,ink)
 orb('small rounded nose',(0,.158,1.26),(.032,.035,.025),skin,'Head',24,16);face_line('gentle boy smile',[(-.065,.13,1.21),(0,.15,1.19),(.065,.13,1.21)],ink,.005)
 for i in range(13):a=i/12*math.pi;tube('swept dark hair lock '+str(i),[(.14*math.cos(a),-.03+.10*math.sin(a),1.38),(.10*math.cos(a)-.03,.07+.06*math.sin(a),1.43),(.13*math.cos(a)-.04,.13,1.34+.03*math.cos(a))],[.030,.035,.008],hair,'Head',12,4)
 guitar('white skull guitar',(-.045,.30,.77),.86,white,gold)

def hector(row):
 guitar_rig(row,.91,1.32,1.53,1.69,.18,.075);bone=material('hector_warm_bone',(.70,.61,.42),.72);ink=material('hector_hollows',(.04,.025,.019));purple=material('hector_faded_purple_vest',(.27,.11,.23));trouser=material('hector_ragged_brown_trousers',(.30,.17,.08));straw=material('hector_worn_straw_hat',(.42,.29,.12),.95);wood=material('hector_worn_guitar',(.39,.18,.055));hair=material('hector_wispy_hair',(.075,.040,.020))
 tube('exposed narrow spine',[(0,0,.90),(0,0,1.47)],.027,bone,'Spine',20,7)
 for i in range(7):z=1.02+i*.052;width=.16-.035*abs(i-3)/3;face_line('actual curved rib '+str(i),[(-width,0,z+.022),(-width*.75,.09,z),(0,.12,z-.012),(width*.75,.09,z),(width,0,z+.022)],bone,.012,'Spine')
 for sign,s in[(1,'L'),(-1,'R')]:
  panel('ragged open waistcoat panel '+s,[(sign*.03,.11,1.44),(sign*.18,.06,1.34),(sign*.15,.12,.98),(sign*.08,.13,.94),(sign*.045,.13,1.01)],purple,thickness=.018)
  for part in['Arm','ForeArm']:
   d=next(d for d in CTX['defs']if d[0]==part+'_'+s);tube('long bare bony '+part+s,[d[1],d[2]],[.023,.018],bone,part+'_'+s,18,5)
  d=next(d for d in CTX['defs']if d[0]=='ForeArm_'+s);bone_hand('long musician fingers '+s,d[2],bone,'ForeArm_'+s,.035)
  tube('worn loose trouser leg '+s,[(sign*.075,0,.94),(sign*.075,.01,.47)],[.082,.056],trouser,'Leg_'+s,24,5);tube('exposed shin bone '+s,[(sign*.075,.01,.47),(sign*.075,.04,.09)],[.023,.018],bone,'Shin_'+s,18,5);orb('worn small sandal '+s,(sign*.075,.11,.047),(.055,.14,.043),trouser,'Shin_'+s,24,14)
 tube('long thin exposed neck',[(0,0,1.40),(0,0,1.59)],.027,bone,'Head',20,4);skull('long Mexican musician skull',(0,0,1.68),(.15,.12,.19),bone,ink)
 for sign in[-1,1]:
  orb('expressive amber iris '+str(sign),(sign*.061,.12,1.71),(.032,.015,.041),material('hector_amber_iris',(.50,.27,.055)),'Head',24,14);orb('dark eye pupil '+str(sign),(sign*.061,.134,1.71),(.017,.009,.025),ink,'Head',20,12)
  face_line('thin curved moustache '+str(sign),[(sign*.01,.125,1.60),(sign*.055,.127,1.61),(sign*.085,.11,1.59)],hair,.006)
 loft('crushed low straw hat crown',[(1.83,.13,.11,0),(1.87,.17,.13,0),(1.98,.11,.09,-.015)],straw,'Head',sides=40)
 for ring in range(4):tube('ragged straw brim weave '+str(ring),[((.27+ring*.012)*math.cos(i/48*TAU),(.18+ring*.008)*math.sin(i/48*TAU),1.85+.01*math.sin(i/48*TAU*5))for i in range(49)],.006,straw,'Head',8,1)
 # Broad real brim surface, deliberately ragged instead of a floating torus.
 verts=[(0,0,1.85)]+[(.31*math.cos(i/64*TAU),.22*math.sin(i/64*TAU),1.85+.018*math.sin(i/64*TAU*5))for i in range(64)];mesh('ragged broad straw brim',verts,[(0,1+i,1+(i+1)%64)for i in range(64)],straw,'Head')
 for i in range(9):x=-.1+i*.025;tube('wispy hair below straw hat '+str(i),[(x,-.08,1.87),(x*1.2,-.11,1.70),(x*1.1,-.10,1.58)],[.009,.007,.003],hair,'Head',8,4)
 guitar('worn brown guitar',(-.045,.30,1.12),1.0,wood,straw)

RECIPES={'jack-skellington':jack,'sally':sally,'zero':zero,'oogie-boogie':oogie,'halloween-mayor':mayor,'miguel':miguel,'hector':hector}
SOCKETS={'jack-skellington':((0,0,2.06),(0,.19,1.97)),'sally':((0,0,1.65),(0,.13,1.58)),'zero':((0,.09,.72),(0,.34,.70)),'oogie-boogie':((0,0,1.92),(0,.37,1.53)),'halloween-mayor':((0,0,1.10),(0,.20,.98)),'miguel':((0,0,1.265),(0,.15,1.20)),'hector':((0,0,1.68),(0,.13,1.60))}

def clips(row):
 r=CTX['rig'];prefix=CTX['prefix'];names={d[0]for d in CTX['defs']};id=row['id'];musician=id in['miguel','hector']
 for label,duration in[('idle',4),('walk',1.2),('greet',2.4),('parade',2.4)]:
  action=bpy.data.actions.new(id+'__'+label);r.animation_data_create();r.animation_data.action=action
  for f in range(0,round(duration*FPS)+1,3):
   t=f/FPS;u=t/duration;wave=math.sin(u*TAU);env=math.sin(u*math.pi)**2
   for b in r.pose.bones:b.rotation_euler=(0,0,0);b.location=(0,0,0);b.scale=(1,1,1)
   def pose(name,rot=None,loc=None):
    if name not in names:return
    b=r.pose.bones[prefix+name]
    if rot is not None:b.rotation_euler=rot
    if loc is not None:b.location=loc
   pose('Spine',loc=(0,0,.006*wave));pose('Head',rot=(.015*wave,0,.025*wave))
   if label in['walk','parade']:
    for s,sign in[('L',1),('R',-1)]:pose('Leg_'+s,rot=(.32*wave*sign,0,0));pose('Shin_'+s,rot=(max(0,-wave*sign)*.28,0,0))
    if not musician:
     for s,sign in[('L',1),('R',-1)]:pose('Arm_'+s,rot=(-.16*wave*sign,0,.035*sign));pose('ForeArm_'+s,rot=(.05,0,0))
    pose('Spine',loc=(0,0,.012*math.sin(u*TAU*2)**2))
   if label=='greet':
    pose('Head',rot=(.08*env,0,.08*wave*env));pose('ForeArm_L',rot=(.28*env,.12*env,.12*wave*env));pose('Arm_L',rot=(.12*env,0,.25*env))
   if musician:
    pose('Arm_L',rot=(.01*wave,0,.01*wave));pose('Arm_R',rot=(.01*wave,0,0));pose('ForeArm_L',rot=(0,0,.025*wave));pose('ForeArm_R',rot=(.07*math.sin(u*TAU*(4 if label in['greet','parade']else 1)),0,.018*wave))
   if id=='jack-skellington'and label in['greet','parade']:
    pose('Spine',rot=(.16*env if label=='greet'else.03*wave,0,.03*wave));pose('Arm_L',rot=(.12*env,0,.45*env));pose('Arm_R',rot=(-.10*env,0,-.35*env))
   if id=='sally':pose('Head',rot=(.025*wave,0,.07*wave));pose('ForeArm_L',rot=(.20*env if label=='greet'else.04,0,.1*wave*env if label=='greet'else 0))
   if id=='zero':
    pose('Root',loc=(0,0,.045*wave));pose('Spine',rot=(.04*wave,0,.05*wave));pose('Ear_L',rot=(.12*wave,0,.13*wave));pose('Ear_R',rot=(-.12*wave,0,-.13*wave));pose('Tail',rot=(.12*wave,.10*wave,.14*wave))
   if id=='oogie-boogie':pose('Spine',rot=(0,.05*wave,.07*wave),loc=(0,0,.018*math.sin(u*TAU*2)**2));pose('Arm_L',rot=(.10*wave,0,.15*env));pose('Arm_R',rot=(-.10*wave,0,-.15*env))
   # Blender bone-local Y follows the vertical head bone. Local Z would flip
   # the cone downward through the coat instead of showing the second face.
   if id=='halloween-mayor'and label=='greet':pose('Head',rot=(0,math.pi*env,0));pose('Arm_L',rot=(.08*env,0,.05*env))
   for b in r.pose.bones:
    b.keyframe_insert(data_path='rotation_euler',frame=f);b.keyframe_insert(data_path='location',frame=f);b.keyframe_insert(data_path='scale',frame=f)
  track=r.animation_data.nla_tracks.new();track.name=action.name;track.strips.new(action.name,0,action)
 r.animation_data.action=None

def build():
 TARGET.mkdir(exist_ok=True,parents=True);(TARGET/'textures').mkdir(exist_ok=True);source=TARGET/'editable.blend'
 if source.exists():raise RuntimeError('Editable source exists; preserve it and use a new --revision')
 roster=json.loads((ROOT/'assets/production/world-v1/parade-cast-f/roster.json').read_text(encoding='utf8'));references=json.loads((OUT/'references/reviewed.json').read_text(encoding='utf8'));rows=[r for id in IDS for r in roster['characters']if r['id']==id];bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0;roots=[];metadata=[]
 for row in rows:
  assert references[row['id']]['reviewed'],'No unreviewed reference fallback';RECIPES[row['id']](row);clips(row);root=CTX['root'];roots.append(root);root['name']=row['name'];root['source']=row['source'];root['matchingFeatures']='; '.join(row['matchingFeatures'])
  for kind,p in zip(['HEAD','MOUTH'],SOCKETS[row['id']]):
   ob=empty(root.name+'_'+kind+'_SOCKET');ob.parent=CTX['rig'];ob.parent_type='BONE';ob.parent_bone=CTX['prefix']+'Head';bpy.context.view_layer.update();ob.matrix_world=Matrix.Translation(p)
  points=[o.matrix_world@v.co for o in PARTS if o.parent==root for v in o.data.vertices];lo=[min(p[i]for p in points)for i in range(3)];hi=[max(p[i]for p in points)for i in range(3)]
  metadata.append({**{k:row[k]for k in['id','name','source','region','locomotion','matchingFeatures','characterRoot','rig','clips']},'referenceImages':references[row['id']]['images'],'referenceReview':references[row['id']]['notes'],'height':hi[2]-lo[2],'radius':max(abs(lo[0]),abs(hi[0])),'headSocket':root.name+'_HEAD_SOCKET','mouthSocket':root.name+'_MOUTH_SOCKET','forwardAxis':'-Z','upAxis':'Y','boundsNative':{'min':lo,'max':hi},'actualSourceModeled':True,'visualReviewed':False})
  print('CAST_SECOND_MODELED',row['id'],flush=True)
 bpy.context.scene.frame_set(0);bpy.context.scene.render.fps=FPS;bpy.ops.wm.save_as_mainfile(filepath=str(source));merge_runtime(roots);stage=TARGET/'staging';stage.mkdir(exist_ok=True);glb=stage/'characters.glb';bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_cameras=False,export_lights=False)
 raw=glb.read_bytes();import struct;length=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+length]);triangles=sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes']for p in m['primitives']);layout={'schemaVersion':1,'id':'parade-cast-'+args.revision,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':sha(source),'runtime':glb.relative_to(ROOT).as_posix(),'runtimeSha256':sha(glb),'forwardAxis':'-Z','upAxis':'Y','characters':metadata,'triangles':triangles,'runtimeIntegrated':False,'userApproved':False,'reviewStatus':'Seven individually referenced Blender fan models; actual source render review pending','sourceCredits':['Original fan rendition geometry, native rig and performances; primitive authoring helpers reused from first-cast tool.','Official Disney and Pixar imagery viewed only as modelling reference; no image projection, downloaded character model or movie footage in runtime.']};write(TARGET/'layout.json',layout);write(stage/'layout.json',layout);print('CAST_SECOND_EXPORTED',json.dumps({'bytes':len(raw),'characters':len(metadata),'triangles':triangles,'animations':len(g.get('animations',[]))}),flush=True)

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
  h=row['height'];target=Vector((0,0,h*.5));cd.ortho_scale=max(h*1.20,row['radius']*2.65);lamp.location=(h,h*1.8,h*2);lamp.rotation_euler=(target-lamp.location).to_track_quat('-Z','Y').to_euler()
  views=[('greet',(h*.8,h*2.8,h*.9))]if args.pose_only else[('front',(h*.8,h*2.8,h*.9)),('back',(-h*.8,-h*2.8,h*.9))]
  for view,location in views:
   cam.location=location;cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();path=TARGET/(row['id']+'-'+view+'.png');scene.render.filepath=str(path);bpy.ops.render.render(write_still=True);records.append({'id':row['id'],'view':view,'path':path.relative_to(ROOT).as_posix(),'sha256':sha(path),'sourceSha256':layout['sourceSha256'],'actualBlenderRender':True})
  for o in objects:o.hide_render=True
 write(TARGET/('pose-index.json'if args.pose_only else'render-index.json'),{'scope':'Actual native greet pose'if args.pose_only else'Actual source front/back renders, not integrated gameplay or user approval','records':records})

if args.render_only or args.pose_only:render()
else:build()
