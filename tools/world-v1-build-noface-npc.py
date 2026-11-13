"""Blender-authored No-Face: convex pierced mask, draped skin and seven clips.

Only this new component is written. Geometry/textures are newly authored; the
character is a user-requested fan rendition of Studio Ghibli's No-Face.
"""
from pathlib import Path
import argparse,bpy,datetime,hashlib,json,math,sys,shutil
import numpy as np
from mathutils import Vector,Matrix
from mathutils.geometry import delaunay_2d_cdt

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets/production/world-v1/named-npcs/noface'
P=argparse.ArgumentParser();P.add_argument('--render-only',action='store_true');P.add_argument('--render',action='store_true');P.add_argument('--gpu',action='store_true')
args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
TAU=math.tau;FPS=30
BONES=['ROOT','SPINE','HEAD','CLOTH_F','CLOTH_B','CLOTH_L','CLOTH_R','UPPER_R','FORE_R','HAND_R','UPPER_L','FORE_L','HAND_L']
PREFIX='NOFACE_'
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,v):Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def empty(name,parent=None):
 ob=bpy.data.objects.new(name,None);bpy.context.scene.collection.objects.link(ob);ob.parent=parent;return ob
def image(name,pixels,kind='sRGB'):
 h,w,_=pixels.shape;im=bpy.data.images.new(name,width=w,height=h,alpha=True);im.colorspace_settings.name=kind;im.pixels.foreach_set(np.asarray(pixels,dtype=np.float32).ravel());im.filepath_raw=str(OUT/(name+'.png'));im.file_format='PNG';im.save();im.pack();return im
def texture_material(name,color,roughness=.8,cloth=False):
 size=512 if cloth else 256;u,v=np.meshgrid((np.arange(size)+.5)/size,(np.arange(size)+.5)/size)
 grain=(.018*np.sin(u*TAU*181)*np.sin(v*TAU*199)+.025*np.sin(v*TAU*3+u*8))if cloth else(.004*np.cos(u*TAU*53)*np.sin(v*TAU*41))
 base=np.ones((size,size,4));base[:,:,:3]=np.array(color)[None,None,:]*(1+grain[:,:,None]);base[:,:,3]=1
 rgb=image(name+'_basecolor',base)
 rough=np.ones_like(base);rough[:,:,:3]=(roughness+grain*.25)[:,:,None];roughness_image=image(name+'_roughness',rough,'Non-Color')
 normal=np.ones_like(base);nx=.065*np.sin(u*TAU*181)if cloth else .012*np.sin(u*TAU*53);ny=.055*np.sin(v*TAU*199)if cloth else .008*np.sin(v*TAU*41);norm=np.stack([nx,ny,np.ones_like(nx)],axis=-1);norm/=np.linalg.norm(norm,axis=-1,keepdims=True);normal[:,:,:3]=norm*.5+.5;normal_image=image(name+'_normal',normal,'Non-Color')
 m=bpy.data.materials.new(name);m.use_nodes=True;bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Roughness'].default_value=roughness;bs.inputs['IOR'].default_value=1.46;bs.inputs['Specular IOR Level'].default_value=.26 if cloth else .34
 for im,socket in[(rgb,'Base Color'),(roughness_image,'Roughness')]:
  tex=m.node_tree.nodes.new('ShaderNodeTexImage');tex.image=im;m.node_tree.links.new(tex.outputs['Color'],bs.inputs[socket])
 tex=m.node_tree.nodes.new('ShaderNodeTexImage');tex.image=normal_image;nm=m.node_tree.nodes.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=.42;m.node_tree.links.new(tex.outputs['Color'],nm.inputs['Color']);m.node_tree.links.new(nm.outputs['Normal'],bs.inputs['Normal']);return m
def simple_material(name,color,roughness):
 m=bpy.data.materials.new(name);m.use_nodes=True;bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(*color,1);bs.inputs['Roughness'].default_value=roughness;return m

def mesh(name,verts,faces,mat,uv=None,weights=None,rig=None):
 data=bpy.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update();ob=bpy.data.objects.new(name,data);bpy.context.scene.collection.objects.link(ob);data.materials.append(mat)
 for p in data.polygons:p.use_smooth=True
 layer=data.uv_layers.new(name='AuthoredUV')
 if uv is None:uv=[((x+.8)/1.6,z/2.3)for x,y,z in verts]
 for loop in data.loops:layer.data[loop.index].uv=uv[loop.vertex_index]
 if rig:
  ob.parent=rig;mod=ob.modifiers.new('Authored skeletal deformations','ARMATURE');mod.object=rig
  for i,row in enumerate(weights):
   for bone,weight in row.items():
    if weight<=0:continue
    group=ob.vertex_groups.get(PREFIX+bone)or ob.vertex_groups.new(name=PREFIX+bone);group.add([i],weight,'REPLACE')
 return ob
