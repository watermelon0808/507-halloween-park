"""Four individually referenced nonhuman JJK fan characters, Blender source first."""
from pathlib import Path
import argparse,bpy,bmesh,hashlib,json,math,sys
import numpy as np
from mathutils import Vector,Matrix
from mathutils.bvhtree import BVHTree
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/cast-fourth-f'
P=argparse.ArgumentParser();P.add_argument('--revision',default='fourth-01');P.add_argument('--render-only',action='store_true');P.add_argument('--pose-only',action='store_true');P.add_argument('--gpu',action='store_true');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
TARGET=OUT/args.revision;TAU=math.tau;FPS=30;PARTS=[];M={};CTX={};IDS=['jogo','hanami','dagon','rika']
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



# CHARACTER_RECIPES
def spotted(mat,light,dark,count,seed,vertical=1):
 rng=np.random.default_rng(seed);u,v=np.meshgrid(np.arange(256)/256,np.arange(256)/256);mask=np.zeros((256,256),bool)
 for _ in range(count):
  x,y=rng.random(2);rx=rng.uniform(.012,.036);ry=rx*rng.uniform(.8,1.8)*vertical;dx=np.minimum(abs(u-x),1-abs(u-x));dy=np.minimum(abs(v-y),1-abs(v-y));angle=np.arctan2(dy,dx);mask|=(dx/rx)**2+(dy/ry)**2<1+.15*np.sin(angle*5+seed)
 for n in mat.node_tree.nodes:
  if n.type=='TEX_IMAGE'and'basecolor'in n.image.name:
   a=np.ones((256,256,4),np.float32);grain=.98+.012*np.sin(u*TAU*43)*np.cos(v*TAU*39)
   for i in range(3):a[:,:,i]=np.where(mask,dark[i],light[i])*grain
   n.image.pixels.foreach_set(a.ravel());repack(n)

def hand(name,p,skin,bone,scale=.05,tip=None):
 orb(name+' true palm',p,(scale,scale*.60,scale*1.2),skin,bone,28,16)
 for i in range(4):
  x=p[0]+(i-1.5)*scale*.47;end=(x+(i-1.5)*scale*.2,p[1]+scale*.65,p[2]-scale*(2.0+.25*math.sin(i)))
  tube(name+' separate curved finger '+str(i),[(x,p[1],p[2]),(x,p[1]+scale*.3,p[2]-scale*1.2),end],[scale*.18,scale*.15,scale*.055],skin,bone,12,5)
  if tip:orb(name+' rounded dark fingertip '+str(i),end,(scale*.11,scale*.13,scale*.23),tip,bone,18,12)

