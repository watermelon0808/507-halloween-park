"""G independent substantive cast geometry derivatives. F sources are read only."""
from pathlib import Path
import argparse,bpy,bmesh,hashlib,json,math,sys,re
import numpy as np
from mathutils import Vector,Matrix,Quaternion
from mathutils.bvhtree import BVHTree
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/cast-detail-g'
P=argparse.ArgumentParser();P.add_argument('--family',default='nightmare-coco');P.add_argument('--revision',default='01');P.add_argument('--render-only',action='store_true');P.add_argument('--gpu',action='store_true');P.add_argument('--only',default='');P.add_argument('--views',default='front,back,profile,face,greet');P.add_argument('--max-seconds',type=float,default=0);P.add_argument('--resume',action='store_true');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
TARGET=OUT/('art-'+args.family+'-'+args.revision);TAU=math.tau;FPS=30;PARTS=[];M={};CTX={}
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,o):Path(p).write_text(json.dumps(o,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
def empty(name,parent=None):
 o=bpy.data.objects.new(name,None);bpy.context.scene.collection.objects.link(o);o.parent=parent;return o

def material(name,color,rough=.78,emission=0):
 if name in M:return M[name]
 m=bpy.data.materials.new('DETAIL_G_'+name);m.use_nodes=True;n=m.node_tree.nodes;l=m.node_tree.links;bs=n.get('Principled BSDF');bs.inputs['Roughness'].default_value=rough;bs.inputs['Specular IOR Level'].default_value=.25
 size=512;u,v=np.meshgrid(np.arange(size)/size,np.arange(size)/size);grain=.98+.012*np.sin(u*TAU*79)*np.cos(v*TAU*97)+.012*np.sin((u+v)*TAU*11)
 def image(channel,pixels,noncolor=False):
  a=np.ones((size,size,4),np.float32);a[:,:,:3]=pixels;im=bpy.data.images.new(name+'_'+channel,width=size,height=size,alpha=True)
  if noncolor:im.colorspace_settings.name='Non-Color'
  im.pixels.foreach_set(a.ravel());im.file_format='PNG';im.filepath_raw=str(TARGET/'textures'/(name+'_'+channel+'.png'));im.save();im.pack();tex=n.new('ShaderNodeTexImage');tex.image=im;return tex
 b=image('basecolor',np.stack([color[i]*grain for i in range(3)],axis=-1));ao=n.new('ShaderNodeVertexColor');ao.layer_name='G_Geometric_AO';mix=n.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1;l.new(b.outputs['Color'],mix.inputs[1]);l.new(ao.outputs['Color'],mix.inputs[2]);l.new(mix.outputs['Color'],bs.inputs['Base Color'])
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




# G_RECIPES
HUMANS={
 'sally':(.147,.100,.184,.84,.014,.045,.036,(.30,.47,.50),(.015,.019,.018),0),
 'miguel':(.150,.126,.178,.88,.018,.042,.050,(.44,.235,.12),(.065,.035,.018),0),
 'natsume':(.095,.078,.140,.75,.023,.026,.031,(.70,.51,.37),(.25,.19,.08),0),
 'natori':(.101,.083,.148,.80,.027,.024,.032,(.65,.44,.31),(.25,.15,.07),0),
 'nie-xiaoqian':(.094,.078,.150,.71,.023,.025,.029,(.70,.55,.47),(.055,.035,.03),0),
 'ning-caichen':(.102,.083,.150,.78,.027,.026,.033,(.64,.43,.29),(.05,.035,.025),0),
 'yan-chixia':(.115,.091,.156,.93,.033,.025,.039,(.51,.30,.18),(.08,.045,.02),.5),
 'tree-granny':(.105,.084,.153,.80,.032,.026,.035,(.58,.43,.33),(.09,.045,.02),.8),
 'jiu-shu':(.108,.089,.150,.88,.031,.024,.038,(.60,.39,.23),(.11,.08,.05),.75),
 'qiusheng':(.103,.086,.146,.83,.026,.026,.035,(.65,.42,.27),(.08,.045,.02),0),
 'wencai':(.111,.090,.145,.89,.025,.028,.038,(.64,.42,.28),(.08,.045,.02),.1),
 'ma-xiaoling':(.094,.077,.145,.68,.024,.026,.030,(.68,.48,.37),(.055,.04,.025),0),
 'kuang-tianyou':(.104,.083,.153,.82,.030,.024,.033,(.61,.40,.27),(.055,.04,.025),.1),
 'harry':(.100,.083,.147,.79,.028,.027,.034,(.62,.40,.29),(.055,.13,.08),0),
 'hermione':(.100,.082,.145,.76,.026,.026,.035,(.64,.43,.32),(.17,.105,.05),0),
 'ron':(.106,.086,.154,.86,.033,.025,.037,(.68,.45,.32),(.10,.19,.25),.05),
 'dumbledore':(.107,.087,.160,.80,.037,.024,.036,(.61,.43,.33),(.10,.20,.25),1),
 'mcgonagall':(.094,.080,.157,.72,.032,.023,.031,(.63,.45,.34),(.15,.18,.16),1),
 'snape':(.102,.087,.158,.80,.040,.022,.033,(.63,.47,.37),(.045,.05,.045),.6),
 'luna':(.099,.080,.148,.74,.024,.029,.033,(.68,.50,.37),(.16,.23,.27),0),
 'nearly-headless-nick':(.111,.087,.158,.92,.032,.025,.039,(.59,.64,.64),(.16,.21,.22),.6),
 'peeves':(.113,.088,.139,.89,.030,.030,.041,(.63,.39,.25),(.13,.12,.055),.3),
 'mama-coco':(.160,.115,.160,.90,.029,.026,.045,(.48,.285,.16),(.085,.07,.045),1),
 'coraline':(.165,.115,.150,.78,.022,.039,.043,(.65,.46,.35),(.15,.23,.26),0),
 'other-mother':(.190,.130,.205,.76,.030,.037,.048,(.72,.56,.43),(.035,.035,.035),.1),
 'wybie':(.150,.108,.150,.80,.026,.033,.040,(.42,.23,.13),(.13,.12,.09),0),
 'dobby':(.143,.103,.176,.57,.068,.045,.036,(.43,.30,.19),(.14,.27,.12),.8),
 'kitaro':(.143,.116,.157,.85,.014,.040,.028,(.70,.49,.29),(.025,.025,.02),0),
 'nezumi-otoko':(.139,.120,.215,.57,.075,.020,.041,(.66,.48,.29),(.025,.025,.02),.2),
 'neko-musume':(.126,.100,.151,.76,.014,.033,.031,(.78,.59,.43),(.34,.34,.10),0),
}
MOVIE_HUMANS={'harry':1.40,'hermione':1.37,'ron':1.47,'dumbledore':1.56,'mcgonagall':1.49,'snape':1.53,'luna':1.41,'nearly-headless-nick':1.55}
ACADEMY_MOVIE=set(MOVIE_HUMANS)
MOVIE_HUMANS.update({id:None for id in['nie-xiaoqian','ning-caichen','yan-chixia','tree-granny','jiu-shu','qiusheng','wencai','ma-xiaoling','kuang-tianyou']})
DELTA=[];SOURCE_CACHE=set();ACTIVE_ROOTS={}
def objects():return [o for o in CTX['root'].children_recursive if o.type=='MESH']
def remove(o):
 DELTA[-1]['removedParts'].append(o.name);bpy.data.objects.remove(o,do_unlink=True)
def delete_faces(o,predicate):
 bm=bmesh.new();bm.from_mesh(o.data);selected=[v for v in bm.verts if predicate(o.matrix_world@v.co,v.index)]
 if selected:bmesh.ops.delete(bm,geom=selected,context='VERTS');DELTA[-1]['removedVertices']+=len(selected);bm.to_mesh(o.data)
 bm.free();o.data.update()
def weight_of(o,i,bone):
 g=o.vertex_groups.get(CTX['prefix']+bone)
 if not g:return 0
 try:return g.weight(i)
 except RuntimeError:return 0
def append_character(row):
 source=ROOT/row['art']['source'];wanted=row['characterRoot']
 if str(source)not in SOURCE_CACHE:
  with bpy.data.libraries.load(str(source),link=False)as(data,loaded):loaded.objects=list(data.objects)
  keep=set()
  for sourceRoot in [o for o in loaded.objects if o and o.name in ACTIVE_ROOTS[str(source)]]:keep.update([sourceRoot,*sourceRoot.children_recursive])
  for o in loaded.objects:
   if o in keep:bpy.context.scene.collection.objects.link(o)
  for o in loaded.objects:
   if o and o not in keep:bpy.data.objects.remove(o,do_unlink=True)
  SOURCE_CACHE.add(str(source))
 root=bpy.data.objects[wanted]
 r=bpy.data.objects.get(row['rig']);prefix='C_'+row['id'].replace('-','_')+'_'
 CTX.clear();CTX.update(id=row['id'],root=root,rig=r,prefix=prefix,row=row)
 for t in r.animation_data.nla_tracks:t.mute=True
 r.animation_data.action=None
 for p in r.pose.bones:p.matrix_basis=Matrix.Identity(4)
 bpy.context.scene.frame_set(0);bpy.context.view_layer.update()
 sourceHeadSocket=bpy.data.objects.get(row.get('headSocket',''));CTX['fHeadCenter']=sourceHeadSocket.matrix_world.translation.copy()if sourceHeadSocket else r.data.bones[prefix+'Head'].tail_local.copy()
 DELTA.append({'id':row['id'],'fSource':row['art']['source'],'fSourceSha256':sha(source),'removedParts':[],'removedVertices':0,'retargetedVertices':0,'newParts':[],'changes':[],'remaining':['Original-work fidelity and in-game animation acceptance pending; authored revision, not a film production model.']})
 return root
def retarget_human(neck):
 r=CTX['rig'];old=r.data.bones[CTX['prefix']+'Head'].head_local.z
 def warp(p):
  x,y,z=p;u=z/max(.01,old);z=z*(neck/old)if z<old else neck+(z-old)*.60;w=.64 if u>1.01 else .78 if u>.86 else .88;return Vector((x*w,y*w,z))
 CTX['warpFn']=warp
 CTX['warpedHeadCenter']=warp(CTX['fHeadCenter'])
 for o in objects():
  inv=o.matrix_world.inverted()
  for v in o.data.vertices:v.co=inv@warp(o.matrix_world@v.co)
  DELTA[-1]['retargetedVertices']+=len(o.data.vertices);o.data.update()
 sockets=[(o,o.matrix_world.copy())for o in CTX['root'].children_recursive if o.type=='EMPTY']
 bpy.context.view_layer.objects.active=r;r.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for b in r.data.edit_bones:b.head=warp(b.head);b.tail=warp(b.tail)
 bpy.ops.object.mode_set(mode='OBJECT');r.select_set(False)
 bpy.context.view_layer.update()
 for o,m in sockets:m.translation=warp(m.translation);o.matrix_world=m
 bpy.context.view_layer.update()
 DELTA[-1]['changes'].append('Movie-human bind proportions reconstructed: longer torso/legs, smaller cranium. Weighted vertices and bind bones transformed together.')
def split_limbs():
 r=CTX['rig'];pre=CTX['prefix'];add=[];bpy.context.view_layer.objects.active=r;r.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for s in['L','R']:
  for a,b,f in [('Arm_','ForeArm_',.48),('Leg_','Shin_',.51)]:
   if pre+a+s not in r.data.edit_bones or pre+b+s in r.data.edit_bones:continue
   old=r.data.edit_bones[pre+a+s];h=old.head.copy();t=old.tail.copy();mid=h.lerp(t,f);old.tail=mid;new=r.data.edit_bones.new(pre+b+s);new.head=mid;new.tail=t;new.parent=old;new.use_connect=True;add.append((a+s,b+s,h,t,f))
 bpy.ops.object.mode_set(mode='OBJECT');r.select_set(False)
 for a,b,h,t,f in add:
  direction=t-h
  for o in objects():
   g=o.vertex_groups.get(pre+a)
   if not g:continue
   dst=o.vertex_groups.get(pre+b)or o.vertex_groups.new(name=pre+b)
   rigid=any(k in o.name.lower()for k in['book','wand','guitar','sword','basket','pouch','megaphone','ticket','case','juggled'])
   rigidBlend=None
   if rigid:rigidBlend=1.0 if(sum((o.matrix_world@v.co for v in o.data.vertices),Vector())/max(1,len(o.data.vertices))-h).dot(direction)/direction.length_squared>f else 0.0
   for v in o.data.vertices:
    w=weight_of(o,v.index,a)
    if w:
     u=((o.matrix_world@v.co-h).dot(direction))/direction.length_squared;blend=rigidBlend if rigid else max(0,min(1,(u-f+.12)/.24));g.add([v.index],w*(1-blend),'REPLACE');dst.add([v.index],w*blend,'REPLACE')
 CTX['newLimbJoints']=[item[1]for item in add]
 if add:DELTA[-1]['changes'].append('New elbow/knee bind joints and graded skin influences replace single rigid limb.')
def rebuild_continuous_limbs():
 r=CTX['rig'];pre=CTX['prefix'];count=0
 for s in['L','R']:
  for first,second,kind in[('Arm_','ForeArm_','sleeve/arm'),('Leg_','Shin_','trouser')]:
   a=r.data.bones.get(pre+first+s);b=r.data.bones.get(pre+second+s)
   if not a or not b:continue
   candidates=[]
   for o in objects():
    name=o.name.lower()
    if '__g 'in name or any(k in name for k in['hand','finger','palm','thumb','nail','strap','string','seam','shoe','boot','stocking']):continue
    appropriate=any(k in name for k in(['sleeve','forearm','upper arm','lower arm','arml','armr']if first=='Arm_'else['denim','trouser','leg','thigh','shin','pants']))
    if not appropriate or not len(o.data.vertices):continue
    influence=sum(weight_of(o,v.index,first+s)+weight_of(o,v.index,second+s)for v in o.data.vertices)/len(o.data.vertices)
    if influence>.9:candidates.append(o)
   if not candidates:continue
   mat=max(candidates,key=lambda o:len(o.data.vertices)).data.materials[0];h=a.head_local.copy();e=a.tail_local.copy();w=b.tail_local.copy();u1=e-h;u2=w-e;l1=u1.length;l2=u2.length
   def along(p):
    p=Vector(p);t1=max(0,min(1,(p-h).dot(u1)/u1.length_squared));t2=max(0,min(1,(p-e).dot(u2)/u2.length_squared));p1=h+u1*t1;p2=e+u2*t2
    return (l1*t1,(p-p1).length)if(p-p1).length<(p-p2).length else(l1+l2*t2,(p-p2).length)
   distances=[along(o.matrix_world@v.co)[1]for o in candidates for v in o.data.vertices];radius=float(np.percentile(distances,72));radius=max(.022,min(.10 if first=='Arm_'else.12,radius));coords=[h,h.lerp(e,.48),e,e.lerp(w,.55),w];radii=[radius*.90,radius,radius*.77,radius*.82,radius*.55]
   for o in candidates:remove(o)
   def weights(p):
    z=along(p)[0];f=max(0,min(1,(z-l1+.052)/.104));return{first+s:1-f,second+s:f}
   o=tube('G continuous shaped '+kind+' '+s,[tuple(p)for p in coords],radii,mat,first+s,40,7,weights)
   # Compression creases concentrate around joint, do not uniformly noise a body.
   for v in o.data.vertices:
    z,d=along(v.co);envelope=math.exp(-((z-l1)/.075)**2);v.co+=v.normal*(.0028*envelope*math.sin(z*115+v.co.x*37))
   o.data.update();count+=1
 if count:DELTA[-1]['changes'].append(str(count)+' old segmented limb shells replaced with continuous shaped 40-sided graded skin, elbow/knee compression folds and wrist/ankle taper; original garment material retained.')
def sculpt_face():
 id=CTX['id'];a,b,c,jaw,nose,eyeh,mouth,skincolor,iriscolor,age=HUMANS[id];r=CTX['rig'];neck=r.data.bones[CTX['prefix']+'Head'].head_local.z;pts=[]
 if id in MOVIE_HUMANS:a*=.81;b*=.85;c*=.78;eyeh*=.58;mouth*=.80;nose*=.85
 for o in objects():
  skin=any(any(k in m.name.lower()for k in['skin','pale','ivory','tan_muzzle','_face'])for m in o.data.materials if m)
  if skin:
   for v in o.data.vertices:
    p=o.matrix_world@v.co
    if p.z>neck+.018 and weight_of(o,v.index,'Head')>.8:pts.append(p)
 center=CTX.get('warpedHeadCenter',CTX['fHeadCenter']).copy()
 if id=='dobby':center.z=neck+.285
 if id=='mama-coco':center.z=neck+.230
 if id=='nezumi-otoko':center.z=neck+.10
 if id=='mama-coco':center.y=.11
 oldSocket=bpy.data.objects.get(CTX['row'].get('headSocket',''));oldCenter=oldSocket.matrix_world.translation.copy()if oldSocket else center.copy();oldRadii={'sally':(.16,.125,.195),'miguel':(.155,.135,.18),'kitaro':(.15,.12,.16),'neko-musume':(.125,.10,.15),'nie-xiaoqian':(.13,.115,.17),'ning-caichen':(.131,.115,.17),'yan-chixia':(.168,.115,.17),'jiu-shu':(.138,.115,.17),'qiusheng':(.146,.115,.17),'wencai':(.158,.115,.17),'ma-xiaoling':(.128,.115,.17),'kuang-tianyou':(.145,.115,.17)}.get(id,(a,b,c))
 for o in objects():
  name=o.name.lower()
  if not any(k in name for k in['hat','crown','topknot','updo','hairpin','earring','hair bow','hair band','headband','braid','beard','moustache','sunglass','spectacle']):continue
  if not any(weight_of(o,v.index,'Head')>.8 for v in o.data.vertices):continue
  inv=o.matrix_world.inverted()
  for v in o.data.vertices:
   p=o.matrix_world@v.co-oldCenter
   if id not in MOVIE_HUMANS:p=Vector((p.x*a/oldRadii[0],p.y*b/oldRadii[1],p.z*c/oldRadii[2]))
   v.co=inv@(center+p)
  o.data.update()
 eyeXFactor=.40 if id in MOVIE_HUMANS else .41 if id in['coraline','miguel']else .44 if id=='wybie'else .46;eyeZFactor=.60 if id=='nezumi-otoko'else .15;eyeVertical=1.0 if id in['sally','kitaro']else .70
 for o in list(objects()):
  name=o.name.lower();skin=any(any(k in m.name.lower()for k in['skin','pale','ivory','tan_muzzle','_face','porcelain'])for m in o.data.materials if m);facial=any(k in name for k in[' eye','pupil','eyelid','cheek','nose','nasal','mouth','brow','forehead','freckle','cranium','lower jaw','natural ear','puppet head','doll eye','blue head','rounded boy face','gentle oval anime face','oval face','sculpted head','muzzle face'])or bool(re.search(r'\bear\b',name))
  # Do not interpret the word "brown" as a brow, or delete any body garment
  # merely because its label contains a facial substring.
  if'brow'in name and'eyebrow'not in name and re.search(r'\bbrows?\b',name)is None:facial=any(k in name for k in[' eye','pupil','eyelid','cheek','nose','nasal','mouth','forehead','freckle','cranium','lower jaw','natural ear','puppet head','doll eye','blue head','rounded boy face','gentle oval anime face','oval face','sculpted head','muzzle face'])or bool(re.search(r'\bear\b',name))
  headWeighted=any(weight_of(o,v.index,'Head')>.7 for v in o.data.vertices)
  if headWeighted and(facial or any(k in name for k in[' smile','facial stitched','bare neck','natural neck','rounded neck','child neck','child ear','dark iris'])or(skin and'neck'in name))and not any(k in name for k in['hair','bow head','hood','guitar','mask']):remove(o);continue
  if skin:delete_faces(o,lambda p,i:p.z>neck+.015 and weight_of(o,i,'Head')>.70)
 skin=material(id+'_sculpted_skin',skincolor,.80 if id=='sally'else .72 if id in['coraline','other-mother','wybie']else .60);lip=material(id+'_lip_tissue',tuple(v*.65 for v in skincolor),.52);ink=material('anatomical_pupil',(.012,.015,.017),.23);white=material('living_sclera',(.80,.78,.69),.26);iris=material(id+'_iris',iriscolor,.24)
 def gauss(x,z,cx,cz,sx,sz):return math.exp(-((x-cx)/sx)**2-((z-cz)/sz)**2)
 def face_y(x,z):
  zz=(z-center.z)/c;fac=jaw+(1-jaw)*max(0,min(1,(zz+.7)/.9));xx=x/(a*fac);base=b*math.sqrt(max(.00001,1-xx*xx-zz*zz));base+=nose*.65*gauss(x,z,0,center.z+.008,.026,.063)+nose*.8*gauss(x,z,0,center.z-.029,.028,.023);base+=.010*gauss(x,z,0,center.z-.092,.038,.021)
  for s in[-1,1]:
   base-=.008*gauss(x,z,s*a*eyeXFactor,center.z+c*eyeZFactor,.032,.026);base+=.008*gauss(x,z,s*a*.58,center.z-.025,.031,.037);base+=.006*gauss(x,z,s*.010,center.z-.035,.010,.009)
  base-=.004*gauss(x,z,0,center.z-.058,.009,.018)
  if id=='dobby':base+=.060*gauss(x,z,0,center.z-.069,.019,.047)
  return center.y+base
 verts=[];uv=[];faces=[];cols=96;rows=58
 for i in range(rows+1):
  t=.0001+(math.pi-.0002)*i/rows;z=center.z+c*math.cos(t);zz=math.cos(t);fac=jaw+(1-jaw)*max(0,min(1,(zz+.7)/.9))
  for k in range(cols):
   q=k/cols*TAU;x=a*math.sin(t)*math.cos(q)*fac;y=b*math.sin(t)*math.sin(q)
   if math.sin(q)>0:y=face_y(x,z)-center.y
   verts.append((x,center.y+y,z));uv.append((k/cols,i/rows))
 for i in range(rows):
  for k in range(cols):q=i*cols+k;n=i*cols+(k+1)%cols;faces.append((q,n,n+cols,q+cols))
 faces.extend([tuple(range(cols-1,-1,-1)),tuple(rows*cols+k for k in range(cols))])
 headmesh=mesh('G continuous individually proportioned facial anatomy',verts,faces,skin,'Head',uv)
 # Use the same exact closed-solid operation as the already validated Coco
 # crania. No cell deletion or guessed border projection around human eyes.
 if id!='sally':
  for s in[-1,1]:
   ex=s*a*eyeXFactor;ez=center.z+c*eyeZFactor;en=face_y(ex,ez)
   bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=32,location=(ex,en,ez));cutter=bpy.context.object;cutter.scale=(eyeh*1.08,.080,eyeh*eyeVertical);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);mod=headmesh.modifiers.new('Actual continuous sculpted orbital cavity','BOOLEAN');mod.operation='DIFFERENCE';mod.solver='EXACT';mod.object=cutter;bpy.context.view_layer.objects.active=headmesh;bpy.ops.object.modifier_move_up(modifier=mod.name);bpy.ops.object.modifier_apply(modifier=mod.name);bpy.data.objects.remove(cutter,do_unlink=True)
  headmesh.vertex_groups[CTX['prefix']+'Head'].add(list(range(len(headmesh.data.vertices))),1,'REPLACE')
 # Locally refine only nasal surface, then re-evaluate the sculpt function.
 # This creates actual openings rather than putting black or skin balls on it.
 bm=bmesh.new();bm.from_mesh(headmesh.data);edges=[e for e in bm.edges if all(v.co.y>center.y and abs(v.co.x)<.045 and abs(v.co.z-center.z+.038)<.04 for v in e.verts)]
 if edges:bmesh.ops.subdivide_edges(bm,edges=edges,cuts=3,use_grid_fill=True)
 for v in bm.verts:
  if v.co.y>center.y and abs(v.co.x)<.048 and abs(v.co.z-center.z+.038)<.045 and v.co.y>face_y(v.co.x,v.co.z)-.005:v.co.y=face_y(v.co.x,v.co.z)
 def nostril(p):return p.y>center.y and any(((p.x-s*.011)/.0038)**2+((p.z-center.z+.046)/.0027)**2<1 for s in[-1,1])
 cut=[f for f in bm.faces if any(nostril(v.co)for v in f.verts)]
 if cut:bmesh.ops.delete(bm,geom=cut,context='FACES')
 for v in bm.verts:
  if v.co.y<=center.y or not any(len(e.link_faces)==1 for e in v.link_edges):continue
  for s in[-1,1]:
   cx=s*.011;cz=center.z-.046;q=math.sqrt(((v.co.x-cx)/.0038)**2+((v.co.z-cz)/.0027)**2)
   if .4<q<2.8:
    v.co.x=cx+(v.co.x-cx)/q;v.co.z=cz+(v.co.z-cz)/q;v.co.y=face_y(v.co.x,v.co.z);break
 bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
 bm.to_mesh(headmesh.data);bm.free();headmesh.data.update()
 loft('G shaped neck sternomastoid transition',[(neck-.16,.047,.034,center.y*.35),(neck-.12,.041,.031,center.y*.50),(neck-.05,.029,.026,center.y*.8),(neck+.005,.029,.026,center.y),(center.z-c*.68,.045,.034,center.y)],skin,'Head',sides=48)
 eyey=center.y+b*.88;eyez=center.z+c*eyeZFactor
 for s in[-1,1]:
  ex=s*a*eyeXFactor;er=eyeh;eyeN=eyey if id=='sally'else face_y(ex,eyez)-.010;ir=.006 if id in MOVIE_HUMANS else {'miguel':.021,'coraline':.020,'wybie':.017,'dobby':.018,'kitaro':.017,'neko-musume':.020,'natsume':.014,'natori':.014}.get(id,.010);pr=.003 if id in MOVIE_HUMANS else {'miguel':.011,'coraline':.010,'wybie':.009,'dobby':.007,'kitaro':.009}.get(id,.0044);orb('G recessed sclera '+str(s),(ex,eyeN,eyez),(er*1.08,.014,er*eyeVertical),white,'Head',40,22);orb('G radial iris '+str(s),(ex,eyeN+.013,eyez),(ir,.004,ir*1.05),iris,'Head',32,18);orb('G dark pupil '+str(s),(ex,eyeN+.016,eyez),(pr,.002,pr*1.35),ink,'Head',24,14)
  for upper in[-1,1]:
   points=[]
   for k in range(17):q=k/16*math.pi;x=ex+er*1.08*math.cos(q);z=eyez+upper*er*eyeVertical*math.sin(q);points.append((x,max(eyeN+.012-.008*abs(math.cos(q)),face_y(x,z)+.001),z))
   tube('G anatomical eyelid margin '+str(s)+str(upper),points,.0028,skin,'Head',10,1)
  earx=s*a*.98;earz=center.z-.012;earmat=material(id+'_ear_inner',tuple(v*.82 for v in skincolor),.68);orb('G real ear concha '+str(s),(earx,center.y-.002,earz),(.017,.016,.034),earmat,'Head',30,22);pts=[(earx+s*.013*math.cos(k/32*TAU),center.y+.009,earz+.030*math.sin(k/32*TAU))for k in range(33)];tube('G folded ear helix '+str(s),pts,.004,skin,'Head',10,1)
  vv=[(s*.011,face_y(s*.011,center.z-.046)-.008,center.z-.046)];ff=[]
  for k in range(40):q=k/40*TAU;x=s*.011+.005*math.cos(q);z=center.z-.046+.004*math.sin(q);vv.append((x,face_y(x,z)-.001,z))
  for k in range(40):ff.append((0,1+k,1+(k+1)%40))
  mesh('G actual recessed nostril cavity '+str(s),vv,ff,lip,'Head')
  brow=material(id+'_brow',(.045,.03,.018)if id not in['ron','luna','dumbledore']else(.30,.19,.07),.83);tube('G sculpted tapered brow '+str(s),[(ex-eyeh,face_y(ex-eyeh,eyez+.031)+.004,eyez+.031),(ex,face_y(ex,eyez+.039)+.004,eyez+.039),(ex+eyeh,face_y(ex+eyeh,eyez+.033)+.004,eyez+.033)],[.0012,.0042,.001],brow,'Head',10,4)
  if age:
   for k in range(3):
    z=eyez-.026-k*.004;pts=[(s*(a*.37+t*.035),face_y(s*(a*.37+t*.035),z+t*.008)+.001,z+t*.008)for t in[0,.25,.5,.75,1]];tube('G aged infraorbital crease '+str(s)+str(k),pts,.0007*age,lip,'Head',6,1)
 z=center.z-c*.47
 for upper in[-1,1]:
  pts=[]
  for k in range(25):u=k/24*2-1;x=mouth*u;zz=z+upper*.0045*(1-u*u)+(.002*math.cos(u*math.pi*2)if upper==1 else 0);pts.append((x,face_y(x,zz)+.0025,zz))
  tube('G modeled vermilion '+str(upper),pts,[.0005+.0025*math.sin(k/24*math.pi)for k in range(25)],lip,'Head',10,1)
 tube('G recessed oral aperture',[(mouth*u,face_y(mouth*u,z)+.003,z)for u in[-1,-.75,-.5,-.25,0,.25,.5,.75,1]],.0009,ink,'Head',6,1)
 if age:
  for k in range(4):
   z=center.z+c*(.46+k*.075);pts=[(a*u,face_y(a*u,z)+.0006,z+.002*math.cos(u*math.pi))for u in[-.48,-.24,0,.24,.48]];tube('G sculpted forehead crease '+str(k),pts,.0007,lip,'Head',6,2)
 for key,p in [('HEAD',center),('MOUTH',Vector((0,face_y(0,center.z-c*.47)+.01,center.z-c*.47)))]:
  ob=bpy.data.objects.get(CTX['root'].name+'_'+key+'_SOCKET')
  if ob:ob.matrix_world=Matrix.Translation(p)
 CTX['face']=(center,a,b,c,face_y,skin);DELTA[-1]['changes'].append('New continuous individual cranium with cheek/jaw/nasal/philtrum planes, recessed almond eyes, eyelid margins, iris/pupil, folded ears and modeled lips; F facial parts removed.')
 for body in objects():
  for index,oldMat in enumerate(body.data.materials):
   if oldMat and not oldMat.name.startswith('DETAIL_G_')and any(k in oldMat.name.lower()for k in['skin','pale','tan_muzzle','_face','porcelain']):body.data.materials[index]=skin