def tube(name,points,radii,mat,bone,rig,sides=12,rows_per_segment=3):
 pp=[Vector(p)for p in points];rr=[];centers=[]
 for i in range(len(pp)-1):
  for j in range(rows_per_segment):t=j/rows_per_segment;centers.append(pp[i].lerp(pp[i+1],t));rr.append(radii[i]*(1-t)+radii[i+1]*t)
 centers.append(pp[-1]);rr.append(radii[-1]);verts=[];faces=[];uv=[]
 for i,p in enumerate(centers):
  axis=(centers[min(i+1,len(centers)-1)]-centers[max(0,i-1)]).normalized();ref=Vector((0,0,1))if abs(axis.z)<.9 else Vector((0,1,0));a=axis.cross(ref).normalized();b=axis.cross(a).normalized()
  for j in range(sides):theta=j/sides*TAU;verts.append(tuple(p+rr[i]*(a*math.cos(theta)+b*math.sin(theta))));uv.append((j/sides,i/(len(centers)-1)))
 for i in range(len(centers)-1):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(range(sides-1,-1,-1)),tuple((len(centers)-1)*sides+j for j in range(sides))]);return mesh(name,verts,faces,mat,uv,[{bone:1}for _ in verts],rig)
def make_rig(root):
 data=bpy.data.armatures.new('NOFACE_DEFORMATION_SKELETON');rig=bpy.data.objects.new('NOFACE_RIG',data);bpy.context.scene.collection.objects.link(rig);rig.parent=root;bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 defs=[('ROOT',(0,0,0),(0,0,.2),None),('SPINE',(0,0,.8),(0,0,1.56),'ROOT'),('HEAD',(0,0,1.59),(0,0,2.17),'SPINE')]
 for name,xy in[('F',(0,.15)),('B',(0,-.15)),('L',(.22,0)),('R',(-.22,0))]:defs.append(('CLOTH_'+name,(*xy,.88),(*xy,.13),'ROOT'))
 for side,sgn in[('R',-1),('L',1)]:
  defs.extend([('UPPER_'+side,(sgn*.25,.0,1.42),(sgn*.31,.015,1.15),'SPINE'),('FORE_'+side,(sgn*.31,.015,1.15),(sgn*.30,.10,.99),'UPPER_'+side),('HAND_'+side,(sgn*.30,.10,.99),(sgn*.30,.25,.985),'FORE_'+side)])
 for name,head,tail,parent in defs:
  b=data.edit_bones.new(PREFIX+name);b.head=head;b.tail=tail
  if parent:b.parent=data.edit_bones[PREFIX+parent]
 bpy.ops.object.mode_set(mode='OBJECT');rig.select_set(False)
 for name in BONES:rig.pose.bones[PREFIX+name].rotation_mode='XYZ'
 for name,bone in[('NOFACE_HAND_R_SOCKET','HAND_R'),('NOFACE_HEAD_SOCKET','HEAD')]:
  socket=empty(name,rig);socket.parent_type='BONE';socket.parent_bone=PREFIX+bone;socket.location=(0,0,0)
 return rig