def jogo(row):
 defs=[('Root',(0,0,0),(0,0,.1),None),('Spine',(0,0,.58),(0,0,1.12),'Root'),('Head',(0,0,1.12),(0,0,1.33),'Spine')]
 for side,s in[(1,'L'),(-1,'R')]:defs.extend([('Arm_'+s,(side*.24,0,1.02),(side*.36,0,.82),'Spine'),('ForeArm_'+s,(side*.36,0,.82),(side*.42,.06,.65),'Arm_'+s),('Leg_'+s,(side*.15,0,.59),(side*.20,.01,.34),'Root'),('Shin_'+s,(side*.20,.01,.34),(side*.20,.06,.09),'Leg_'+s)])
 rig(row,defs);gray=material('jogo_observed_cool_gray_skin',(.47,.53,.54));brown=material('jogo_brown_volcano_and_boots',(.22,.115,.052));dark=material('jogo_eye_mouth_and_cape_spots',(.025,.027,.027));ivory=material('jogo_pale_eye_fur',(.80,.78,.62));yellow=material('jogo_yellow_irregular_spot_cape',(.56,.58,.13));pants=material('jogo_charcoal_harem_trousers',(.075,.087,.11));red=material('jogo_muted_red_boot_soles',(.25,.055,.035));spotted(yellow,(.56,.58,.13),(.025,.027,.027),32,18,3.0)
 loft('low hunched clothed torso',[(.55,.25,.17,0),(.78,.29,.18,-.015),(1.05,.27,.17,-.025),(1.14,.11,.09,0)],pants,sides=48)
 for side,s in[(1,'L'),(-1,'R')]:
  a=next(x for x in defs if x[0]=='Arm_'+s);f=next(x for x in defs if x[0]=='ForeArm_'+s)
  def w(p,s=s):t=max(0,min(1,(.86-p[2])/.12));return{'Arm_'+s:1-t,'ForeArm_'+s:t}
  tube('short gray actual arm '+s,[a[1],a[2],f[2]],[.06,.052,.036],gray,sides=26,steps=6,weight=w);hand('jogo thin gray hand '+s,f[2],gray,'ForeArm_'+s,.033)
  def lw(p,s=s):t=max(0,min(1,(.40-p[2])/.16));return{'Leg_'+s:1-t,'Shin_'+s:t}
  tube('distinct wide short trouser leg '+s,[(side*.15,0,.61),(side*.20,.01,.42),(side*.20,.02,.32)],[.17,.15,.11],pants,sides=32,steps=6,weight=lw);tube('brown boot actual high shaft '+s,[(side*.20,.02,.31),(side*.20,.06,.10)],[.078,.057],brown,'Shin_'+s,28,5);orb('brown pointed boot toe '+s,(side*.20,.13,.065),(.07,.145,.055),brown,'Shin_'+s,28,16);box('muted red real boot sole '+s,(side*.20,.13,.027),(.14,.26,.025),red,'Shin_'+s,.012)
 # Open-front cape has two real edges, rather than a painted split.
 verts=[];faces=[];cols=64;profiles=[(.69,.41,.25),(.80,.42,.26),(1.03,.34,.23),(1.16,.22,.15)]
 for z,rx,rn in profiles:
  for j in range(cols+1):a=math.pi*.5+.035+(TAU-.07)*j/cols;fold=1+.025*math.sin(a*9);verts.append((rx*math.cos(a)*fold,rn*math.sin(a)*fold,z))
 for k in range(len(profiles)-1):
  for j in range(cols):a=k*(cols+1)+j;faces.append((a,a+1,a+cols+2,a+cols+1))
 uv=[(j/cols,k/3)for k in range(4)for j in range(cols+1)];o=mesh('actual open spotted poncho',verts,faces,yellow,uv=uv);m=o.modifiers.new('Cape real woven thickness','SOLIDIFY');m.thickness=.014;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_move_up(modifier=m.name);bpy.ops.object.modifier_apply(modifier=m.name)
 points=[(.24*math.cos(i/64*TAU),.17*math.sin(i/64*TAU),1.125+.025*math.sin(i/64*TAU))for i in range(65)];tube('thick ivory fur roll collar',points,[.060+.006*math.sin(i*1.8)for i in range(65)],ivory,'Spine',20,2)
 for z in[1.10,1.125,1.15]:tube('actual stacked dark throat fold '+str(z),[(.065*math.cos(i/40*TAU),.07*math.sin(i/40*TAU),z)for i in range(41)],.012,dark,'Head',10,1)
 loft('angular pale gray single eyed head',[(1.12,.055,.065,.015),(1.17,.095,.085,.015),(1.29,.145,.10,0),(1.40,.15,.105,-.005),(1.45,.11,.085,-.005)],gray,'Head',sides=56)
 orb('one actual horizontal white eye',(0,.106,1.315),(.078,.013,.025),ivory,'Head',36,20);orb('single dark eye pupil',(0,.120,1.315),(.016,.005,.018),dark,'Head',24,14)
 for dz,rad in[(.030,.006),(-.030,.004),(-.047,.003)]:face_line('single eye anatomical lid '+str(dz),[(-.08,.103,1.315+dz),(0,.118,1.315+dz*.6),(.08,.103,1.315+dz)],gray,rad)
 orb('small dark calm mouth opening',(0,.104,1.218),(.058,.011,.023),dark,'Head',32,18)
 for i in range(7):box('small blunt visible tooth '+str(i),(-.045+i*.015,.115,1.219),(.010,.006,.020),gray,'Head',.003)
 for side in[-1,1]:tube('round brown ear plug '+str(side),[(side*.135,0,1.345),(side*.195,0,1.345)],[.047,.045],brown,'Head',28,3)
 lathe('true hollow volcano crown',(0,-.005,1.395),[(.15,0),(.13,.09),(.105,.17),(.097,.19),(.081,.19),(.072,.14),(.073,.11)],brown,'Head',64)
 mesh('deep dark crater floor',[(0,-.005,1.505)]+[(.073*math.cos(i/48*TAU),-.005+.073*math.sin(i/48*TAU),1.505)for i in range(48)],[(0,i+1,(i+1)%48+1)for i in range(48)],dark,'Head')
 for i in range(7):a=i/7*TAU;tube('brown dry magma ridge '+str(i),[(.107*math.cos(a),-.005+.107*math.sin(a),1.57),(.14*math.cos(a),-.005+.14*math.sin(a),1.49),(.16*math.cos(a),-.005+.16*math.sin(a),1.405)],[.014,.017,.004],brown,'Head',12,4)