def add_jointed_hands():
 r=CTX['rig'];pre=CTX['prefix'];defs=[];records=[];tailEdits=[];id=CTX['id']
 for s,sign in[('L',1),('R',-1)]:
  name='ForeArm_'+s if pre+'ForeArm_'+s in r.data.bones else 'Arm_'+s
  if pre+name not in r.data.bones:continue
  oldTail=r.data.bones[pre+name].tail_local.copy();h=r.data.bones[pre+name].head_local.copy();axis=(oldTail-h).normalized();wide=Vector((sign,0,0));wide-=axis*wide.dot(axis)
  if wide.length<.01:wide=Vector((0,1,0))-axis*axis.y
  wide.normalize();up=axis.cross(wide).normalized();scale={'sally':.032,'miguel':.037,'kitaro':.029,'neko-musume':.034,'dobby':.030,'coraline':.034,'wybie':.036,'mama-coco':.032,'jack-skellington':.030}.get(id,.042 if id in MOVIE_HUMANS else .038)
  palms=[]
  for o in objects():
   low=o.name.lower()
   if'__g 'in low or not any(k in low for k in['palm','hand'])or any(k in low for k in['finger','thumb','nail']):continue
   if not len(o.data.vertices):continue
   influence=sum(weight_of(o,v.index,'Arm_'+s)+weight_of(o,v.index,'ForeArm_'+s)for v in o.data.vertices)/len(o.data.vertices)
   if influence>.85:palms.append(o)
  if palms:
   palm=max(palms,key=lambda o:len(o.data.vertices));pc=sum((palm.matrix_world@v.co for v in palm.data.vertices),Vector())/len(palm.data.vertices)
  elif id in ACADEMY_MOVIE or id=='peeves':
   fh=CTX['fHeadCenter'].z/.855;pc=Vector((sign*.26*fh,.024*fh,.40*fh));pc=CTX['warpFn'](pc)if'warpFn'in CTX else pc
  elif id=='dobby':
   fh=CTX['fHeadCenter'].z/.83;pc=Vector((sign*.25*fh,.024*fh,.30*fh))
  else:pc=oldTail.copy()
  p=pc-axis*(scale*.85);tailEdits.append((name,p))
  for o in list(objects()):
   if'__g continuous shaped sleeve/arm '+s.lower()in o.name.lower():
    length=(oldTail-h).length
    for v in o.data.vertices:
     u=(v.co-h).dot(axis)/max(.01,length);v.co+=(p-oldTail)*max(0,min(1,(u-.75)/.25))
    o.data.update()
  # The HP source fused skin includes old palms/fingers as part of one mesh.
  # Remove those actual weighted vertices, not just separately named fingers.
  for o in list(objects()):
   if'__continuous_'not in o.name.lower():continue
   if not any(m and any(k in m.name.lower()for k in['skin','pale','porcelain'])for m in o.data.materials):continue
   if id in ACADEMY_MOVIE or id=='peeves':delete_faces(o,lambda point,i:weight_of(o,i,'Arm_'+s)+weight_of(o,i,'ForeArm_'+s)>.4)
   elif id in['dobby','mama-coco']:delete_faces(o,lambda point,i:(weight_of(o,i,'Arm_'+s)+weight_of(o,i,'ForeArm_'+s)>.35)and(point-pc).dot(axis)>-scale*.95)
  for o in list(objects()):
   low=o.name.lower()
   if any(k in low for k in['finger','thumb','palm',' hand '])and (' '+s.lower()in low or s.lower()+' individual'in low):remove(o)
  skin=CTX['face'][5];handname='Hand_'+s;defs.append((handname,p-axis*.012,pc+axis*.03,name));records.append((handname,p,pc,axis,wide,up,scale,skin))
  for f in range(5):
   origin=pc+axis*(scale*.80 if f<4 else-scale*.25)+wide*((f-1.5)*scale*.39 if f<4 else -scale*.94);direction=(axis+wide*(-1 if f==4 else(f-1.5)*.12)+up*.12).normalized();length=scale*[1.22,1.52,1.43,1.1,.95][f];last=handname
   for j in range(3):
    start=origin+direction*length*j/3;end=origin+direction*length*(j+1)/3;bn='Digit_'+s+str(f)+'_'+str(j);defs.append((bn,start,end,last));last=bn
 bpy.context.view_layer.objects.active=r;r.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for name,p in tailEdits:r.data.edit_bones[pre+name].tail=p
 for name,h,t,parent in defs:
  b=r.data.edit_bones.new(pre+name);b.head=h;b.tail=t;b.parent=r.data.edit_bones[pre+parent]
 bpy.ops.object.mode_set(mode='OBJECT');r.select_set(False)
 for name,p,pc,axis,wide,up,scale,skin in records:
  s=name[-1]
  def wristWeights(point):f=max(0,min(1,(Vector(point)-p).dot(axis)/.04+.5));return{'ForeArm_'+s:1-f,name:f}
  tube('G continuous wrist and palm skin bridge '+s,[tuple(p-axis*.04),tuple(p),tuple(pc)],[scale*.5,scale*.54,scale*.65],skin,name,24,4,wristWeights)
  if id=='jack-skellington':
   for f in range(4):node=next(d for d in defs if d[0]=='Digit_'+s+str(f)+'_0');tube('G separate skeletal metacarpal '+s+str(f),[tuple(p),tuple(node[1])],[scale*.12,scale*.10],skin,name,12,4)
  else:
   palm=orb('G tapered jointed palm '+s,tuple(pc),(scale,scale*.50,scale*.95),skin,name,32,20)
   for v in palm.data.vertices:d=v.co-pc;v.co=pc+wide*d.x+up*d.y+axis*d.z
   palm.data.update()
  for f in range(5):
   nodes=[d for d in defs if d[0].startswith('Digit_'+s+str(f)+'_')]
   for j,d in enumerate(nodes):
    rr=scale*(.155 if f<4 else .19)*(1-.11*j);tube('G real finger phalanx '+s+str(f)+str(j),[tuple(d[1]),tuple(d[2])],[rr,rr*.83],skin,d[0],12,3);orb('G rounded interphalangeal joint '+s+str(f)+str(j),tuple(d[1]),(rr*1.05,rr*.9,rr*1.1),skin,d[0],18,12)
   if id not in['jack-skellington','sally']:
    rgb=(.12,.10,.075)if id=='dobby'else tuple(min(.95,c*1.10+.025)for c in HUMANS[id][7]);nailmat=material(CTX['id']+'_nail_keratin',rgb,.55 if id=='dobby'else .36);point=nodes[-1][2]-axis*scale*.12+up*scale*.14;nail=orb('G individual fingernail '+s+str(f),tuple(point),(scale*.10,scale*.04,scale*.15),nailmat,nodes[-1][0],16,10)
    for v in nail.data.vertices:d=v.co-point;v.co=point+wide*d.x+up*d.y+axis*d.z
    nail.data.update()
 for track in r.animation_data.nla_tracks:
  for strip in track.strips:
   action=strip.action;r.animation_data.action=action
   if action.slots:
    try:r.animation_data.action_slot=action.slots[0]
    except Exception:pass
   start,end=action.frame_range
   for frame in range(int(start),int(end)+1,3):
    phase=(frame-start)/max(1,end-start);env=math.sin(phase*math.pi)**2
    for joint in CTX.get('newLimbJoints',[]):
     pb=r.pose.bones[pre+joint];pb.rotation_mode='XYZ';sign=1 if joint.endswith('L')else-1;wave=math.sin(phase*TAU)*sign;v=(.32*env if 'greet'in track.name else .055+.035*wave)if joint.startswith('ForeArm')else(.24*max(0,-wave)if any(k in track.name for k in['walk','parade'])else .02*env);pb.rotation_euler=(v,0,0);pb.keyframe_insert(data_path='rotation_euler',frame=frame,group='G articulated elbows and knees')
    for d in defs:
     if not d[0].startswith('Digit_'):continue
     pb=r.pose.bones[pre+d[0]];pb.rotation_mode='XYZ';pb.rotation_euler=(.035+.09*env if 'greet'in track.name else .05+.015*math.sin(phase*TAU),0,0);pb.keyframe_insert(data_path='rotation_euler',frame=frame,group='G articulated digits')
 r.animation_data.action=None
 for p in r.pose.bones:p.matrix_basis=Matrix.Identity(4)
 if defs:DELTA[-1]['changes'].append('Five jointed digits per hand with three phalanges, opposed thumb, knuckles and nails; native finger recovery added to all four retained body performances.')