def robe(mat,rig):
 profiles=[(0,.46,.28),(.08,.51,.31),(.28,.52,.34),(.55,.49,.34),(.82,.46,.32),(1.08,.39,.30),(1.30,.34,.28),(1.53,.32,.27),(1.74,.32,.285),(1.96,.30,.275),(2.13,.23,.23),(2.25,.13,.15),(2.30,.015,.025)]
 # Smooth interpolation of the authored silhouette: volume, not a cone.
 rings=[]
 for i in range(len(profiles)-1):
  a,b=profiles[i],profiles[i+1]
  for j in range(3):t=j/3;h=t*t*(3-2*t);rings.append((a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*h,a[2]+(b[2]-a[2])*h))
 rings.append(profiles[-1]);sides=64;verts=[];uv=[];weights=[];faces=[]
 for i,(z,rx,ry)in enumerate(rings):
  for j in range(sides):
   a=j/sides*TAU;fold=.030*math.cos(a*7+.65*z)+.013*math.cos(a*11-z*1.5);fold*=max(.12,1-z/2.5);hem=.015*(1-math.cos(a*6)) if i<2 else 0;verts.append(((rx+fold)*math.cos(a),(ry+fold)*math.sin(a)-.028*math.sin(z*1.8),z+hem));uv.append((j/sides,z/2.3))
   if z<.9:
    direction='L'if math.cos(a)>.65 else'R'if math.cos(a)<-.65 else'F'if math.sin(a)>0 else'B';w=.82*(1-z/.95)**1.15;weights.append({'ROOT':1-w,'CLOTH_'+direction:w})
   elif z<1.55:w=min(.88,(z-.8)/.65);weights.append({'ROOT':1-w,'SPINE':w})
   else:w=min(1,(z-1.55)/.28);weights.append({'SPINE':1-w,'HEAD':w})
 for i in range(len(rings)-1):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces.append(tuple((len(rings)-1)*sides+j for j in range(sides)));faces.append(tuple(range(sides-1,-1,-1)));ob=mesh('NOFACE_DRAPED_MANTLE',verts,faces,mat,uv,weights,rig);ob['design']='Sculpted cross sections, broad drapery, rounded cowl, weighted four-way lower cloth';return ob

MASK_Z=1.845;MASK_RX=.268;MASK_RZ=.425
def face_y(x,z):return .272+.105*math.sqrt(max(.08,1-.70*(x/MASK_RX)**2-.25*((z-MASK_Z)/MASK_RZ)**2))
def cowl_mask_surround(mat,rig):
 # A full rounded cloth cowl hugs the mask's lip and rolls back onto the head.
 # It closes the former side-view air gap rather than moving a flat face plate.
 sides=96;verts=[];faces=[];uv=[]
 rings=[(1.004,1.004,-.013),(1.055,1.045,-.021),(1.14,1.065,-.048),(1.17,1.060,-.11),(1.16,1.035,-.23),(1.08,.99,-.40)]
 for row,(rx,rz,depth)in enumerate(rings):
  for j in range(sides):
   a=j/sides*TAU;x=MASK_RX*rx*math.cos(a);z=MASK_Z+MASK_RZ*rz*math.sin(a);y=face_y(min(MASK_RX,max(-MASK_RX,x)),min(MASK_Z+MASK_RZ,max(MASK_Z-MASK_RZ,z)))+depth;verts.append((x,y,z));uv.append((j/sides,.63+(z-1.4)*.37))
 for row in range(len(rings)-1):
  for j in range(sides):a=row*sides+j;b=row*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 ob=mesh('NOFACE_CONTINUOUS_MASK_TO_COWL_SURROUND',verts,faces,mat,uv,[{'HEAD':1}for _ in verts],rig);ob['visualRevision']='Actual forward rolled cowl joins porcelain lip and head volume, fixing a reviewed side-view gap';return ob