def hanami(row):
 defs=[('Root',(0,0,0),(0,0,.12),None),('Spine',(0,0,.99),(0,0,1.92),'Root'),('Head',(0,0,1.92),(0,0,2.16),'Spine'),('Arm_L',(.41,0,1.80),(.58,0,1.65),'Spine'),('ForeArm_L',(.58,0,1.65),(.31,.18,1.45),'Arm_L'),('Arm_R',(-.41,0,1.80),(-.59,0,1.34),'Spine'),('ForeArm_R',(-.59,0,1.34),(-.64,.09,.86),'Arm_R')]
 for side,s in[(1,'L'),(-1,'R')]:defs.extend([('Leg_'+s,(side*.18,0,1.00),(side*.23,.01,.51),'Root'),('Shin_'+s,(side*.23,.01,.51),(side*.25,.08,.10),'Leg_'+s)])
 rig(row,defs);wood=material('hanami_observed_pale_wood_skin',(.65,.61,.49));grain=material('hanami_dark_wood_growth_marks',(.13,.12,.09));twig=material('hanami_real_brown_eye_branches',(.27,.22,.13));white=material('hanami_observed_white_shoulder_binding',(.75,.76,.70));gray=material('hanami_cloth_fold_shade',(.47,.49,.45));pants=material('hanami_observed_dark_wide_trouser',(.055,.073,.085));claw=material('hanami_dark_blunt_digits',(.055,.046,.046));ink=material('hanami_small_dark_grin',(.030,.027,.025));ivory=material('hanami_blunt_teeth',(.77,.72,.56))
 trunk=loft('continuous massive wooden trunk anatomy',[(.96,.20,.12,0),(1.16,.25,.145,0),(1.43,.32,.17,0),(1.71,.41,.19,0),(1.83,.35,.17,0),(1.94,.105,.085,0)],wood,sides=64)
 bpy.context.view_layer.update();tree=BVHTree.FromObject(trunk,bpy.context.evaluated_depsgraph_get())
 for i in range(7):
  pts=[]
  for j in range(9):
   z=1.06+j*.086;x=(i-3)*.045+.012*math.sin(j*.7+i);hit,_,_,_=tree.ray_cast(Vector((x,-1,z)),Vector((0,1,0)),2)
   if hit:pts.append((hit.x,hit.y-.004,hit.z))
  tube('physically fitted long back wood grain '+str(i),pts,.0045,grain,'Spine',8,3)
 for side in[-1,1]:
  orb('raised woody pectoral '+str(side),(side*.17,.102,1.67),(.202,.135,.165),wood,'Spine',36,24)
  for j,z in enumerate([1.15,1.29,1.42]):orb('true shallow woody abdominal pad '+str(side)+str(j),(side*.076,.143,z),(.078,.045,.067),wood,'Spine',28,18)
  for j in range(3):face_line('irregular chest bark growth seam '+str(side)+str(j),[(side*.035,.232,1.56+j*.07),(side*.16,.239,1.55+j*.07),(side*.28,.189,1.59+j*.06)],grain,.007)
 for s in['L','R']:
  a=next(x for x in defs if x[0]=='Arm_'+s);b=next(x for x in defs if x[0]=='ForeArm_'+s)
  def w(p,s=s,a=a):f=max(0,min(1,(a[2][2]+.09-p[2])/.18));return{'Arm_'+s:1-f,'ForeArm_'+s:f}
  tube('continuous muscular wooden arm '+s,[a[1],Vector(a[1]).lerp(Vector(a[2]),.45),a[2],Vector(a[2]).lerp(Vector(b[2]),.45),b[2]],[.14,.15,.105,.115,.065],wood,sides=32,steps=6,weight=w)
  if s=='R':orb('continuous exposed wooden deltoid',a[1],(.16,.16,.17),wood,'Arm_R',36,24);hand('hanami exposed dark wood hand',b[2],claw,'ForeArm_R',.068,claw);tube('long exposed arm grain',[(-.45,.105,1.76),(-.52,.136,1.54),(-.56,.105,1.30),(-.62,.115,1.03)],.009,grain,sides=8,steps=4,weight=w)
 # Observed asymmetry: the other shoulder and folded arm are covered.
 orb('large white wrapped asymmetrical shoulder',(.40,-.005,1.77),(.295,.235,.265),white,'Arm_L',48,30)
 tube('actual broad diagonal shoulder wrapping',[(-.25,.18,1.46),(0,.245,1.52),(.32,.23,1.67),(.54,.15,1.84)],[.082,.095,.14,.15],white,'Spine',32,6)
 for i in range(4):face_line('white textile winding fold '+str(i),[(.18,.20,1.54+i*.07),(.40,.23,1.65+i*.07),(.62,.08,1.76+i*.045)],gray,.008,'Arm_L')
 for side,s in[(1,'L'),(-1,'R')]:
  def w(p,s=s):f=max(0,min(1,(.59-p[2])/.16));return{'Leg_'+s:1-f,'Shin_'+s:f}
  tube('dark voluminous tied trouser '+s,[(side*.18,0,.99),(side*.24,.01,.68),(side*.25,.04,.29)],[.20,.22,.10],pants,sides=40,steps=7,weight=w);tube('pale bare ankle '+s,[(side*.25,.04,.29),(side*.25,.08,.10)],[.073,.060],wood,'Shin_'+s,26,4);orb('broad bare wooden foot '+s,(side*.25,.14,.07),(.087,.16,.060),wood,'Shin_'+s,30,18)
  for j in range(3):orb('three dark rounded foot digits '+s+str(j),(side*.25+(j-1)*.052,.26,.055),(.027,.063,.028),claw,'Shin_'+s,22,14)
 loft('observed broad white tied waist sash',[(.94,.235,.153,0),(1.06,.235,.153,0)],white,sides=56)
 for side in[-1,1]:panel('real hanging white waist tie '+str(side),[(side*.012,.175,1.05),(side*.055,.177,1.02),(side*.10,.185,.78),(side*.018,.19,.74)],white,'Spine',.018)
 loft('long nonhuman white wooden face',[(1.91,.07,.08,.025),(1.98,.12,.105,.02),(2.09,.14,.115,.012),(2.25,.12,.10,0),(2.33,.065,.07,0)],wood,'Head',sides=56)
 orb('small open nonbloody grin',(0,.125,2.02),(.075,.012,.038),ink,'Head',36,20)
 for i in range(9):box('individual blunt grin tooth '+str(i),(-.062+i*.0155,.140,2.028),(.011,.009,.035),ivory,'Head',.004)
 for side in[-1,1]:
  face_line('wood eye socket marking '+str(side),[(side*.035,.115,2.19),(side*.09,.13,2.18),(side*.125,.10,2.14)],grain,.015)
  tube('actual tall eye tree branch '+str(side),[(side*.082,.12,2.18),(side*.10,.15,2.31),(side*.13,.12,2.45),(side*.15,.12,2.58)],[.029,.025,.014,.0015],twig,'Head',16,6)
  for i in range(2):tube('forked eye branch '+str(side)+str(i),[(side*(.105+i*.018),.14,2.32+i*.10),(side*(.18+i*.012),.12,2.37+i*.11),(side*(.19+i*.025),.11,2.45+i*.12)],[.015,.010,.0015],twig,'Head',12,4)
 face_line('long dark wooden forehead seam',[(0,.10,2.31),(.02,.118,2.23),(-.015,.122,2.17),(0,.13,2.12)],grain,.007)