def tailored_costume():
 id=CTX['id'];r=CTX['rig'];pre=CTX['prefix'];neck=r.data.bones[pre+'Head'].head_local.z;spine=r.data.bones.get(pre+'Spine');z0=spine.head_local.z if spine else neck*.55;h=neck-z0
 if id in ACADEMY_MOVIE:
  cloth=material(id+'_woven_costume_detail',(.018,.025,.029)if id not in['dumbledore','mcgonagall','peeves']else(.055,.042,.068),.84);lining=material(id+'_cut_lining',(.12,.045,.035)if id in['harry','hermione','ron']else(.025,.055,.041),.73)
  for s in[-1,1]:
   panel('G separate bias-cut robe facing '+str(s),[(s*.030,.103,neck-.02),(s*.077,.119,neck-.11),(s*.051,.112,z0+.04),(s*.024,.109,z0+.045)],lining,'Spine',.005);tube('G folded stand collar '+str(s),[(s*.012,.053,neck+.005),(s*.050,.050,neck-.008),(s*.075,.022,neck-.035)],[.008,.010,.006],cloth,'Spine',12,4)
  for k in range(7):orb('G sewn fabric button '+str(k),(0,.119,neck-.11-k*h/8),(.0045,.0028,.0045),cloth,'Spine',18,10)
  for s in['L','R']:
   b=r.data.bones.get(pre+'ForeArm_'+s)
   if b:p=b.tail_local;circle('G turned sleeve cuff '+s,(p.x,p.y+.015,p.z+.02),.033,.015,lining,'ForeArm_'+s,.004)
  DELTA[-1]['changes'].append('Individual robe facings, real lining thickness, collar, fastenings and cuffs at movie-human scale.')
 else:
  candidates=[o for o in objects()if any(k in o.name.lower()for k in['dress','hoodie','jacket','tunic','coat','robe','huipil','raincoat'])and len(o.data.polygons)>50]
  if candidates:
   garment=max(candidates,key=lambda o:len(o.data.polygons));tree=BVHTree.FromObject(garment,bpy.context.evaluated_depsgraph_get());thread=material(id+'_garment_stitch',(.21,.16,.11),.88)
   for side in[-1,1]:
    hits=[]
    for k in range(24):
     z=z0+h*(.12+.70*k/23);hit,_,_,_=tree.ray_cast(Vector((side*.070,2,z)),Vector((0,-1,0)),4)
     if hit:hits.append(tuple(hit+Vector((0,.0025,0))))
    if len(hits)>3:tube('G actual fitted panel seam '+str(side),hits,.0014,thread,'Spine',8,1)
   DELTA[-1]['changes'].append('Construction seams follow actual garment surface; original printed fabric UV retained.')