def make_mask(mat,marks,skin,rig):
 holes=[(-.107,1.943,.049,.025),(.107,1.943,.049,.025),(0,1.535,.070,.025)]
 vertices=[];edges=[];boundary=[]
 for cx,cz,rx,rz,n in[(0,MASK_Z,MASK_RX,MASK_RZ,96),*[(x,z,rx,rz,40)for x,z,rx,rz in holes]]:
  start=len(vertices)
  for j in range(n):a=j/n*TAU;vertices.append(Vector((cx+rx*math.cos(a),cz+rz*math.sin(a))))
  loop=list(range(start,start+n));boundary.append(loop);edges.extend((loop[j],loop[(j+1)%n])for j in range(n))
 for x in np.linspace(-MASK_RX+.012,MASK_RX-.012,23):
  for z in np.linspace(MASK_Z-MASK_RZ+.012,MASK_Z+MASK_RZ-.012,43):
   if(x/MASK_RX)**2+((z-MASK_Z)/MASK_RZ)**2>.94:continue
   if any(((x-cx)/(rx+.006))**2+((z-cz)/(rz+.006))**2<1 for cx,cz,rx,rz in holes):continue
   vertices.append(Vector((float(x),float(z))))
 vv,ee,ff,*_=delaunay_2d_cdt(vertices,edges,[],0,1e-7,False);verts=[(v.x,face_y(v.x,v.y),v.y)for v in vv];uv=[((v.x/MASK_RX+1)/2,(v.y-MASK_Z+MASK_RZ)/(2*MASK_RZ))for v in vv];faces=[]
 for face in ff:
  x=sum(vv[i].x for i in face)/len(face);z=sum(vv[i].y for i in face)/len(face)
  if(x/MASK_RX)**2+((z-MASK_Z)/MASK_RZ)**2>1.001:continue
  if any(((x-cx)/rx)**2+((z-cz)/rz)**2<.999 for cx,cz,rx,rz in holes):continue
  ids=list(face)
  # Front is native +Y; reverse triangles whose normals point backwards.
  if(Vector(verts[ids[1]])-Vector(verts[ids[0]])).cross(Vector(verts[ids[2]])-Vector(verts[ids[0]])).y<0:ids.reverse()
  faces.append(tuple(ids))
 white=mesh('NOFACE_CONVEX_PIERCED_PORCELAIN_MASK',verts,faces,mat,uv,[{'HEAD':1}for _ in verts],rig);solid=white.modifiers.new('Real porcelain edge and eye hole thickness','SOLIDIFY');solid.thickness=.017;solid.offset=-1
 bpy.context.view_layer.objects.active=white;white.select_set(True);bpy.ops.object.modifier_move_up(modifier=solid.name);bpy.ops.object.modifier_apply(modifier=solid.name);white.select_set(False)
 # Recessed eye/mouth backs preserve a real lip between the white opening and dark cavity.
 for index,(cx,cz,rx,rz)in enumerate(holes):
  vertices=[(cx,face_y(cx,cz)-.030,cz)];uv=[(.5,.5)]
  for j in range(48):a=j/48*TAU;x=cx+rx*1.04*math.cos(a);z=cz+rz*1.04*math.sin(a);vertices.append((x,face_y(x,z)-.028,z));uv.append((.5+.5*math.cos(a),.5+.5*math.sin(a)))
  mesh('NOFACE_RECESSED_'+('EYE_R','EYE_L','SMALL_MOUTH')[index],vertices,[(0,1+(j+1)%48,1+j)for j in range(48)],skin,uv,[{'HEAD':1}for _ in vertices],rig)
 def glyph(name,outline,material):
  vv=[(x,face_y(x,z)+.0015,z)for x,z in outline];uv=[((x/MASK_RX+1)/2,(z-MASK_Z+MASK_RZ)/(2*MASK_RZ))for x,z in outline]
  return mesh(name,vv,[tuple(range(len(vv)-1,-1,-1))],material,uv,[{'HEAD':1}for _ in vv],rig)
 for side in[-1,1]:
  x=side*.135
  glyph('NOFACE_UPPER_LAVENDER_TEAR_'+str(side),[(x-.020,2.00),(x-.026,2.055),(x-.013,2.105),(x+.012,2.145),(x+.028,2.115),(x+.028,2.035),(x+.016,2.004)],marks)
  glyph('NOFACE_LOWER_LAVENDER_TEAR_'+str(side),[(x-.025,1.86),(x-.025,1.79),(x-.017,1.69),(x-.002,1.645),(x+.014,1.68),(x+.027,1.82),(x+.027,1.86)],marks)
  line=[]
  for i in range(20):a=i/20*TAU;xx=side*.107+.035*math.cos(a);zz=1.886+.0075*math.sin(a);line.append((xx,zz))
  glyph('NOFACE_SMALL_UNDEREYE_LINE_'+str(side),line,skin)
 line=[(.045*math.cos(i/24*TAU),1.478+.008*math.sin(i/24*TAU))for i in range(24)];glyph('NOFACE_SMALL_CHIN_LINE',line,marks)
 return white