def dagon(row):
 defs=[('Root',(0,0,0),(0,0,.12),None),('Spine',(0,0,.40),(0,0,.90),'Root'),('Head',(0,0,.90),(0,0,1.17),'Spine')]
 for side,s in[(1,'L'),(-1,'R')]:defs.extend([('Arm_'+s,(side*.30,.04,1.03),(side*.43,.10,.84),'Spine'),('ForeArm_'+s,(side*.43,.10,.84),(side*.32,.25,.74),'Arm_'+s)])
 for i in range(6):x=(i-2.5)*.078;defs.extend([('Feel'+str(i),(x,.23,1.20),(x,.39,.88),'Head'),('FeelTip'+str(i),(x,.39,.88),(x,.42,.53),'Feel'+str(i))])
 rig(row,defs);red=material('dagon_observed_rich_red_aquatic_skin',(.52,.028,.018),.62);cream=material('dagon_observed_cream_larval_body',(.62,.59,.45));white=material('dagon_observed_white_real_hood',(.76,.78,.74));eyeWhite=material('dagon_large_ovoid_white_eyes',(.79,.81,.73),.42);black=material('dagon_pupils_and_short_feeler_bands',(.028,.031,.033));stripe=material('dagon_feeler_gray_ring',(.19,.21,.21))
 loft('fully rounded marine larval trunk no legs',[(.05,.25,.19,0),(.12,.35,.25,0),(.37,.40,.28,0),(.65,.37,.27,0),(.88,.30,.23,0)],cream,sides=64,folds=.025);orb('genuinely round red cephalopod head',(0,.015,1.09),(.36,.255,.35),red,'Head',64,40)
 for side,s in[(1,'L'),(-1,'R')]:
  tube('short curled red swimming flipper '+s,[(side*.29,.03,1.01),(side*.41,.10,.84),(side*.35,.25,.73),(side*.28,.27,.78)],[.085,.080,.062,.025],red,'Arm_'+s,30,6)
  orb('actual bulging oblong white eye '+s,(side*.255,.19,1.29),(.075,.034,.049),eyeWhite,'Head',40,24);orb('large black cephalopod pupil '+s,(side*.255,.220,1.29),(.044,.012,.030),black,'Head',30,18)
  for i,z in enumerate([.22,.43,.63]):orb('low rounded marine body nodule '+s+str(i),(side*.20,.275,z),(.038,.030,.030),cream,'Spine',24,16)
 for i in range(6):
  x=(i-2.5)*.078;end=.54+.05*abs(i-2.5)/2.5;pts=[(x,.23,1.20),(x*1.1,.355,1.03),(x*1.1,.405,.84),(x*1.10,.42,end)]
  def w(p,i=i):f=max(0,min(1,(.93-p[2])/.25));return{'Feel'+str(i):1-f,'FeelTip'+str(i):f}
  tube('independently skinned curved face tentacle '+str(i),pts,[.052,.052,.037,.008],red,sides=24,steps=7,weight=w)
  for j,z in enumerate([.70,.76]):tube('actual wrapped dark feeler ring '+str(i)+str(j),[(x*1.1,.414,z+.012),(x*1.1,.417,z-.012)],[.030,.028],stripe,'FeelTip'+str(i),24,3)
  tube('short dark tapered feeler tip '+str(i),[(x*1.1,.419,end+.045),(x*1.1,.422,end-.012)],[.015,.002],black,'FeelTip'+str(i),18,4)
 # A real open-front draped hood, curved around and behind the aquatic head.
 verts=[];faces=[];base=[(.20,.44,.28),(.65,.47,.29),(1.10,.45,.30),(1.40,.34,.24),(1.53,.18,.16),(1.60,.001,.001)];profiles=[];cols=64
 for i in range(len(base)-1):
  a,b,c,d=[base[k]for k in[max(0,i-1),i,i+1,min(len(base)-1,i+2)]]
  for j in range(5):
   t=j/5;profiles.append(tuple(.5*(2*b[k]+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(-a[k]+3*b[k]-3*c[k]+d[k])*t*t*t)for k in range(3)))
 profiles.append(base[-1])
 for z,rx,rn in profiles:
  for j in range(cols+1):a=math.pi*.5+.76+(TAU-1.52)*j/cols;verts.append((rx*math.cos(a),-.01+rn*math.sin(a),z))
 for k in range(len(profiles)-1):
  for j in range(cols):a=k*(cols+1)+j;faces.append((a,a+1,a+cols+2,a+cols+1))
 o=mesh('physical white mantle hood with actual face aperture',verts,faces,white);m=o.modifiers.new('Real hood hem thickness','SOLIDIFY');m.thickness=.018;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_move_up(modifier=m.name);bpy.ops.object.modifier_apply(modifier=m.name)