def sculpt_relief(name,obj,amplitude=.004,frequency=12):
 for v in obj.data.vertices:
  p=v.co;v.co+=v.normal*(amplitude*math.sin(p.z*frequency*2+math.sin(p.x*frequency))*math.cos(p.x*frequency+p.y*frequency*.6))
 obj.data.update();DELTA[-1]['retargetedVertices']+=len(obj.data.vertices)
def ribbon_lock(name,points,width,mat,bone='Head',weight=None):
 pp=[Vector(p)for p in points];verts=[];faces=[];cross=8
 for i,p in enumerate(pp):
  tangent=(pp[min(i+1,len(pp)-1)]-pp[max(0,i-1)]).normalized();side=tangent.cross(Vector((0,1,0)))
  if side.length<.01:side=Vector((1,0,0))
  side.normalize();thickness=tangent.cross(side).normalized();w=width*max(.025,math.sin((i+.45)/(len(pp)+.1)*math.pi))
  for k in range(cross):q=k/cross*TAU;verts.append(tuple(p+side*(w*math.cos(q))+thickness*(w*.22*math.sin(q))))
 for i in range(len(pp)-1):
  for k in range(cross):a=i*cross+k;b=i*cross+(k+1)%cross;faces.append((a,b,b+cross,a+cross))
 mesh(name,verts,faces,mat,bone,weight=weight)