def hands_and_sleeves(robe_mat,skin_mat,rig):
 for side,sgn in[('R',-1),('L',1)]:
  a=(sgn*.25,0,1.42);b=(sgn*.31,.015,1.15);c=(sgn*.30,.10,.99)
  tube('NOFACE_UPPER_SLEEVE_'+side,[a,(sgn*.30,.01,1.32),b],[.068,.064,.052],robe_mat,'UPPER_'+side,rig,18,4)
  tube('NOFACE_LOWER_SLEEVE_'+side,[b,(sgn*.30,.07,1.06),c],[.055,.048,.034],robe_mat,'FORE_'+side,rig,18,4)
  # Small flattened palm and distinct long fingers, away from the mask.
  tube('NOFACE_PALM_'+side,[(sgn*.30,.10,.99),(sgn*.30,.205,.985),(sgn*.30,.258,.98)],[.035,.045,.030],skin_mat,'HAND_'+side,rig,14,4)
  for j in range(4):
   dx=(j-1.5)*.025;length=.105+(.025 if j in[1,2]else 0)
   tube('NOFACE_FINGER_'+side+'_'+str(j),[(sgn*.30+dx,.23,.98),(sgn*.30+dx,.28+length*.35,.974),(sgn*.30+dx*.98,.25+length,.96),(sgn*.30+dx*.9,.26+length,.955)],[.012,.0105,.009,.003],skin_mat,'HAND_'+side,rig,8,3)
  tube('NOFACE_THUMB_'+side,[(sgn*.30-sgn*.035,.17,.99),(sgn*.30-sgn*.067,.215,.973),(sgn*.30-sgn*.073,.266,.965)],[.019,.013,.004],skin_mat,'HAND_'+side,rig,9,4)

def ticket(paper,marks,root):
 prop=empty('PROP_NOFACE_TICKET');prop['template_only']=True;prop['purpose']='Clone into the actual giver/receiver hand; hidden template itself is not a scenery NPC'
 verts=[(-.07,-.001,-.10),(.07,-.001,-.10),(.07,-.001,.10),(-.07,-.001,.10),(-.07,.001,-.10),(.07,.001,-.10),(.07,.001,.10),(-.07,.001,.10)]
 ob=mesh('NOFACE_PAPER_TICKET_THICKNESS',verts,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],paper);ob.parent=prop
 # An authored round moon seal and perforated edge have real depth.
 v=[(0,.002,0)]+[(.028*math.cos(j/40*TAU),.002,.028*math.sin(j/40*TAU))for j in range(40)];stamp=mesh('NOFACE_TICKET_LAVENDER_MOON_SEAL',v,[(0,1+j,1+(j+1)%40)for j in range(40)],marks);stamp.parent=prop
 for z in[-.071,.071]:
  v=[];f=[]
  for j in range(10):
   x=-.056+j*.012;i=len(v);v.extend([(x,.002,z-.001),(x+.005,.002,z-.001),(x+.005,.002,z+.001),(x,.002,z+.001)]);f.append((i,i+1,i+2,i+3))
  dot=mesh('NOFACE_TICKET_PERFORATION_'+str(z),v,f,marks);dot.parent=prop
 prop.location=(0,0,0);return prop