def rika(row):
 defs=[('Root',(0,0,0),(0,0,.12),None),('Spine',(0,0,1.05),(0,0,1.97),'Root'),('Head',(0,0,1.97),(0,0,2.24),'Spine'),('Tail1',(0,0,1.05),(0,-.32,.55),'Spine'),('Tail2',(0,-.32,.55),(0,-.70,.16),'Tail1')]
 for side,s in[(1,'L'),(-1,'R')]:defs.extend([('Arm_'+s,(side*.55,0,1.89),(side*.91,.02,1.44),'Spine'),('ForeArm_'+s,(side*.91,.02,1.44),(side*1.05,.21,1.03),'Arm_'+s)])
 rig(row,defs);skin=material('rika_observed_pale_lilac_curse_volume',(.57,.56,.65),.67);crown=material('rika_observed_spotted_crown_lobes',(.55,.54,.63));dark=material('rika_deep_indigo_closed_cavity',(.055,.035,.082));tooth=material('rika_rounded_ivory_teeth_no_gore',(.72,.68,.53));shade=material('rika_soft_gray_anatomical_ridges',(.43,.43,.51));spotted(crown,(.55,.54,.63),(.07,.065,.10),22,4)
 def bw(p):f=max(0,min(1,(1.05-p[2])/.70));return{'Spine':1-f,'Tail1':f*(1-f),'Tail2':f*f}
 # The tail is a tapered curved spirit body, not a human in a robe.
 loft('continuous broad chest to curved spirit tail',[(.12,.05,.055,-.70),(.34,.15,.105,-.49),(.64,.26,.17,-.23),(1.03,.36,.23,0),(1.40,.42,.24,0),(1.75,.49,.24,0),(1.91,.38,.21,0),(2.01,.17,.12,0)],skin,sides=72,weight=bw)
 for side,s in[(1,'L'),(-1,'R')]:
  a=next(x for x in defs if x[0]=='Arm_'+s);f=next(x for x in defs if x[0]=='ForeArm_'+s)
  def w(p,s=s):q=max(0,min(1,(1.53-p[2])/.18));return{'Arm_'+s:1-q,'ForeArm_'+s:q}
  tube('very long continuous powerful spirit arm '+s,[a[1],Vector(a[1]).lerp(Vector(a[2]),.43),a[2],Vector(a[2]).lerp(Vector(f[2]),.50),f[2]],[.20,.18,.11,.135,.085],skin,sides=36,steps=7,weight=w);orb('real wide shoulder union '+s,a[1],(.24,.23,.22),skin,'Arm_'+s,40,28);hand('long spread protective spirit hand '+s,f[2],skin,'ForeArm_'+s,.135)
  for j in range(5):
   z=1.17+j*.12;face_line('actual raised curved rib '+s+str(j),[(side*.02,.23,z),(side*.19,.265,z+.01),(side*.34,.20,z+.07)],shade,.020)
 orb('solid nonhuman broad jaw head mass',(0,.015,2.18),(.43,.275,.30),skin,'Head',64,40)
 orb('real recessed deep violet mouth volume',(0,.273,2.13),(.285,.060,.235),dark,'Head',48,32)
 circle('thick rounded jaw rim',(0,.318,2.13),.29,.24,skin,'Head',.040)
 for side in[-1,1]:
  for j in range(7):
   a=(j+.5)/7*math.pi;x=.245*math.cos(a);z=2.13+side*.20*math.sin(a);endz=z-side*(.075+.035*math.sin(a));tube('individual blunt mouth tooth '+str(side)+str(j),[(x,.335,z),(x*.94,.345,endz)],[.020,.0035],tooth,'Head',14,4)
 for i in range(7):
  x=(i-3)*.13;rise=.14*(1-abs(i-3)/4);tube('genuine broad crown lobe curling backward '+str(i),[(x,.21,2.33),(x*1.04,.02,2.49+rise),(x*1.10,-.26,2.48+rise),(x*1.02,-.42,2.15)],[.104,.12,.115,.035],crown,'Head',28,7)
 # No holes, torn tissue or wounds are reproduced. Black spotting belongs
 # to the observed crown colour pattern, on complete smooth surfaces.