HAIR_STYLES={
 'sally':('centre-part-long',(.17,.042,.020),.55,.88),
 'miguel':('swept-short',(.019,.014,.010),.035,.64),
 'natsume':('soft-anime-short',(.34,.25,.14),.060,.76),
 'natori':('swept-short',(.27,.15,.055),.045,.69),
 'nie-xiaoqian':('high-bun-long',(.012,.011,.015),.56,.61),
 'ning-caichen':('swept-short',(.018,.014,.011),.045,.76),
 'yan-chixia':('centre-part-long',(.025,.018,.012),.28,.86),
 'tree-granny':('high-bun-long',(.019,.013,.011),.48,.67),
 'jiu-shu':('upright-short',(.065,.060,.049),.025,.75),
 'qiusheng':('swept-short',(.015,.012,.010),.040,.67),
 'wencai':('rounded-crop',(.021,.016,.012),.055,.77),
 'ma-xiaoling':('dense-wavy-long',(.17,.075,.032),.53,.66),
 'kuang-tianyou':('swept-short',(.012,.012,.011),.045,.64),
 'harry':('messy-short',(.015,.013,.012),.040,.72),
 'hermione':('dense-wavy-long',(.13,.064,.024),.43,.80),
 'ron':('shaggy-medium',(.29,.082,.019),.13,.73),
 'dumbledore':('centre-part-long',(.48,.49,.46),.37,.77),
 'mcgonagall':('back-bun',(.16,.17,.16),.060,.76),
 'snape':('centre-part-long',(.012,.013,.012),.26,.48),
 'luna':('wavy-long',(.48,.35,.16),.44,.73),
 'nearly-headless-nick':('curled-medium',(.43,.46,.45),.21,.77),
 'peeves':('shaggy-medium',(.30,.11,.025),.10,.78),
 'mama-coco':('back-bun',(.36,.37,.34),.050,.86),
 'coraline':('asymmetric-bob',(.012,.070,.22),.17,.69),
 'other-mother':('sharp-bob',(.012,.011,.015),.18,.62),
 'wybie':('coiled-short',(.020,.017,.012),.070,.81),
 'kitaro':('one-eye-fringe',(.20,.070,.035),.13,.77),
 'neko-musume':('high-bun-long',(.17,.035,.15),.17,.76),
}
def continuous_hair():
 id=CTX['id'];center,a,b,c,fy,skin=CTX['face']
 for o in list(objects()):
  low=o.name.lower()
  hairSurface=any(k in low for k in['hair','scalp','fringe','forelock','bangs','occipital','temple curl','back curl'])or any('hair'in m.name.lower()for m in o.data.materials if m)
  if hairSurface and not any(k in low for k in['clip','ornament','pin','beard','moustache','braid','bow','band','hat','topknot','updo','bun']):remove(o)
 if id in['dobby','nezumi-otoko']:return
 style,rgb,length,rough=HAIR_STYLES[id];hair=material(id+'_continuous_flowing_hair',rgb,rough);verts=[];faces=[];uv=[];cols=128;rows=42
 centrepart='centre-part'in style or style=='high-bun-long'
 for i in range(rows+1):
  for k in range(cols):
   q=k/cols*TAU;front=math.sin(q)>.05
   if front:
    limit=(.58+.68*abs(math.cos(q)))if centrepart else(1.04+.13*math.cos(q)+.025*math.sin(q*13))
    if style=='asymmetric-bob':limit=1.14+.26*math.cos(q)
    if style=='rounded-crop':limit=1.20+.045*math.cos(q*3)
    if style=='back-bun':limit=.70+.42*abs(math.cos(q))
    if style=='one-eye-fringe'and math.cos(q)>-.08:limit=1.88+.08*math.cos(q*3)
   else:limit=2.20
   t=.0001+(limit-.0001)*i/rows;micro=.0007*math.sin(q*29+t*2)
   if style in['messy-short','coiled-short','upright-short']:micro+=.0025*math.sin(q*9+t*9)*math.sin(t*2)
   x=(a*1.017+micro)*math.sin(t)*math.cos(q);y=center.y+(b*1.021+micro)*math.sin(t)*math.sin(q);z=center.z+(c*1.019+micro)*math.cos(t);verts.append((x,y,z));uv.append((k/cols,i/rows))
 for i in range(rows):
  for k in range(cols):p=i*cols+k;n=i*cols+(k+1)%cols;faces.append((p,n,n+cols,p+cols))
 scalp=mesh('G close-fitting '+style+' scalp and natural part',verts,faces,hair,'Head',uv)
 # One continuous thick curtain connects crown, back and temples. Surface
 # direction is millimetre relief; no open row of parallel hair cylinders.
 if length>.095:
  verts=[];faces=[];uv=[];nr=56;nc=112;start=math.pi-.40;span=math.pi+.80
  for i in range(nr+1):
   t=i/nr;z=center.z+c*.66-t*(length+c*.66);bulge=1.02+.11*math.sin(t*math.pi)
   for k in range(nc+1):
    q=start+span*k/nc;wave=.0014*math.sin(q*23+z*8)
    if 'wavy'in style or'curled'in style:wave+=.006*math.sin(q*8+t*22)
    join=.73+.35*math.sin(min(1,t*4)*math.pi/2);rx=a*bulge*join*(1.15 if style=='dense-wavy-long'else 1);ry=b*(1.05-.10*t)*join;x=(rx+wave)*math.cos(q);y=center.y-.015*t+(ry+wave)*math.sin(q);zz=z+.005*math.sin(q*5+t*2)*(t*t);verts.append((x,y,zz));uv.append((k/nc,t))
  for i in range(nr):
   for k in range(nc):p=i*(nc+1)+k;faces.append((p,p+1,p+nc+2,p+nc+1))
  mass=mesh('G single continuous '+style+' back and temple hair volume',verts,faces,hair,'Head',uv);mod=mass.modifiers.new('Actual full hair mass edge thickness','SOLIDIFY');mod.thickness=.012;mod.offset=-.5;bpy.context.view_layer.objects.active=mass;bpy.ops.object.modifier_move_up(modifier=mod.name);bpy.ops.object.modifier_apply(modifier=mod.name)
  bpy.context.view_layer.update();hairTree=BVHTree.FromObject(mass,bpy.context.evaluated_depsgraph_get())
  for k in range(5):
   q=start+.15+(span-.30)*(k+.5)/5;pts=[]
   for j in range(10):
    t=j/9;zz=center.z+c*.45-t*(length+c*.45);p=Vector((a*(1.055+.06*math.sin(t*math.pi))*math.cos(q),center.y-.015*t+b*(1.075-.10*t)*math.sin(q),zz));hit,normal,_,_=hairTree.find_nearest(p);pts.append(tuple(hit+normal*.0004)if hit is not None else tuple(p))
   ribbon_lock('G subtle attached surface hair flow '+str(k),pts,.0016,hair)
 if style in['high-bun-long','back-bun']:
  p=(0,center.y-b*.65,center.z+c*(.80 if style=='high-bun-long'else .15));orb('G continuous styled pinned bun',p,(a*.70,b*.70,c*.45),hair,'Head',48,30)
 DELTA[-1]['changes'].append('Hair rebuilt as close-fitting '+style+' scalp plus opaque continuous thick back/temple mass; only five attached surface-flow accents, no fence bars or coarse helmet slots.')
def mayor_faces():
 for o in list(objects()):
  if any(k in o.name.lower()for k in['double faced','happy eye','worried eye','two sided expression','pointed mayor nose']):remove(o)
 happy=material('mayor_happy_chalk_face',(.73,.68,.55),.79);worried=material('mayor_worried_ash_face',(.45,.52,.52),.84);ink=material('mayor_deep_expression',(.012,.014,.015),.76);tooth=material('mayor_individual_smile_teeth',(.77,.73,.62),.59)
 def front(x,z):
  u=max(0,min(1,(z-.87)/.41));rx=.26*(1-u)+.07*u;ry=.18*(1-u)+.07*u;base=ry*math.sqrt(max(.001,1-(x/rx)**2));return base+.065*math.exp(-(x/.025)**2-((z-1.075)/.047)**2)
 verts=[];faces=[];cols=160;rows=100
 for i in range(rows+1):
  z=.87+.41*i/rows;u=i/rows;rx=.26*(1-u)+.07*u;ry=.18*(1-u)+.07*u
  for k in range(cols):
   q=k/cols*TAU;x=rx*math.cos(q);y=ry*math.sin(q)
   if abs(math.sin(q))>.4:y=(1 if y>0 else-1)*front(x,z)
   verts.append((x,y,z))
 for i in range(rows):
  for k in range(cols):
   a=i*cols+k;b=i*cols+(k+1)%cols;f=(a,b,b+cols,a+cols);p=sum((Vector(verts[j])for j in f),Vector())/4
   if any(((p.x-s*.085)/.039)**2+((p.z-1.095)/.049)**2<1 for s in[-1,1]):continue
   faces.append(f)
 head=mesh('G Mayor continuous two-sided conical facial sculpture',verts,faces,happy,'Head');head.data.materials.append(worried)
 for p in head.data.polygons:p.material_index=0 if p.center.y>=0 else 1
 for face in[-1,1]:
  for s in[-1,1]:
   vv=[(s*.085,face*(front(s*.085,1.095)-.018),1.095)];ff=[]
   for k in range(64):q=k/64*TAU;x=s*.085+.042*math.cos(q);z=1.095+.052*math.sin(q);vv.append((x,face*(front(x,z)-.001),z))
   for k in range(64):ff.append((0,1+k,1+(k+1)%64))
   mesh('G Mayor recessed '+('happy'if face==1 else'worried')+' orbit '+str(s),vv,ff,ink,'Head')
   pts=[(s*.085+.047*u,face*(front(s*.085+.047*u,1.16+.009*(1-u*u))+.001),1.16+.009*(1-u*u))for u in[-1,-.5,0,.5,1]];tube('G Mayor contrasting brow '+str(face)+str(s),pts,.0025,ink,'Head',8,3)
  pts=[]
  for k in range(41):x=-.16+k*.32/40;z=.955+.044*(x/.16)**2 if face==1 else 1.025-.034*(x/.16)**2;pts.append((x,face*(front(x,z)+.002),z))
  tube('G Mayor shaped expression incision '+str(face),pts,.0045,ink,'Head',10,1)
  if face==1:
   for k in range(9):x=(k-4)*.028;z=.963+.035*(x/.15)**2;box('G Mayor individual happy grin tooth '+str(k),(x,front(x,z)+.002,z),(.022,.009,.018),tooth,'Head',.003)
 DELTA[-1]['changes'].append('Mayor rebuilt conical head with integrated pointed nose and two material-distinct sculpted expressions, recessed eye cavities, contrasting brows and individual grin teeth; original rotating head animation, stovepipe and megaphone kept.')