CLIPS={'idle':4.,'walk':2.,'greet':1.4,'offer':2.4,'celebrate':1.6,'parade':4.,'rest':4.}
def animate(rig):
 rig.animation_data_create();actions={}
 for clip,duration in CLIPS.items():
  action=bpy.data.actions.new(clip);action.use_fake_user=True;rig.animation_data.action=action
  frames=round(duration*FPS)
  for frame in range(frames+1):
   t=frame/frames;p=t*TAU;envelope=math.sin(math.pi*t)**2 if clip not in['idle','walk','parade','rest']else 0
   for bone in rig.pose.bones:bone.location=(0,0,0);bone.rotation_euler=(0,0,0);bone.scale=(1,1,1)
   root=rig.pose.bones[PREFIX+'ROOT'];spine=rig.pose.bones[PREFIX+'SPINE'];head=rig.pose.bones[PREFIX+'HEAD']
   if clip in['idle','rest']:
    root.location.y=.010*(1-math.cos(p));spine.rotation_euler.x=.009*math.sin(p);head.rotation_euler.y=.025*math.sin(p)
   elif clip=='walk':
    root.location.y=.022*(1-math.cos(p*2));spine.rotation_euler.z=.02*math.sin(p);head.rotation_euler.x=.012*math.sin(p+.2)
   elif clip=='greet':
    spine.rotation_euler.x=.08*envelope;head.rotation_euler.x=.13*envelope;rig.pose.bones[PREFIX+'FORE_R'].rotation_euler.x=.35*envelope
   elif clip=='offer':
    # Pause with palm extended between 40% and 70%, then withdraw gently.
    q=min(1,t/.36)if t<.36 else 1 if t<.72 else max(0,(1-t)/.28);q=q*q*(3-2*q)
    rig.pose.bones[PREFIX+'UPPER_R'].rotation_euler.x=1.0*q;rig.pose.bones[PREFIX+'FORE_R'].rotation_euler.x=-.40*q;rig.pose.bones[PREFIX+'HAND_R'].rotation_euler.z=-.18*q;spine.rotation_euler.x=.045*q;head.rotation_euler.x=.045*q
   elif clip=='celebrate':
    head.rotation_euler.x=.16*envelope;spine.rotation_euler.x=.045*envelope;rig.pose.bones[PREFIX+'FORE_L'].rotation_euler.x=.22*envelope
   elif clip=='parade':
    root.location.y=.02*(1-math.cos(p*2));spine.rotation_euler.z=.02*math.sin(p);head.rotation_euler.y=.10*math.sin(p);rig.pose.bones[PREFIX+'UPPER_R'].rotation_euler.x=.22*(1-math.cos(p));rig.pose.bones[PREFIX+'FORE_R'].rotation_euler.x=.12*(1-math.cos(p));rig.pose.bones[PREFIX+'FORE_L'].rotation_euler.x=.08*(1-math.cos(p))
   for i,name in enumerate(['F','B','L','R']):
    cloth=rig.pose.bones[PREFIX+'CLOTH_'+name];strength=.025 if clip in['idle','rest']else .055 if clip in['walk','parade']else .035;cloth.rotation_euler.x=strength*math.sin(p+i*math.pi/2)*(1 if name in['F','B']else .4);cloth.rotation_euler.z=strength*.6*math.sin(p+i*.8)
   for bone in rig.pose.bones:
    bone.keyframe_insert('location',frame=frame+1,group=bone.name);bone.keyframe_insert('rotation_euler',frame=frame+1,group=bone.name)
  # Exporter samples these actual authored per-bone curves, not an engine sway.
  for slot in action.slots:
   for layer in action.layers:
    for strip in layer.strips:
     if strip.type=='KEYFRAME':
      bag=strip.channelbag(slot)
      if bag:
       for curve in bag.fcurves:
        for key in curve.keyframe_points:key.interpolation='LINEAR'
  actions[clip]=action
 rig.animation_data.action=actions['idle'];bpy.context.scene.frame_set(1);return actions

def combine_material_parts(rig):
 # Joining only within the same material retains bones/weights and cuts draw calls.
 groups={}
 for ob in list(bpy.context.scene.objects):
  if ob.type=='MESH'and ob.parent==rig:groups.setdefault(ob.data.materials[0].name,[]).append(ob)
 for name,objects in groups.items():
  if len(objects)<2:continue
  bpy.ops.object.select_all(action='DESELECT')
  for ob in objects:ob.select_set(True)
  bpy.context.view_layer.objects.active=objects[0];bpy.ops.object.join();objects[0].name='NOFACE_SKINNED_'+('MASK'if 'PORCELAIN'in name else 'MARKS'if 'LAVENDER'in name else 'HANDS'if 'SHADOW'in name else 'CLOTH')
 bpy.ops.object.select_all(action='DESELECT')