RECIPES={'jogo':jogo,'hanami':hanami,'dagon':dagon,'rika':rika}
SOCKETS={'jogo':((0,0,1.32),(0,.118,1.215)),'hanami':((0,0,2.16),(0,.14,2.02)),'dagon':((0,0,1.17),(0,.30,1.05)),'rika':((0,0,2.24),(0,.32,2.13))}

def clips(row):
 r=CTX['rig'];prefix=CTX['prefix'];names={d[0]for d in CTX['defs']};id=row['id']
 for label,duration in[('idle',4),('walk',1.8 if id in['jogo','hanami']else 3),('greet',2.8),('parade',3)]:
  action=bpy.data.actions.new(id+'__'+label);r.animation_data_create();r.animation_data.action=action
  for frame in range(0,round(duration*FPS)+1,3):
   u=frame/FPS/duration;wave=math.sin(u*TAU);env=math.sin(u*math.pi)**2
   for b in r.pose.bones:b.rotation_euler=(0,0,0);b.location=(0,0,0);b.scale=(1,1,1)
   def pose(name,rot=None,loc=None):
    if name not in names:return
    b=r.pose.bones[prefix+name]
    if rot is not None:b.rotation_euler=rot
    if loc is not None:b.location=loc
   if id=='jogo':
    pose('Spine',rot=(.012*wave,0,0),loc=(0,.005*wave,0));pose('Head',rot=(.055*env if label=='greet'else .012*wave,.04*wave,0))
    if label in['walk','parade']:
     for s,sign in[('L',1),('R',-1)]:pose('Leg_'+s,rot=(.20*wave*sign,0,0));pose('Shin_'+s,rot=(max(0,-wave*sign)*.19,0,0));pose('Arm_'+s,rot=(-.08*wave*sign,0,0))
    if label=='greet':pose('Arm_L',rot=(.08*env,0,.12*env));pose('ForeArm_L',rot=(.18*env,.10*wave*env,0))
   if id=='hanami':
    pose('Spine',rot=(.008*wave,0,0));pose('Head',rot=(.065*env if label=='greet'else .012*wave,.02*wave,0));pose('Arm_R',rot=(.08*wave if label in['walk','parade']else .08*env,0,-.06*env));pose('ForeArm_R',rot=(.10*env,.05*wave*env,0))
    if label in['walk','parade']:
     for s,sign in[('L',1),('R',-1)]:pose('Leg_'+s,rot=(.22*wave*sign,0,0));pose('Shin_'+s,rot=(max(0,-wave*sign)*.16,0,0))
   if id=='dagon':
    pose('Root',loc=(0,.022*wave,0));pose('Spine',rot=(.015*wave,.018*wave,0));pose('Head',rot=(.018*wave,.025*wave,0))
    for i in range(6):pose('Feel'+str(i),rot=(.055*math.sin(u*TAU+i*.7),0,.025*wave));pose('FeelTip'+str(i),rot=(.09*math.sin(u*TAU+i*.7-.6),0,.03*wave))
    pose('Arm_L',rot=(.06*wave,0,.13*env if label=='greet'else .025*wave));pose('Arm_R',rot=(-.06*wave,0,-.025*wave))
   if id=='rika':
    pose('Root',loc=(0,.025*wave,0));pose('Spine',rot=(.010*wave,0,0));pose('Head',rot=(.045*env if label=='greet'else .014*wave,.025*wave,0));pose('Tail1',rot=(.055*wave,0,.02*wave));pose('Tail2',rot=(.09*math.sin(u*TAU-.7),0,.03*wave));pose('Arm_L',rot=(.025*wave,0,.07*env));pose('Arm_R',rot=(-.025*wave,0,-.06*env));pose('ForeArm_L',rot=(.10*env,.05*wave*env,0));pose('ForeArm_R',rot=(.08*env,0,0))
   for b in r.pose.bones:b.keyframe_insert(data_path='rotation_euler',frame=frame);b.keyframe_insert(data_path='location',frame=frame);b.keyframe_insert(data_path='scale',frame=frame)
  track=r.animation_data.nla_tracks.new();track.name=action.name;track.strips.new(action.name,0,action)
 r.animation_data.action=None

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
  print('CAST_FOURTH_MODELED',row['id'],flush=True)
 bpy.context.scene.frame_set(0);bpy.context.scene.render.fps=FPS;bpy.ops.wm.save_as_mainfile(filepath=str(source));merge_runtime(roots);stage=TARGET/'staging';stage.mkdir(exist_ok=True);glb=stage/'characters.glb';bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_cameras=False,export_lights=False)
 raw=glb.read_bytes();import struct;length=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+length]);triangles=sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes']for p in m['primitives']);layout={'schemaVersion':1,'id':'parade-cast-'+args.revision,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':sha(source),'runtime':glb.relative_to(ROOT).as_posix(),'runtimeSha256':sha(glb),'forwardAxis':'-Z','upAxis':'Y','characters':metadata,'triangles':triangles,'runtimeIntegrated':False,'userApproved':False,'reviewStatus':'Individually referenced Blender fan models; actual source render review pending','sourceCredits':['Original fan rendition geometry, native rig and performances; low-level geometry helpers reused from reviewed cast tools.','Official Jujutsu Kaisen anime, film and licensed manufacturer visual references only; no source image projection, downloaded character model or movie footage in runtime.']};write(TARGET/'layout.json',layout);write(stage/'layout.json',layout);print('CAST_FOURTH_EXPORTED',json.dumps({'bytes':len(raw),'characters':len(metadata),'triangles':triangles,'animations':len(g.get('animations',[]))}),flush=True)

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