def unique_details():
 id=CTX['id'];pre=CTX['prefix'];r=CTX['rig'];h=CTX['row']['height'];ink=material('g_crease_ink',(.018,.019,.022),.77)
 if id=='jack-skellington':
  for o in list(objects()):
   if any(k in o.name.lower()for k in['pumpkin-king skull','g raised cheek','g carved smile']):remove(o)
  ivory=material('jack_aged_bone_edges',(.75,.70,.54),.57)
  verts=[];faces=[];cols=336;rows=216;centre=Vector((0,0,2.09));rx,ry,rz=.195,.158,.19
  def skin_y(x,z):return ry*math.sqrt(max(.00001,1-(x/rx)**2-((z-centre.z)/rz)**2))
  for i in range(rows+1):
   t=.0001+(math.pi-.0002)*i/rows
   for j in range(cols):q=j/cols*TAU;verts.append((rx*math.sin(t)*math.cos(q),ry*math.sin(t)*math.sin(q),centre.z+rz*math.cos(t)))
  def inhole(p):
   x,y,z=p
   return y>0 and (any(((x-s*.074)/.061)**2+((z-2.123)/.071)**2<1 for s in[-1,1])or any(((x-s*.020)/.009)**2+((z-2.045)/.014)**2<1 for s in[-1,1]))
  for i in range(rows):
   for j in range(cols):
    a=i*cols+j;b=i*cols+(j+1)%cols;f=(a,b,b+cols,a+cols)
    if not any(inhole(verts[k])for k in f):faces.append(f)
  mesh('G genuinely aperture-carved skull outer surface',verts,faces,ivory,'Head')
  for s in[-1,1]:
   for label,cx,cz,ex,ez in [('orbital',s*.074,2.123,.064,.074),('nasal',s*.020,2.045,.011,.016)]:
    vv=[(cx,skin_y(cx,cz)-.033,cz)];ff=[]
    for ring in range(1,9):
     f=ring/8
     for k in range(64):q=k/64*TAU;x=cx+ex*f*math.cos(q);z=cz+ez*f*math.sin(q);vv.append((x,skin_y(x,z)-.034*(1-f*f),z))
    for k in range(64):ff.append((0,1+k,1+(k+1)%64))
    for ring in range(7):
     for k in range(64):a=1+ring*64+k;b=1+ring*64+(k+1)%64;ff.append((a,b,b+64,a+64))
    mesh('G recessed '+label+' concave cavity '+str(s),vv,ff,ink,'Head')
    points=[]
    for k in range(65):q=k/64*TAU;x=cx+ex*math.cos(q);z=cz+ez*math.sin(q);points.append((x,skin_y(x,z)+.001,z))
    # Dense authored boundary and backing concavity avoid a raised glasses rim.
  pts=[]
  for k in range(49):x=-.15+k*.3/48;z=2.012+.035*(x/.15)**2;pts.append((x,skin_y(x,z)+.001,z))
  tube('G inset crescent mouth incision',pts,.0025,ink,'Head',8,1)
  for s in[-1,1]:
   for k in range(7):
    x=s*(.018+.018*k);z=2.012+.035*(x/.15)**2;tube('G inset carved smile stitch '+str(s)+str(k),[(x,skin_y(x,z-.007)+.001,z-.007),(x,skin_y(x,z+.007)+.001,z+.007)],.0016,ink,'Head',8,2)
  CTX['face']=(None,None,None,None,None,ivory);add_jointed_hands();CTX.pop('face',None)
  DELTA[-1]['changes'].append('Jack new outer skull with true orbital/nasal apertures and recessed concave cavities, inset mouth cuts and new jointed bone hands. F bulging black eye pieces removed.')
 elif id in HUMANS:
  center,a,b,c,fy,skin=CTX['face'];continuous_hair()
  if id=='kitaro':
   for o in list(objects()):
    if any(k in o.name for k in['G recessed sclera 1','G radial iris 1','G dark pupil 1','G anatomical eyelid margin 1','G sculpted tapered brow 1']):remove(o)
   DELTA[-1]['changes'].append('Kitaro separately round child head and asymmetric one-eye fringe; hidden eye geometry removed beneath his canonical chestnut fringe, visible left eye retained.')
  if id=='nezumi-otoko':
   for o in list(objects()):
    if any(k in o.name for k in['characteristic whiskers','little incisors','G modeled vermilion','G recessed oral aperture']):remove(o)
   ivory=material('nezumi_actual_incised_teeth',(.79,.77,.63),.55)
   for s in[-1,1]:
    for k in range(3):
     z=center.z-.03-k*.018;x=s*.097;tube('G Nezumi attached cheek whisker '+str(s)+str(k),[(x,fy(x,z)+.002,z),(s*.22,.17,z+.012),(s*.31,.16,z+.018)],[.0018,.0014,.0003],ink,'Head',8,5)
    z=center.z-.172;y=fy(s*.016,center.z-.145)+.006;box('G Nezumi individual lower incisor '+str(s),(s*.016,y,z),(.027,.014,.047),ivory,'Head',.004)
   points=[]
   for k in range(25):x=-.047+k*.094/24;z=center.z-.145+.013*(x/.047)**2;points.append((x,fy(x,z)+.002,z))
   tube('G Nezumi toothy toon grin',points,.0017,ink,'Head',8,1)
   mouth=bpy.data.objects.get(CTX['row']['mouthSocket'])
   if mouth:mouth.matrix_world=Matrix.Translation((0,fy(0,center.z-.145)+.004,center.z-.145))
   DELTA[-1]['changes'].append('Rat-man own elongated bare muzzle, high narrow eyes, six attached cheek whiskers, two modeled incisors and toothy grin; grey pointed cowl retained, no generic hairstyle.')
  if id=='sally':
   for o in list(objects()):
    if any(k in o.name for k in['G modeled vermilion','G recessed oral aperture']):remove(o)
   for side in[-1,1]:
    for k in range(8):
     t=k/7;x=(-.127+.067*t)if side==-1 else(.043+.064*t);zz=center.z+(-.024-.031*t if side==-1 else-.104+.053*t);yy=fy(x,zz)+.002;tube('G Sally original cheek stitch '+str(side)+str(k),[(x-.002,yy,zz-.004),(x+.002,yy+.001,zz+.004)],.0012,ink,'Head',8,1)
   red=material('sally_embroidery_smile',(.20,.055,.067),.83);points=[]
   for k in range(33):x=-.047+k*.094/32;z=center.z-.086+.015*(x/.047)**2;points.append((x,fy(x,z)+.002,z))
   tube('G Sally cloth-doll embroidered smile',points,[.0015+.0025*math.sin(k/32*math.pi)for k in range(33)],red,'Head',12,1)
   garment=next((o for o in objects()if'tapered patchwork dress volume'in o.name),None)
   if garment:
    top=max(v.co.z for v in garment.data.vertices);bm=bmesh.new();bm.from_mesh(garment.data);caps=[f for f in bm.faces if f.normal.z>.75 and all(v.co.z>top-.025 for v in f.verts)]
    if caps:bmesh.ops.delete(bm,geom=caps,context='FACES')
    bm.to_mesh(garment.data);bm.free();cloth=garment.data.materials[0];verts=[];faces=[];cols=96;nr=12
    edge=[v.co for v in garment.data.vertices if v.co.z>top-.003];outerX=max(abs(v.x)for v in edge);outerY=max(abs(v.y)for v in edge)
    for i in range(nr+1):
     t=i/nr;rx=.043*(1-t)+outerX*t;ry=.033*(1-t)+outerY*t
     for k in range(cols):q=k/cols*TAU;z=top+.013*(1-t)-.015*t*max(0,math.sin(q))+.003*math.sin(q*9)*(1-t)*math.sin(t*math.pi);verts.append((rx*math.cos(q),ry*math.sin(q),z))
    for i in range(nr):
     for k in range(cols):p=i*cols+k;n=i*cols+(k+1)%cols;faces.append((p,n,n+cols,p+cols))
    collar=mesh('G Sally fitted cloth shoulder and open neckline',verts,faces,cloth,'Spine');mod=collar.modifiers.new('Actual sewn cloth thickness','SOLIDIFY');mod.thickness=.005;bpy.context.view_layer.objects.active=collar;bpy.ops.object.modifier_move_up(modifier=mod.name);bpy.ops.object.modifier_apply(modifier=mod.name)
    points=[(.043*math.cos(k/64*TAU),.033*math.sin(k/64*TAU),top+.013)for k in range(65)];tube('G Sally folded boat-neck cloth binding',points,.0025,cloth,'Spine',8,1)
   DELTA[-1]['changes'].append('Sally separate rag-doll facial proportions, original cheek seams and embroidered crescent mouth; sewn open neckline with curved shoulder fabric replaces a flat closed collar cap.')
  if id=='harry':
   for o in list(objects()):
    if any(k in o.name.lower()for k in['spectacle','scar','glasses']):remove(o)
   for s in[-1,1]:circle('G movie-scale round spectacles '+str(s),(s*a*.40,center.y+b+.008,center.z+c*.15),.023,.023,ink,'Head',.0016)
   tube('G spectacle bridge',[(-.010,b+.010,center.z+.021),(0,b+.015,center.z+.024),(.010,b+.010,center.z+.021)],.0016,ink,'Head',8,2)
   scar=material('harry_subtle_healed_lightning_scar',(.32,.17,.11),.79);points=[]
   for x,z in[(.022,center.z+c*.56),(.013,center.z+c*.44),(.022,center.z+c*.46),(.012,center.z+c*.31)]:points.append((x,fy(x,z)+.0007,z))
   tube('G Harry actual healed lightning forehead scar',points,.00065,scar,'Head',8,2)
  if id=='other-mother':
   for o in list(objects()):
    if any(k in o.name for k in['G recessed sclera','G radial iris','G dark pupil']):remove(o)
   for s in[-1,1]:
    ex=s*a*.46;ez=center.z+c*.15;p=(ex,fy(ex,ez)+.004,ez);button=orb('G actual four-hole sewn button eye '+str(s),p,(.043,.008,.044),material('other_mother_real_black_button',(.014,.015,.018),.43),'Head',48,28);thread=material('other_mother_button_thread',(.25,.23,.18),.87)
    for dx,dz in[(-1,-1),(1,-1),(-1,1),(1,1)]:
     bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=.0027,depth=.05,location=(p[0]+dx*.010,p[1],p[2]+dz*.010),rotation=(math.pi/2,0,0));cutter=bpy.context.object;bpy.ops.object.transform_apply(location=False,rotation=True,scale=True);mod=button.modifiers.new('True sewn button perforation','BOOLEAN');mod.operation='DIFFERENCE';mod.solver='EXACT';mod.object=cutter;bpy.context.view_layer.objects.active=button;bpy.ops.object.modifier_move_up(modifier=mod.name);bpy.ops.object.modifier_apply(modifier=mod.name);bpy.data.objects.remove(cutter,do_unlink=True)
    button.vertex_groups[CTX['prefix']+'Head'].add(list(range(len(button.data.vertices))),1,'REPLACE')
    for k in[-1,1]:tube('G sewn crossed button thread '+str(s)+str(k),[(p[0]-.010,p[1]+.008,p[2]-.010*k),(p[0]+.010,p[1]+.008,p[2]+.010*k)],.0009,thread,'Head',6,1)
  if id=='mama-coco':
   for s in[-1,1]:
    for k in range(4):
     z=center.z-.063-k*.004;pts=[(s*(.035+.006*j),fy(s*(.035+.006*j),z-.003*j)+.001,z-.003*j)for j in range(5)];tube('G aged nasolabial cheek fold '+str(s)+str(k),pts,.001,skin,'Head',8,1)
  if id=='dobby':
   for o in list(objects()):
    if any(k in o.name.lower()for k in['hair','g real ear','g folded ear']):remove(o)
   for s in[-1,1]:
    verts=[];faces=[];n=32
    for i in range(n+1):
     u=i/n;x=s*(.115+.24*u);zmid=center.z+.005+.056*u;half=.068*(1-u)**.65
     for j in range(13):
      v=j/12*2-1;verts.append((x,.006-.043*math.sin(u*math.pi)*math.sin(j/12*math.pi),zmid+half*v))
    for i in range(n):
     for j in range(12):k=i*13+j;faces.append((k,k+1,k+14,k+13))
    ear=mesh('G Dobby truly concave tapering ear '+str(s),verts,faces,skin,'Head');mod=ear.modifiers.new('Skin membrane edge thickness','SOLIDIFY');mod.thickness=.007;bpy.context.view_layer.objects.active=ear;bpy.ops.object.modifier_move_up(modifier=mod.name);bpy.ops.object.modifier_apply(modifier=mod.name)
    for side in[-1,1]:
     pts=[(s*(.115+.24*u),.009,center.z+.005+.056*u+side*.068*(1-u)**.65)for u in[k/24 for k in range(25)]];tube('G Dobby rolled ear cartilage '+str(s)+str(side),pts,.005,skin,'Head',10,1)
   DELTA[-1]['changes'].append('Dobby film-like long downturned nasal planes, large concave tapered ear membranes and rolled cartilage, large wrinkled elf face; not treated as a regular human head.')
 elif id in['zero','ittan-momen']:
  for o in objects():
   if any(k in o.name.lower()for k in['cloth','body','sheet','ribbon']):sculpt_relief('cloth',o,.003 if id=='zero'else .006,18)
  cloth=material(id+'_thin_woven_fold',(.68,.70,.65),.83)
  if id=='zero':
   for k in range(8):
    q=k/8*TAU;tube('G flowing spectral cloth edge '+str(k),[(.12*math.cos(q),-.10,.32),(.18*math.cos(q),-.31,.20),(.12*math.cos(q),-.54,.10)],[.003,.004,.001],cloth,'Spine',8,4)
  else:
   for side in[-1,1]:tube('G rolled cotton selvedge '+str(side),[(side*.145,.01,.25),(side*.16,.015,.65),(side*.15,.01,1.05)],.004,cloth,'Spine',10,6)
  DELTA[-1]['changes'].append('Spectral/cotton cloth geometry folds and rolled edges; native non-humanoid trailing motion retained.')
 elif id=='oogie-boogie':
  sack=material('oogie_actual_burlap_seam',(.19,.115,.035),.96)
  for o in objects():
   if any(k in o.name.lower()for k in['body','sack','head']):sculpt_relief('burlap',o,.007,47)
  for k in range(24):
   z=.32+k*.065;tube('G hand-laced belly sack seam '+str(k),[(-.012,.35,z-.012),(.016,.355,z+.012)],.004,sack,'Spine',8,2)
  DELTA[-1]['changes'].append('Burlap geometry relief and individually laced coarse seam on asymmetrical Oogie sack body.')
 elif id in['halloween-mayor','hector','imelda','ernesto']:
  bone=material(id+'_bone_plane_detail',(.66,.58,.41),.64)
  for o in objects():
   if any(k in o.name.lower()for k in['skull','bone','jaw']):sculpt_relief('bone',o,.0025,22)
  if id!='halloween-mayor':
   socket=bpy.data.objects[CTX['row']['headSocket']].matrix_world.translation.copy();skulls=[o for o in objects()if any(k in o.name.lower()for k in['sugar-skull cranium','musician skull'])];cranium=max(skulls,key=lambda o:len(o.data.vertices))if skulls else None;tree=BVHTree.FromObject(cranium,bpy.context.evaluated_depsgraph_get())if cranium else None
   for s in[-1,1]:
    pts=[]
    for x,z in[(s*.035,socket.z-.02),(s*.08,socket.z-.047),(s*.085,socket.z-.077)]:
     hit=tree.ray_cast(Vector((x,1,z)),Vector((0,-1,0)),2)[0]if tree else None
     if hit is None and tree:hit=tree.find_nearest(Vector((x,.14,z)))[0]
     if hit is not None:pts.append((hit.x,hit.y+.002,hit.z))
    if len(pts)>2:tube('G actual fitted cheek ridge '+str(s),pts,[.002,.004,.001],bone,'Head',10,4)
  else:mayor_faces();tube('G actual coat centre seam',[(0,.151,.40),(0,.153,.68),(0,.14,.92)],.003,bone,'Spine',10,5)
  DELTA[-1]['changes'].append('Skeleton-specific skull/cheek planes or Mayor tailored seam; original separate identities/props/body retained.')
 elif id=='medama-oyaji':
  iris=material('oyaji_radial_iris_sculpt',(.30,.045,.05),.34)
  for k in range(60):
   q=k/60*TAU;points=[]
   for j in range(7):rr=.034+j*.024/6;angle=q+.012*j/6;points.append((rr*math.cos(angle),.108+.018*math.sqrt(max(0,1-(rr/.060)**2))+.0005,.350+rr*math.sin(angle)))
   tube('G actual surface iris stromal fibre '+str(k),points,.00045,iris,'Head',6,1)
  DELTA[-1]['changes'].append('Spherical eye-father individual radial iris fibres; tiny body and teacup retained.')
 elif id=='nurikabe':
  stone=material('nurikabe_actual_mineral_surface',(.36,.40,.35),.96);body=None
  for o in objects():
   if'sculpted rounded broad stone wall volume'in o.name:body=o;sculpt_relief('stone',o,.006,9);o.data.materials[0]=stone
  if body:
   tree=BVHTree.FromObject(body,bpy.context.evaluated_depsgraph_get());moss=material('nurikabe_sparse_moss_growth',(.075,.13,.055),.99)
   for k,(x,z)in enumerate([(-.62,.48),(.52,.37),(-.59,1.89)]):
    hit,normal,_,_=tree.ray_cast(Vector((x,1,z)),Vector((0,-1,0)),2)
    if hit is not None:orb('G fitted soft stone moss cluster '+str(k),tuple(hit+normal*.001),(.027,.005,.018),moss,'Spine',24,16)
  DELTA[-1]['changes'].append('Wall-spirit true mineral relief, ray-derived surface AO and three fitted low moss growths; no floating wire mortar bars, broad original wall silhouette retained.')
 elif id in['kitaro','nezumi-otoko','neko-musume']:
  for o in objects():
   if any(k in o.name.lower()for k in['face','head','cheek','nose']):sculpt_relief('anime planes',o,.002,13)
  cloth=material(id+'_tailored_edge',(.13,.09,.045),.89)
  for s in[-1,1]:
   z=.82 if id=='kitaro'else 1.1;tube('G shaped costume collar '+str(s),[(0,.13,z+.1),(s*.10,.14,z),(s*.19,.08,z+.06)],[.006,.009,.005],cloth,'Spine',12,5)
  if id=='kitaro':
   straw=material('kitaro_geta_straw',(.32,.20,.06),.89)
   for s in[-1,1]:
    for k in range(7):tube('G woven sandal rib '+str(s)+str(k),[(s*.10-.026+k*.008,.02,.06),(s*.10-.026+k*.008,.13,.06)],.0018,straw,'Leg_L'if s==1 else'Leg_R',6,1)
  DELTA[-1]['changes'].append('Specific anime face planes and costume construction; Kitaro woven geta, original one-eye hair/rat cowl/cat-girl shapes preserved.')
 elif id in['misuzu','hiiragi']:
  for o in objects():
   if any(k in o.name.lower()for k in['mask','face','head','muzzle']):sculpt_relief('carved mask',o,.004,17)
  binding=material(id+'_ritual_edge',(.42,.30,.17),.84)
  for k in range(6):
   x=(k-2.5)*.035;tube('G layered ritual binding '+str(k),[(x,-.07,h*.70),(x+.01,-.075,h*.78),(x+.006,-.05,h*.86)],.003,binding,'Head',10,4)
  DELTA[-1]['changes'].append('Horse-spirit/one-eyed masked-spirit relief and layered ritual bindings; own scale and native motion retained.')
 elif id=='dobby':
  elf=material('dobby_film_skin_folds',(.42,.28,.17),.70)
  for o in objects():
   if any(k in o.name.lower()for k in['skin','head','nose','ear']):sculpt_relief('elf anatomy',o,.002,22)
  for s in[-1,1]:
   tube('G folded elf outer pinna '+str(s),[(s*.14,.02,.96),(s*.35,.005,.98),(s*.28,.035,.87),(s*.15,.045,.86)],[.010,.006,.008,.008],elf,'Head',14,5)
   for k in range(4):tube('G worried orbital skin fold '+str(s)+str(k),[(s*.035,.12,.94+k*.006),(s*.075,.128,.951+k*.006),(s*.11,.10,.94+k*.006)],.0018,elf,'Head',8,4)
  DELTA[-1]['changes'].append('Elf concave rolled ear folds, worried orbital skin and continuous nose/head relief; deliberately large film-elf head preserved.')
 elif id=='dementor':
  black=material('dementor_coarse_cowl',(.009,.012,.014),.97)
  for o in objects():
   if any(k in o.name.lower()for k in['robe','cowl','hood']):sculpt_relief('cowl',o,.009,19)
  for k in range(18):
   q=k/18*TAU;x=.27*math.cos(q);y=.18*math.sin(q);ribbon_lock('G draped worn cloak fold '+str(k),[(x*.6,y*.6,1.9),(x,y,1.3),(x*1.15,y*1.1,.65),(x*.9,y*.8,.26)],.017,black,'Spine')
  DELTA[-1]['changes'].append('Full-volume layered cowl and draped cloak folds; genuine deep hood aperture retained, no gore.')
 elif id in['hedwig','fawkes','buckbeak']:
  feather=material(id+'_barb_feathers',(.64,.65,.58)if id!='fawkes'else(.52,.075,.014),.83)
  for o in objects():
   if any(k in o.name.lower()for k in['breast','head','body','neck']):sculpt_relief('avian',o,.003,32)
  for k in range(48):
   q=k/12*TAU;z=h*(.35+.105*(k//12));rx=h*(.17 if id!='buckbeak'else .14);y=h*.13*math.sin(q);x=rx*math.cos(q);ribbon_lock('G overlapping contour feather '+str(k),[(x*.85,y*.85,z+.035),(x,y,z),(x*.92,y*.93,z-.055)],h*.018,feather,'Spine')
  DELTA[-1]['changes'].append('Overlapping contour feather geometry and avian breast/head sculpt; species wings/tail/claws and native flight bones retained.')
 elif id=='mandrake':
  bark=material('mandrake_root_cork',(.23,.12,.05),.96)
  for o in objects():
   if any(k in o.name.lower()for k in['root','face']):sculpt_relief('root',o,.004,35)
  for s in[-1,1]:
   for k in range(8):
    x=s*(.025+k*.009);tube('G tapered root tendril '+str(s)+str(k),[(x,.04,.32),(x*1.2,.05,.21),(x*1.3,.06,.15-.006*k)],[.004,.002,.0004],bark,'Spine',8,4)
  DELTA[-1]['changes'].append('Root-baby cork relief and individual tapered rootlets; original leaf crown/pot retained.')
 elif id in['dante','pepita','coraline-cat']:
  fur=material(id+'_species_detail',(.16,.15,.15)if id=='dante'else(.035,.042,.046)if id=='coraline-cat'else(.10,.26,.085),.81)
  for o in objects():
   if any(k in o.name.lower()for k in['body','muzzle','skin','head','breast']):sculpt_relief('species anatomy',o,.002 if id!='pepita'else.004,23)
  if id=='dante':
   for s in[-1,1]:
    for k in range(5):tube('G hairless xolo skin fold '+str(s)+str(k),[(s*.014,.37,.64+k*.008),(s*.037,.35,.65+k*.008),(s*.060,.30,.64+k*.008)],.0014,fur,'Head',8,4)
  else:
   for k in range(45):
    q=k/15*TAU;z=h*(.48+.03*(k//15));x=h*.14*math.cos(q);y=h*.12*math.sin(q);ribbon_lock('G short fur silhouette tuft '+str(k),[(x*.95,y*.95,z+.015),(x,y,z),(x*1.03,y*1.03,z-.023)],h*.006,fur,'Spine')
   for s in[-1,1]:
    for k in range(4):tube('G curved physical whisker '+str(s)+str(k),[(s*.05,.23,h*.79),(s*.12,.26,h*.80+.009*k),(s*.18,.23,h*.81+.013*k)],[.0008,.0005,.0001],fur,'Head',6,4)
  DELTA[-1]['changes'].append('Species muzzle/skin/fur geometry: hairless Xolo folds differ from cat/alebrije tuft geometry; quadruped anatomy retained.')
 elif id in['jogo','hanami','dagon','rika']:
  for o in objects():
   if any(k in o.name.lower()for k in['head','trunk','chest','crown','arm','body']):sculpt_relief('curse anatomy',o,.004 if id!='hanami'else.006,17)
  if id=='jogo':
   stone=material('jogo_volcanic_crust',(.15,.12,.09),.93)
   for k in range(18):
    q=k/18*TAU;ribbon_lock('G volcanic crust plate '+str(k),[(.13*math.cos(q),.10*math.sin(q),1.36),(.14*math.cos(q),.105*math.sin(q),1.45),(.11*math.cos(q),.08*math.sin(q),1.48)],.010,stone,'Head')
  elif id=='hanami':
   bark=material('hanami_woody_tendons',(.20,.18,.12),.91)
   for s in[-1,1]:
    for k in range(7):tube('G raised tree tendon '+str(s)+str(k),[(s*(.035+k*.018),.21,1.05),(s*(.08+k*.017),.24,1.42),(s*(.09+k*.012),.19,1.72)],[.002,.005,.001],bark,'Spine',10,5)
  elif id=='dagon':
   coral=material('dagon_marine_skin_ridge',(.39,.045,.025),.65)
   for k in range(6):
    x=(k-2.5)*.078;tube('G longitudinal feeler ridge '+str(k),[(x,.28,1.18),(x*1.1,.406,.93),(x*1.1,.435,.65)],[.003,.005,.0015],coral,'Feel'+str(k),10,5)
  else:
   skin=material('rika_tendon_volume',(.48,.47,.56),.72)
   for s in[-1,1]:
    for k in range(4):tube('G continuous thorax tendon '+str(s)+str(k),[(s*.035,.235,1.21+k*.12),(s*.18,.267,1.24+k*.12),(s*.33,.21,1.31+k*.12)],[.006,.014,.004],skin,'Spine',12,6)
  DELTA[-1]['changes'].append('Distinct curse geometry: volcano crust / tree tendons / marine feeler ridges / protective spirit thorax; nonhuman body/swim/float preserved.')
 else:raise RuntimeError('Missing actual G identity recipe: '+id)

def vertex_ao():
 obs=objects();allv=[];allf=[]
 for o in obs:
  offset=len(allv);allv.extend([o.matrix_world@v.co for v in o.data.vertices]);allf.extend([tuple(offset+i for i in p.vertices)for p in o.data.polygons])
 tree=BVHTree.FromPolygons(allv,allf,all_triangles=False,epsilon=.0002)
 for o in obs:
  if not any(m and m.name.startswith('DETAIL_G_')for m in o.data.materials):continue
  attr=o.data.color_attributes.get('G_Geometric_AO')or o.data.color_attributes.new(name='G_Geometric_AO',type='FLOAT_COLOR',domain='CORNER');cache={}
  for v in o.data.vertices:
   p=o.matrix_world@v.co;n=(o.matrix_world.to_3x3()@v.normal).normalized();t=n.cross(Vector((0,0,1)))
   if t.length<.05:t=n.cross(Vector((1,0,0)))
   t.normalize();b=n.cross(t);occl=0
   for q in range(5):
    theta=q*2.399;d=(n*.72+t*math.cos(theta)*.69+b*math.sin(theta)*.69).normalized();hit,_,_,dist=tree.ray_cast(p+n*.0015,d,.12)
    if hit is not None:occl+=(1-dist/.12)
   cache[v.index]=max(.68,1-.065*occl)
  for loop in o.data.loops:a=cache[loop.vertex_index];attr.data[loop.index].color=(a,a,a,1)
 DELTA[-1]['changes'].append('Ray-derived corner AO COLOR_0 on new surface geometry; retained F fabric PBR and original UVs preserved.')
def bounds(root):
 points=[o.matrix_world@v.co for o in root.children_recursive if o.type=='MESH'for v in o.data.vertices];return [min(p[i]for p in points)for i in range(3)],[max(p[i]for p in points)for i in range(3)]
def build():
 TARGET.mkdir(parents=True,exist_ok=True);(TARGET/'textures').mkdir(exist_ok=True)
 if (TARGET/'editable.blend').exists():raise RuntimeError('Preserve source; use a new revision.')
 assignments=json.loads((OUT/'assignment.json').read_text(encoding='utf8'))['characters'];rows=[q['sourceDefinition']for q in assignments if q['family']==args.family];assert rows,'Unknown family';bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0;roots=[];metadata=[]
 for row in rows:ACTIVE_ROOTS.setdefault(str(ROOT/row['art']['source']),set()).add(row['characterRoot'])
 for row in rows:
  root=append_character(row);roots.append(root);before=set(o.name for o in objects())
  if row['id']in MOVIE_HUMANS:retarget_human(MOVIE_HUMANS[row['id']]or CTX['rig'].data.bones[CTX['prefix']+'Head'].head_local.z)
  if row['id']in HUMANS:split_limbs();rebuild_continuous_limbs();sculpt_face();add_jointed_hands();tailored_costume()
  unique_details();bpy.context.view_layer.update();vertex_ao();DELTA[-1]['newParts']=[o.name for o in objects()if o.name not in before];lo,hi=bounds(root);radius=max(math.hypot(p[0],p[1])for o in objects()for p in[o.matrix_world@v.co for v in o.data.vertices]);data={k:row[k]for k in['id','name','source','region','locomotion','characterRoot','rig','clips','matchingFeatures','headSocket','mouthSocket']if k in row}
  hand=empty(root.name+'_RIGHT_HAND_SOCKET');hand.parent=CTX['rig'];hand.parent_type='BONE';hand.parent_bone=CTX['prefix']+('Hand_R'if CTX['prefix']+'Hand_R'in CTX['rig'].data.bones else'ForeArm_R'if CTX['prefix']+'ForeArm_R'in CTX['rig'].data.bones else'Arm_R'if CTX['prefix']+'Arm_R'in CTX['rig'].data.bones else'Spine');hand.matrix_world=Matrix.Translation(CTX['rig'].data.bones[hand.parent_bone].tail_local)
  data.update(height=hi[2]-lo[2],radius=radius,boundsNative={'min':lo,'max':hi},forwardAxis='-Z',upAxis='Y',rightHandSocket=hand.name,referenceImages=row.get('referenceImages',[]),fSource=DELTA[-1]['fSource'],fSourceSha256=DELTA[-1]['fSourceSha256'],actualSourceModeled=True,visualReviewed=False,userApproved=False,modelChanges=DELTA[-1]['changes'],remaining=DELTA[-1]['remaining'])
  if row['id']in HUMANS:
   center,a,b,c,_,_=CTX['face'];data['faceProfile']={'centerNative':list(center),'halfExtentsNative':[a,b,c],'styleClass':'movie-person'if row['id']in MOVIE_HUMANS else'original-animation-or-puppet','originalLikenessAccepted':False}
  metadata.append(data)
  for t in CTX['rig'].animation_data.nla_tracks:t.mute=False
  CTX.pop('face',None);print('G_REAL_GEOMETRY',row['id'],len(DELTA[-1]['newParts']),flush=True)
 for o in list(bpy.data.objects):
  if o.type=='MESH'and not len(o.data.vertices):bpy.data.objects.remove(o,do_unlink=True)
 bpy.ops.outliner.orphans_purge(do_recursive=True)
 files=[];usedimages={n.image for o in bpy.context.scene.objects if o.type=='MESH'for m in o.data.materials if m and m.use_nodes for n in m.node_tree.nodes if n.type=='TEX_IMAGE'and n.image}
 for im in usedimages:
  if im.type!='IMAGE'or not im.has_data:continue
  path=TARGET/'textures'/(re.sub(r'[^a-zA-Z0-9_.-]','_',im.name)+'.png')
  try:im.filepath_raw=str(path);im.file_format='PNG';im.save();im.pack();files.append(path.relative_to(ROOT).as_posix())
  except Exception as e:print('IMAGE_PACK_NOTE',im.name,str(e),flush=True)
 scene=bpy.context.scene;scene.render.fps=FPS;scene.frame_set(0)
 for r in roots:next(o for o in r.children_recursive if o.type=='ARMATURE').animation_data.action=None
 source=TARGET/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));merge_runtime(roots);stage=TARGET/'staging';stage.mkdir(exist_ok=True);glb=stage/'characters.glb';bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_cameras=False,export_lights=False)
 import struct
 raw=glb.read_bytes();ln=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+ln]);tri=sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes']for p in m['primitives']);assetid='parade-cast-g-'+args.family+'-'+args.revision
 layout={'schemaVersion':2,'id':assetid,'asset':{'id':assetid,'runtime':glb.relative_to(ROOT).as_posix()},'source':source.relative_to(ROOT).as_posix(),'sourceSha256':sha(source),'runtime':glb.relative_to(ROOT).as_posix(),'runtimeSha256':sha(glb),'characterAssetIds':{q['id']:assetid for q in metadata},'characters':metadata,'pbrImages':files,'triangles':tri,'animations':len(g.get('animations',[])),'userApproved':False,'runtimeIntegrated':False,'available':False,'reviewStatus':'Actual independent geometry exported; source visual review pending. Original-work fidelity not accepted.','remaining':['Four-view source review','Fixed-camera F/G comparison','In-game contact/continuity','User acceptance']}
 write(TARGET/'layout.json',layout);write(TARGET/'model-delta.json',{'characters':DELTA});write(stage/'layout.json',layout);print('G_EXPORTED',assetid,len(raw),tri,flush=True)