def build():
 OUT.mkdir(parents=True,exist_ok=True)
 source=OUT/'editable.blend'
 if source.exists():
  old=OUT/'layout.json'
  if not old.exists()or json.loads(old.read_text(encoding='utf-8')).get('sourceSha256')!=sha(source):raise RuntimeError('Existing editable source differs from our last recorded output; preserve manual work.')
  history=OUT/'history';history.mkdir(exist_ok=True);shutil.copy2(source,history/('editable-'+sha(source)[:12]+'.blend'))
 bpy.ops.wm.read_factory_settings(use_empty=True);scene=bpy.context.scene;scene.render.fps=FPS;scene.frame_start=1;scene.frame_end=121
 root=empty('NOFACE_CHARACTER_ROOT');root['character']='No-Face / Kaonashi';root['source_credit']='User-requested fan rendition; character belongs to Studio Ghibli';root['forward']='native +Y exported glTF -Z';rig=make_rig(root)
 robe_mat=texture_material('NOFACE_CHARCOAL_WOVEN_CLOTH',(.09,.105,.125),.92,True);porcelain=texture_material('NOFACE_IVORY_PORCELAIN',(.83,.81,.755),.33);skin=texture_material('NOFACE_SHADOW_HANDS_AND_CAVITIES',(.065,.071,.082),.75);marks=simple_material('NOFACE_MUTED_LAVENDER_MARKINGS',(.18,.135,.24),.68);paper=texture_material('NOFACE_WARM_COTTON_TICKET',(.73,.64,.46),.85)
 robe(robe_mat,rig);cowl_mask_surround(robe_mat,rig);make_mask(porcelain,marks,skin,rig);hands_and_sleeves(robe_mat,skin,rig);prop=ticket(paper,marks,root);combine_material_parts(rig);actions=animate(rig);scene.frame_set(1);bpy.context.view_layer.update()
 bpy.ops.wm.save_as_mainfile(filepath=str(source),check_existing=False)
 bpy.ops.object.select_all(action='DESELECT')
 for ob in [root,*root.children_recursive,prop,*prop.children_recursive]:ob.select_set(True)
 bpy.ops.export_scene.gltf(filepath=str(OUT/'character.glb'),export_format='GLB',use_selection=True,export_yup=True,export_apply=False,export_animations=True,export_animation_mode='ACTIONS',export_merge_animation='ACTION',export_nla_strips=True,export_anim_slide_to_zero=True,export_force_sampling=True,export_frame_range=False,export_skins=True,export_all_influences=False,export_texcoords=True,export_normals=True,export_materials='EXPORT',export_lights=False,export_cameras=False,export_extras=True)
 triangles=0;meshes=[]
 for ob in root.children_recursive:
  if ob.type!='MESH':continue
  ob.data.calc_loop_triangles();triangles+=len(ob.data.loop_triangles);meshes.append({'name':ob.name,'triangles':len(ob.data.loop_triangles),'uv':len(ob.data.uv_layers),'bones':len(ob.vertex_groups)})
 layout={'schemaVersion':1,'id':'npc-noface','name':'无脸男','characterRoot':root.name,'upAxis':'Y','forwardAxis':'-Z','height':2.3,'radius':.5,'headSocket':'NOFACE_HEAD_SOCKET','handSocket':'NOFACE_HAND_R_SOCKET','clips':{name:name for name in CLIPS},'clipDurations':CLIPS,'props':{'ticket':{'root':'PROP_NOFACE_TICKET','nativeTemplatePosition':[0,0,0],'socketPosition':[0,0,0],'socketRotation':[0,0,0]}},'source':'assets/production/world-v1/named-npcs/noface/editable.blend','sourceSha256':sha(source),'runtime':'assets/production/world-v1/named-npcs/noface/character.glb','runtimeSha256':sha(OUT/'character.glb'),'triangles':triangles,'materialCount':5,'textureStats':{'originalAuthoredImages':12,'maximumSize':512,'albedoRoughnessNormal':True},'userApproved':False,'runtimeIntegrated':False,'referenceURLs':['https://www.ghibli.jp/works/chihiro/','https://www.ghibli.jp/gallery/chihiro042.jpg'],'referencesActuallyViewed':['Official train still chihiro042, silent seated form and characteristic mask markings'],'sourceCredits':['Newly authored Blender fan model, original geometry/UV/texture pixels/rig/animation by this project.','No-Face/Kaonashi is a character from Spirited Away, © 2001 Hayao Miyazaki/Studio Ghibli, NDDTM. This is not official licensed artwork.','Official film stills are visual references only; no reference image pixels embedded in materials.'],'interactionContact':{'offerHandExtendedSeconds':[.95,1.73],'offerDuration':2.4,'gesture':'The right hand slowly emerges and presents a real paper ticket; no threatening mouth expansion or attack animation.'}}
 write(OUT/'layout.json',layout);write(OUT/'report.json',{'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sourceSha256':layout['sourceSha256'],'runtimeSha256':layout['runtimeSha256'],'runtimeBytes':(OUT/'character.glb').stat().st_size,'meshes':meshes,'triangles':triangles,'animationClips':CLIPS,'sourceMetadataPreserved':True,'characterAppearance':'Black draped figure, curved porcelain mask with actual pierced eyes and mouth, muted lavender marks, delicate hands, five materials','bakedShaderInputs':True,'actualBlenderRenders':[],'visualApproval':False,'stage':'authored-draft-exported-awaiting-render-and-runtime-review'});print('NOFACE_BUILD',json.dumps({'triangles':triangles,'sourceSha256':layout['sourceSha256'],'runtimeSha256':layout['runtimeSha256'],'bytes':(OUT/'character.glb').stat().st_size}))

if __name__=='__main__':
 if args.render_only:raise RuntimeError('Render helper is added after CPU model verification; root controls GPU scheduling.')
 build()