def render():
 import time
 startTime=time.monotonic()
 layout=json.loads((TARGET/'layout.json').read_text(encoding='utf8'));bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']));scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=16;scene.cycles.use_denoising=True;scene.render.resolution_x=720;scene.render.resolution_y=900;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX';scene.frame_set(0)
 if args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for d in prefs.devices:d.use=d.type!='CPU'
  scene.cycles.device='GPU'
 world=bpy.data.worlds.new('G neutral source review');world.use_nodes=True;world.node_tree.nodes['Background'].inputs['Color'].default_value=(.24,.27,.31,1);world.node_tree.nodes['Background'].inputs['Strength'].default_value=.6;scene.world=world;cd=bpy.data.cameras.new('Fixed orthographic G source camera');cam=bpy.data.objects.new(cd.name,cd);scene.collection.objects.link(cam);cd.type='ORTHO';scene.camera=cam;ld=bpy.data.lights.new('Neutral large softbox','AREA');ld.energy=500;ld.size=4;lamp=bpy.data.objects.new(ld.name,ld);scene.collection.objects.link(lamp)
 for o in bpy.data.objects:
  if o.type=='MESH':o.hide_render=True
 for rigob in [o for o in bpy.data.objects if o.type=='ARMATURE']:
  if rigob.animation_data:
   rigob.animation_data.action=None
   for t in rigob.animation_data.nla_tracks:t.mute=True
  for pb in rigob.pose.bones:pb.matrix_basis=Matrix.Identity(4)
 previous=json.loads((TARGET/'render-index.json').read_text(encoding='utf8'))['records']if(TARGET/'render-index.json').exists()else[];oldViews={(r['id'],r['view']):r for r in previous};records=[]
 def flush():
  merged=dict(oldViews)
  for record in records:merged[record['id'],record['view']]=record
  write(TARGET/'render-index.json',{'scope':'Neutral-light actual Blender source review, not game integration/user acceptance','records':list(merged.values())})
 for row in layout['characters']:
  if args.only and row['id']not in args.only.split(','):continue
  root=bpy.data.objects[row['characterRoot']];obs=[o for o in root.children_recursive if o.type=='MESH'];rigob=bpy.data.objects[row['rig']]
  for o in obs:o.hide_render=False
  h=row['height'];lo=row['boundsNative']['min'];hi=row['boundsNative']['max'];target=Vector(tuple((lo[k]+hi[k])/2 for k in range(3)));fullscale=max(h*1.18,(hi[0]-lo[0])*1.44,(hi[1]-lo[1])*1.35)
  for label,direction in[('front',(0,1,0)),('back',(0,-1,0)),('profile',(1,0,0)),('face',(0,1,0)),('greet',(.35,1,.08)),('boots',(.35,1,.08)),('boots-walk',(.35,1,.08))]:
   if label not in args.views.split(','):continue
   old=oldViews.get((row['id'],label));path=TARGET/(row['id']+'-'+label+'.png')
   if getattr(args,'resume',False)and old and old['sourceSha256']==layout['sourceSha256']and path.exists()and sha(path)==old['sha256']:continue
   if getattr(args,'max_seconds',0)>0 and time.monotonic()-startTime>=args.max_seconds:flush();print('SOURCE_RENDER_NATURAL_BOUNDARY',time.monotonic()-startTime,flush=True);return
   semantic='greet'if label=='greet'else'walk'if label=='boots-walk'else None
   for track in rigob.animation_data.nla_tracks:track.mute=(not semantic or track.name!=row['clips'][semantic])
   scene.frame_set(36 if semantic else 0)
   if not semantic:
    for pb in rigob.pose.bones:pb.matrix_basis=Matrix.Identity(4)
   bpy.context.view_layer.update()
   focus=target.copy();scale=fullscale
   if label=='face':
    # An animation pivot can sit at the collar or body centre. The source's
    # physical face socket is the framing contract, including nonhuman heads.
    socket=bpy.data.objects.get(row.get('headSocket',''));focus=socket.matrix_world.translation.copy()if socket else Vector(row.get('faceProfile',{}).get('centerNative',target));scale=min(fullscale,max(.46,h*.30))
    eyePoints=[o.matrix_world@v.co for o in obs if any(k in o.name.lower()for k in[' eye ',' pupil ','button eye','recessed sclera','radial iris','dark pupil'])for v in o.data.vertices]
    if eyePoints:
     elo=Vector(tuple(min(p[k]for p in eyePoints)for k in range(3)));ehi=Vector(tuple(max(p[k]for p in eyePoints)for k in range(3)));eyeCentre=(elo+ehi)*.5;focus.x=eyeCentre.x;focus.z=eyeCentre.z;scale=max(scale,(ehi.x-elo.x)*1.22/(scene.render.resolution_x/scene.render.resolution_y))
   elif label in['boots','boots-walk']:focus=Vector((target.x,target.y,lo[2]+min(.21,h*.13)));scale=max(.52,(hi[0]-lo[0])*.84)
   cd.ortho_scale=scale;cam.location=focus+Vector(direction)*max(3,h*3);cam.rotation_euler=(focus-cam.location).to_track_quat('-Z','Y').to_euler();lamp.location=target+Vector((h,h*1.8,h*1.5));lamp.rotation_euler=(target-lamp.location).to_track_quat('-Z','Y').to_euler();path=TARGET/(row['id']+'-'+label+'.png');scene.render.filepath=str(path);bpy.ops.render.render(write_still=True);records.append({'id':row['id'],'view':label,'path':path.relative_to(ROOT).as_posix(),'sha256':sha(path),'sourceSha256':layout['sourceSha256'],'actualBlenderRender':True})
  for o in obs:o.hide_render=True
 flush()
if args.render_only:render()
else:build()
