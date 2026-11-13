"""Author Nyanko-sensei's maneki-neko form, quadruped rig and seven clips.

Original local geometry/UV paintings. Reference: official Natsume character page.
This tool writes only its own new production component, never a live game asset.
"""
from pathlib import Path
import argparse, bpy, bmesh, datetime, hashlib, json, math, shutil, sys
import numpy as np
from mathutils import Vector, Matrix

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets/production/world-v1/named-npcs/nyanko'
P=argparse.ArgumentParser();P.add_argument('--render-only',action='store_true');P.add_argument('--gpu',action='store_true')
args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
TAU=math.tau;S=.80/1.01;FPS=30
REFERENCE='https://www.natsume-anime.jp/character/%E3%83%8B%E3%83%A3%E3%83%B3%E3%82%B3%E5%85%88%E7%94%9F%EF%BC%8F%E6%96%91'
PROFILE=[(.14,.11,-.11,.22),(.19,.22,-.10,.34),(.28,.28,-.10,.40),(.42,.30,-.07,.42),(.53,.27,-.01,.36),(.60,.245,.09,.29),(.66,.29,.20,.265),(.74,.32,.225,.24),(.82,.31,.23,.215),(.88,.26,.23,.17),(.93,.15,.23,.10),(.95,.025,.23,.02)]
def smooth_profile(z,column,profile=PROFILE):
 xs=np.array([p[0]for p in profile]);ys=np.array([p[column]for p in profile]);d=np.diff(ys)/np.diff(xs);m=np.zeros_like(ys);m[0]=d[0];m[-1]=d[-1]
 for i in range(1,len(ys)-1):
  if d[i-1]*d[i]>0:m[i]=2*d[i-1]*d[i]/(d[i-1]+d[i])
 i=np.clip(np.searchsorted(xs,z,side='right')-1,0,len(xs)-2);h=xs[i+1]-xs[i];t=(z-xs[i])/h
 return(2*t**3-3*t*t+1)*ys[i]+(t**3-2*t*t+t)*h*m[i]+(-2*t**3+3*t*t)*ys[i+1]+(t**3-t*t)*h*m[i+1]
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,v):Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def point(p):return tuple(float(x)*S for x in p)
def face_y(x,z):
 rx=smooth_profile(z,1);yc=smooth_profile(z,2);ry=smooth_profile(z,3);return float(yc+ry*math.sqrt(max(.001,1-(x/rx)**2)))
def uv_for(obj):
 if not obj.data.uv_layers:obj.data.uv_layers.new(name='UVMap')
 uv=obj.data.uv_layers.active
 for poly in obj.data.polygons:
  for loop in poly.loop_indices:
   co=obj.data.vertices[obj.data.loops[loop].vertex_index].co;uv.data[loop].uv=(co.x*1.3+.5,co.z*1.3)
def mesh(name,v,f,mat,smooth=True):
 data=bpy.data.meshes.new(name);data.from_pydata([point(p)for p in v],[],f);data.update();data.materials.append(mat)
 obj=bpy.data.objects.new(name,data);bpy.context.scene.collection.objects.link(obj)
 bm=bmesh.new();bm.from_mesh(data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free()
 for p in data.polygons:p.use_smooth=smooth
 uv_for(obj);return obj
def ellipsoid(name,p,r,mat,sides=28,rows=14):
 v=[];f=[]
 for i in range(rows+1):
  a=.001+(math.pi-.002)*i/rows
  for j in range(sides):
   b=j*TAU/sides;v.append((p[0]+r[0]*math.sin(a)*math.sin(b),p[1]+r[1]*math.sin(a)*math.cos(b),p[2]+r[2]*math.cos(a)))
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
 return mesh(name,v,f,mat)
def tube(name,points,radii,mat,sides=12):
 ps=[Vector(p)for p in points];v=[];f=[]
 if isinstance(radii,(float,int)):radii=[radii]*len(ps)
 for i,p in enumerate(ps):
  d=(ps[min(i+1,len(ps)-1)]-ps[max(0,i-1)]).normalized();ref=Vector((0,0,1))if abs(d.z)<.95 else Vector((0,1,0));a=d.cross(ref).normalized();b=d.cross(a).normalized()
  for j in range(sides):v.append(p+radii[i]*(a*math.cos(j*TAU/sides)+b*math.sin(j*TAU/sides)))
 for i in range(len(ps)-1):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
 f.extend([tuple(range(sides-1,-1,-1)),tuple((len(ps)-1)*sides+j for j in range(sides))]);return mesh(name,v,f,mat)
def arc(name,ps,r,mat,bone='Head',sides=8):
 if bone=='Head'and'soft_whisker'not in name:ps=[(p[0],face_y(p[0],p[2])+.004,p[2])for p in ps]
 obj=tube(name,ps,r,mat,sides);bind(obj,bone);return obj
def packed(name,pixels,noncolor=False):
 h,w=pixels.shape[:2];im=bpy.data.images.new(name,width=w,height=h,alpha=True)
 if noncolor:im.colorspace_settings.name='Non-Color'
 im.pixels.foreach_set(pixels.astype(np.float32).ravel());im.file_format='PNG';im.filepath_raw=str(OUT/(name+'.png'));im.save();im.pack();return im
def material(name,color,rough=.65,metal=0):
 mat=bpy.data.materials.new(name);mat.use_nodes=True;bs=mat.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(*color,1);bs.inputs['Roughness'].default_value=rough;bs.inputs['Metallic'].default_value=metal
 return mat
def painted(mat,image,normal=None,rough=None):
 nodes=mat.node_tree.nodes;links=mat.node_tree.links;bs=nodes.get('Principled BSDF');tex=nodes.new('ShaderNodeTexImage');tex.image=image;links.new(tex.outputs['Color'],bs.inputs['Base Color'])
 if normal:
  t=nodes.new('ShaderNodeTexImage');t.image=normal;n=nodes.new('ShaderNodeNormalMap');n.inputs['Strength'].default_value=.35;links.new(t.outputs['Color'],n.inputs['Color']);links.new(n.outputs['Normal'],bs.inputs['Normal'])
 if rough:
  t=nodes.new('ShaderNodeTexImage');t.image=rough;links.new(t.outputs['Color'],bs.inputs['Roughness'])
def bind(obj,bone):
 mod=obj.modifiers.new('NYANKO_quadruped_deform','ARMATURE');mod.object=ARM
 vg=obj.vertex_groups.new(name=bone);vg.add(list(range(len(obj.data.vertices))),1,'REPLACE');obj.parent=CHAR
 return obj

def create_paint():
 w=h=1024;u,v=np.meshgrid((np.arange(w)+.5)/w,(np.arange(h)+.5)/h);a=(u-.5)*TAU;z=.14+v*.81
 rx=smooth_profile(z,1);x=rx*np.sin(a)
 base=np.ones((h,w,4),np.float32);cream=np.array([.86,.84,.79]);grain=1+.005*np.sin(u*TAU*130)*np.cos(v*TAU*157);base[:,:,:3]=cream*grain[:,:,None]
 forehead=((x/.145)**2+((z-.865)/.125)**2<1)&(np.cos(a)>.65)&(z>.75)
 base[forehead&(x>0),:3]=(.70,.32,.10);base[forehead&(x<=0),:3]=(.30,.31,.29)
 grayback=(np.cos(a)<.25)&(((x+.13)/.30)**2+((z-.43)/.34)**2<1)
 base[grayback,:3]=(.31,.32,.30)
 orangeback=(np.cos(a)<.1)&(x<-.14)&((z-.62)**2/.13**2+(x+.22)**2/.15**2<1)
 base[orangeback,:3]=(.70,.32,.10)
 normal=np.ones((256,256,4),np.float32);uu,vv=np.meshgrid(np.arange(256)/256,np.arange(256)/256);normal[:,:,:3]=np.stack([.5+.015*np.sin(uu*TAU*49),.5+.015*np.cos(vv*TAU*51),np.ones_like(uu)],axis=-1)
 rough=np.ones((256,256,4),np.float32);rough[:,:,:3]=(.68+.025*np.sin(uu*TAU*9)*np.cos(vv*TAU*11))[:,:,None]
 return packed('nyanko-original-calico-paint',base),packed('nyanko-original-fine-coat-normal',normal,True),packed('nyanko-original-coat-roughness',rough,True)

def make_rig():
 global ARM,CHAR
 CHAR=bpy.data.objects.new('NYANKO_CHARACTER_ROOT',None);bpy.context.scene.collection.objects.link(CHAR)
 data=bpy.data.armatures.new('NYANKO_QUADRUPED_RIG');ARM=bpy.data.objects.new('NYANKO_QUADRUPED_RIG',data);bpy.context.scene.collection.objects.link(ARM);ARM.parent=CHAR;ARM.show_in_front=True
 bpy.context.view_layer.objects.active=ARM;ARM.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 def bone(name,h,t,parent=None):
  b=data.edit_bones.new(name);b.head=point(h);b.tail=point(t)
  if parent:b.parent=data.edit_bones[parent]
  return b
 bone('Root',(0,0,0),(0,0,.15));bone('Spine',(0,-.12,.28),(0,-.02,.58),'Root');bone('Head',(0,.18,.59),(0,.18,.83),'Spine')
 for side,x in [('L',.18),('R',-.18)]:
  for end,y in [('Front',.25),('Back',-.35)]:
   bone(end+'Upper_'+side,(x,y,.40),(x,y,.23),'Spine');bone(end+'Lower_'+side,(x,y,.23),(x,y+.015,.095),end+'Upper_'+side);bone(end+'Paw_'+side,(x,y+.015,.095),(x,y+.10,.095),end+'Lower_'+side)
  bone('Ear_'+side,(x*.95,.23,.86),(x*1.25,.22,1.01),'Head');bone('Eyelid_'+side,(x*.72,.466,.758),(x*.72,.466,.79),'Head')
 tail=[(0,-.48,.33),(.08,-.59,.34),(.15,-.65,.40),(.19,-.65,.47)]
 for i in range(3):bone('Tail_'+str(i),tail[i],tail[i+1],'Spine'if i==0 else'Tail_'+str(i-1))
 bpy.ops.object.mode_set(mode='OBJECT');ARM.select_set(False)

def body(mat):
 rows=50;sides=96;v=[];f=[]
 for i in range(rows+1):
  z=.14+i*.81/rows;rx=smooth_profile(z,1);yc=smooth_profile(z,2);ry=smooth_profile(z,3)
  for j in range(sides+1):
   a=(j/sides-.5)*TAU;v.append((rx*math.sin(a),yc+ry*math.cos(a),z))
 for i in range(rows):
  for j in range(sides):a=i*(sides+1)+j;f.append((a,a+1,a+sides+2,a+sides+1))
 f.extend([tuple(range(sides,-1,-1)),tuple(rows*(sides+1)+j for j in range(sides+1))]);obj=mesh('NYANKO_continuous_head_neck_belly',v,f,mat)
 uv=obj.data.uv_layers.active
 for p in obj.data.polygons:
  for loop in p.loop_indices:
   idx=obj.data.loops[loop].vertex_index;uv.data[loop].uv=(idx%(sides+1)/sides,idx//(sides+1)/rows)
 mod=obj.modifiers.new('Organic head-neck skin blend','ARMATURE');mod.object=ARM;obj.parent=CHAR;head=obj.vertex_groups.new(name='Head');spine=obj.vertex_groups.new(name='Spine')
 for vtx in obj.data.vertices:
  z=vtx.co.z/S;t=max(0,min(1,(z-.54)/.17));t=t*t*(3-2*t)
  if t:head.add([vtx.index],t,'REPLACE')
  if t<1:spine.add([vtx.index],1-t,'REPLACE')

def facial(m):
 white,ink,red,pink,gold=m['white'],m['ink'],m['red'],m['pink'],m['gold']
 # Narrow, curved almond eyes: whites sit in a physically outlined lid shape.
 for side,x in [('L',.135),('R',-.135)]:
  ps=[(x-.068,.469,.752),(x-.038,.488,.771),(x,.494,.777),(x+.039,.486,.771),(x+.068,.469,.752)]
  arc('NYANKO_'+side+'_curved_upper_lid',ps,.008,ink)
  lower=[(x-.068,.469,.752),(x-.032,.488,.746),(x+.03,.488,.746),(x+.068,.469,.752)];arc('NYANKO_'+side+'_fine_lower_lid',lower,.0035,ink)
  verts=[(x-.060,.474,.754),(x-.032,.489,.768),(x,.493,.771),(x+.032,.488,.766),(x+.060,.474,.753),(x+.026,.490,.749),(x-.027,.490,.748)];verts=[(xx,face_y(xx,zz)+.003,zz)for xx,yy,zz in verts];obj=mesh('NYANKO_'+side+'_eye_white',verts,[tuple(range(len(verts)))],white);bind(obj,'Eyelid_'+side)
  pupil=ellipsoid('NYANKO_'+side+'_narrow_pupil',(x-.015,face_y(x-.015,.760)+.006,.760),(.011,.004,.013),ink,12,6);bind(pupil,'Eyelid_'+side)
  # Three red happiness marks on each cheek, not painted-on black button eyes.
  for i in range(3):
   xx=(.218+i*.015)*(1 if side=='L'else-1);zz=.735+i*.025;yy=.225+.24*math.sqrt(max(.02,1-(xx/.32)**2))+.002
   arc('NYANKO_'+side+'_red_cheek_'+str(i),[(xx-.009,yy,zz+.008),(xx+.006,yy+.004,zz-.007)],.0035,red)
  for i in range(2):
   xx=.26*(1 if side=='L'else-1);zz=.71-i*.016;yy=.36
   arc('NYANKO_'+side+'_soft_whisker_'+str(i),[(xx,yy,zz),(xx+(1 if side=='L'else-1)*.075,yy+.016,zz+.012-i*.02)],.0017,ink)
 # Rounded nose, philtrum and familiar cat grin.
 nosepoints=[(-.024,.004,.727),(.024,.004,.727),(0,.006,.708),(0,.018,.722)];nose=mesh('NYANKO_soft_triangular_nose',[(x,face_y(x,z)+depth,z)for x,depth,z in nosepoints],[(0,1,3),(1,2,3),(2,0,3),(0,2,1)],pink);bind(nose,'Head')
 arc('NYANKO_philtrum',[(0,.511,.708),(0,.512,.699)],.0035,ink)
 for side in[-1,1]:arc('NYANKO_smile',[(0,.511,.699),(side*.022,.511,.687),(side*.043,.503,.693),(side*.06,.493,.704)],.0037,ink)
 # Red woven collar with a real gold hanging bell, ring, slit and clapper.
 ps=[]
 for i in range(65):a=i*TAU/64;ps.append((.247*math.sin(a),.09+.292*math.cos(a),.592))
 arc('NYANKO_red_collar',ps,.014,red,'Spine',10)
 bell=ellipsoid('NYANKO_gold_bell',(0,.392,.554),(.030,.024,.032),gold,20,12);bind(bell,'Spine')
 arc('NYANKO_bell_equator',[(-.025,.405,.554),(-.013,.416,.550),(0,.420,.549),(.013,.416,.550),(.025,.405,.554)],.0025,ink,'Spine')
 arc('NYANKO_bell_slit',[(0,.419,.549),(0,.414,.532)],.0025,ink,'Spine')

def limbs_ears_tail(m):
 for side,x in [('L',.18),('R',-.18)]:
  for end,y in [('Front',.25),('Back',-.35)]:
   top_offset=-.06 if end=='Front'else .20
   profile=[(0,.035,.06,.050),(.025,.075,.06,.10),(.070,.09,.055,.12),(.10,.085,.035,.11),(.15,.065,.015,.08),(.22,.075,.005,.085),(.29,.095,0,.10),(.37,.095,0,.095),(.42,.08,0,.085),(.49,.065,top_offset*.4,.07),(.56,.018,top_offset,.025)];v=[];f=[];rows=28;sides=32
   for i in range(rows+1):
    z=.56*i/rows;rx=smooth_profile(z,1,profile);yc=y+smooth_profile(z,2,profile);ry=smooth_profile(z,3,profile)
    for j in range(sides):a=j*TAU/sides;v.append((x+rx*math.sin(a),yc+ry*math.cos(a),z))
   for i in range(rows):
    for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
   f.extend([tuple(range(sides-1,-1,-1)),tuple(rows*sides+j for j in range(sides))]);leg=mesh('NYANKO_'+end+'_'+side+'_continuous_leg_and_paw',v,f,m['white']);leg.parent=CHAR;mod=leg.modifiers.new('Continuous soft-leg skin','ARMATURE');mod.object=ARM
   upper=leg.vertex_groups.new(name=end+'Upper_'+side);lower=leg.vertex_groups.new(name=end+'Lower_'+side);paw=leg.vertex_groups.new(name=end+'Paw_'+side);shoulder=leg.vertex_groups.new(name='Spine')
   for vertex in leg.data.vertices:
    z=vertex.co.z/S;head=max(0,min(1,(z-.18)/.12));head=head*head*(3-2*head);foot=max(0,min(1,(.17-z)/.07));foot=foot*foot*(3-2*foot)
    s=max(0,min(1,(z-.36)/.18));s=s*s*(3-2*s)
    for group,weight in[(upper,head*(1-s)),(paw,foot),(lower,1-head-foot),(shoulder,s)]:
     if weight>1e-8:group.add([vertex.index],weight,'REPLACE')
   for i in[-1,1]:arc('NYANKO_'+end+'_'+side+'_toe_crease',[(x+i*.028,y+.164,.065),(x+i*.030,y+.157,.09)],.0016,m['ink'],end+'Paw_'+side,6)
  sign=1 if side=='L'else-1
  outer=[(.13*sign,.24,.84),(.28*sign,.205,.855),(.26*sign,.22,1.01),(.16*sign,.25,.94)]
  ear=mesh('NYANKO_'+side+'_thick_ear',outer+[(x*.99,.18,.895)],[(0,1,2,3),(0,4,1),(1,4,2),(2,4,3),(3,4,0)],m['white']);bind(ear,'Ear_'+side)
  inner=mesh('NYANKO_'+side+'_ear_inner',[(.161*sign,.251,.872),(.246*sign,.23,.88),(.245*sign,.236,.963)],[(0,1,2)],m['ear']);bind(inner,'Ear_'+side)
  # Tiny fur notches give thickness along the cheek/ear boundary.
  for j in range(2):
   puff=ellipsoid('NYANKO_'+side+'_cheek_tuft_'+str(j),((.29+j*.014)*sign,.27,.68+j*.025),(.027,.030,.033),m['white'],12,6);bind(puff,'Head')
 pts=[(0,-.46,.34),(.04,-.54,.33),(.09,-.61,.35),(.15,-.66,.4),(.19,-.66,.45),(.19,-.64,.48)];tail=tube('NYANKO_curved_short_tail',pts,[.055,.06,.062,.059,.047,.018],m['white'],18);mod=tail.modifiers.new('Tail three-joint deform','ARMATURE');mod.object=ARM;tail.parent=CHAR
 for i in range(3):tail.vertex_groups.new(name='Tail_'+str(i))
 for v in tail.data.vertices:
  index=min(2,max(0,int((-.49-v.co.y/S)*18)));tail.vertex_groups['Tail_'+str(index)].add([v.index],1,'REPLACE')

def socket(name,where,bone):
 obj=bpy.data.objects.new(name,None);bpy.context.scene.collection.objects.link(obj);obj.parent=ARM;obj.parent_type='BONE';obj.parent_bone=bone;bpy.context.view_layer.update();obj.matrix_world=Matrix.Translation(Vector(point(where)));obj['role']='character-contact-socket';return obj
def treat(m):
 root=bpy.data.objects.new('PROP_NYANKO_TREAT',None);bpy.context.scene.collection.objects.link(root)
 # A split baked-bean pastry, with a scalloped stamped top and warm crust.
 pastry=ellipsoid('NYANKO_treat_baked_dumpling',(0,0,.055),(.085,.075,.055),m['pastry'],24,12);pastry.parent=root
 seam=tube('NYANKO_treat_baked_crimp',[(-.071,0,.069),(-.04,.022,.098),(0,.030,.111),(.04,.022,.098),(.071,0,.069)],.003,m['crust'],8);seam.parent=root
 for x in[-.025,0,.025]:
  score=tube('NYANKO_treat_toasted_score',[(x,-.025,.099),(x,.010,.106)],.0018,m['crust'],6);score.parent=root
 root['role']='separate_handheld_treat_template';return root

def animate():
 clips={};bones=list(ARM.pose.bones);base={b.name:(b.location.copy(),b.rotation_euler.copy(),b.scale.copy())for b in bones};ARM.animation_data_create()
 for name,duration in [('idle',4),('walk',1.2),('greet',1.2),('interact',2),('celebrate',1.2),('parade',2.4),('rest',4)]:
  action=bpy.data.actions.new(name);ARM.animation_data.action=action;count=round(duration*FPS)
  for f in range(count+1):
   t=f/FPS;u=f/count;phase=TAU*u
   for b in bones:b.rotation_mode='XYZ';b.location=base[b.name][0];b.rotation_euler=(0,0,0);b.scale=(1,1,1)
   ARM.pose.bones['Spine'].scale=(1+.008*math.sin(phase),1+.008*math.sin(phase),1+.006*math.sin(phase))
   ARM.pose.bones['Head'].rotation_euler.x=.016*math.sin(phase)
   for i in range(3):ARM.pose.bones['Tail_'+str(i)].rotation_euler.z=.08*math.sin(phase+i*.5)
   for side in['L','R']:
    blink=math.exp(-((u-.47)/.025)**2);ARM.pose.bones['Eyelid_'+side].scale.y=1-.9*blink
   if name in['walk','parade']:
    p=TAU*t/1.2;ARM.pose.bones['Root'].location.y=.012*S*(1-math.cos(p*2));ARM.pose.bones['Spine'].rotation_euler.z=.025*math.sin(p)
    for side in['L','R']:
     for end in['Front','Back']:
      offset=0 if(end=='Front')==(side=='L')else math.pi;a=p+offset;swing=max(0,math.sin(a));ARM.pose.bones[end+'Upper_'+side].rotation_euler.x=.50*math.cos(a);ARM.pose.bones[end+'Lower_'+side].rotation_euler.x=-.30*math.cos(a)-.65*swing;ARM.pose.bones[end+'Paw_'+side].rotation_euler.x=-.20*math.cos(a)+.40*swing
    for i in range(3):ARM.pose.bones['Tail_'+str(i)].rotation_euler.z=.16*math.sin(p+i*.35)
    if name=='parade':ARM.pose.bones['Head'].rotation_euler.y=.09*math.sin(phase);ARM.pose.bones['Head'].rotation_euler.x=.03*math.sin(phase*2)
   elif name=='greet':
    e=math.sin(math.pi*u)**2;ARM.pose.bones['Head'].rotation_euler.y=-.32*math.sin(phase)*math.sin(math.pi*u);ARM.pose.bones['Head'].rotation_euler.x=-.09*e;ARM.pose.bones['Ear_L'].rotation_euler.x=.12*e;ARM.pose.bones['Tail_1'].rotation_euler.z=.25*e
   elif name=='interact':
    e=math.sin(math.pi*u)**2;ARM.pose.bones['Head'].rotation_euler.x=-.32*e-.06*math.sin(phase*4)*e;ARM.pose.bones['Head'].location.y=-.025*S*e;ARM.pose.bones['Spine'].rotation_euler.x=-.04*e;ARM.pose.bones['Ear_L'].rotation_euler.z=.09*e;ARM.pose.bones['Ear_R'].rotation_euler.z=-.09*e
   elif name=='celebrate':
    e=math.sin(math.pi*u)**2;ARM.pose.bones['FrontUpper_L'].rotation_euler.x=1.0*e;ARM.pose.bones['FrontLower_L'].rotation_euler.x=1.0*e;ARM.pose.bones['FrontPaw_L'].rotation_euler.x=-.5*e;ARM.pose.bones['Head'].rotation_euler.y=.10*math.sin(phase)*e;ARM.pose.bones['Tail_0'].rotation_euler.z=.25*math.sin(phase)
   elif name=='rest':
    e=math.sin(math.pi*u)**2;ARM.pose.bones['FrontUpper_R'].rotation_euler.x=2.0*e;ARM.pose.bones['FrontLower_R'].rotation_euler.x=1.0*e;ARM.pose.bones['FrontPaw_R'].rotation_euler.x=-.7*e;ARM.pose.bones['Head'].rotation_euler.x=-.35*e;ARM.pose.bones['Head'].rotation_euler.y=.65*e;ARM.pose.bones['Tail_0'].rotation_euler.z=.08*math.sin(phase)
   for b in bones:
    b.keyframe_insert(data_path='location',frame=f);b.keyframe_insert(data_path='rotation_euler',frame=f);b.keyframe_insert(data_path='scale',frame=f)
  clips[name]={'name':name,'duration':duration,'loop':name in['idle','walk','parade','rest'],'frames':count+1}
  ARM.animation_data.action=None;track=ARM.animation_data.nla_tracks.new();track.name=name;strip=track.strips.new(name,0,action);strip.action_frame_start=0;strip.action_frame_end=count;strip.name=name;track.mute=True
 for b in bones:b.location=base[b.name][0];b.rotation_euler=(0,0,0);b.scale=(1,1,1)
 return clips

def accessory_atlas_and_batches(m):
 # Preserve all visible sculpted detail while reducing the many tiny rigid-skin
 # pieces to one skinned draw per authored material. UVs carry their own color.
 keys=list(m);colors={'white':(.86,.84,.79),'ink':(.012,.009,.007),'red':(.55,.045,.025),'pink':(.38,.12,.08),'ear':(.69,.31,.27),'gold':(.65,.40,.08),'pastry':(.58,.32,.14),'crust':(.23,.09,.025)}
 width,height=1024,256;u,v=np.meshgrid(np.arange(width)/width,np.arange(height)/height);slots=np.minimum(7,(u*8).astype(int));pixels=np.ones((height,width,4),np.float32);rough=pixels.copy();metal=pixels.copy();normal=pixels.copy()
 for i,key in enumerate(keys):
  mask=slots==i;grain=.97+.02*np.sin(u[mask]*TAU*117)*np.cos(v[mask]*TAU*19);pixels[mask,:3]=np.array(colors[key])*grain[:,None];rough[mask,:3]=.32 if key=='gold'else .68;metal[mask,:3]=.75 if key=='gold'else 0
 normal[:,:,:3]=np.stack([.5+.01*np.sin(u*TAU*160),.5+.01*np.cos(v*TAU*37),np.ones_like(u)],axis=-1)
 atlas=material('NYANKO_authored_accessory_atlas',(1,1,1));painted(atlas,packed('nyanko-accessory-atlas-basecolor',pixels),packed('nyanko-accessory-atlas-normal',normal,True),packed('nyanko-accessory-atlas-roughness',rough,True));n=atlas.node_tree.nodes.new('ShaderNodeTexImage');n.image=packed('nyanko-accessory-atlas-metallic',metal,True);atlas.node_tree.links.new(n.outputs['Color'],atlas.node_tree.nodes['Principled BSDF'].inputs['Metallic'])
 lookup={mat.name:i for i,mat in enumerate(m.values())}
 for obj in list(bpy.context.scene.objects):
  if obj.type!='MESH'or not obj.data.materials or obj.data.materials[0].name not in lookup:continue
  slot=lookup[obj.data.materials[0].name]
  for uv in obj.data.uv_layers.active.data:uv.uv=((slot+.1+.8*(float(uv.uv.x)%1))/8,.1+.8*(float(uv.uv.y)%1))
  obj.data.materials.clear();obj.data.materials.append(atlas)
 for group_name,mat_name in [('NYANKO_SKIN_COAT','NYANKO_original_calico_coat'),('NYANKO_SKIN_FEATURES',atlas.name)]:
  pieces=[o for o in CHAR.children if o.type=='MESH'and o.data.materials[0].name==mat_name]
  if not pieces:continue
  bpy.ops.object.select_all(action='DESELECT')
  for obj in pieces:obj.select_set(True)
  bpy.context.view_layer.objects.active=pieces[0]
  if len(pieces)>1:bpy.ops.object.join()
  pieces[0].name=group_name
 prop=bpy.data.objects['PROP_NYANKO_TREAT'];pieces=[o for o in prop.children if o.type=='MESH']
 bpy.ops.object.select_all(action='DESELECT')
 for obj in pieces:obj.select_set(True)
 bpy.context.view_layer.objects.active=pieces[0];bpy.ops.object.join();pieces[0].name='NYANKO_TREAT_MESH'
 bpy.ops.object.select_all(action='DESELECT')

def build():
 OUT.mkdir(parents=True,exist_ok=True);bpy.ops.wm.read_factory_settings(use_empty=True);scene=bpy.context.scene;scene.render.fps=FPS
 albedo,normal,rough=create_paint();coat=material('NYANKO_original_calico_coat',(.86,.84,.79));painted(coat,albedo,normal,rough)
 m={k:material('NYANKO_'+k,c,r,metal)for k,c,r,metal in [('white',(.86,.84,.79),.68,0),('ink',(.012,.009,.007),.66,0),('red',(.55,.045,.025),.56,0),('pink',(.38,.12,.08),.55,0),('ear',(.69,.31,.27),.68,0),('gold',(.65,.40,.08),.32,.75),('pastry',(.58,.32,.14),.81,0),('crust',(.23,.09,.025),.82,0)]}
 # All neutral accessory surfaces retain authored maps, rather than parameter-only placeholders.
 tile=np.ones((128,128,4),np.float32);u,v=np.meshgrid(np.arange(128)/128,np.arange(128)/128);tile[:,:,:3]=(.94+.025*np.sin(u*TAU*17)*np.cos(v*TAU*19))[:,:,None];detail=packed('nyanko-original-detail-grain',tile)
 for mat in m.values():painted(mat,detail,normal,rough);bs=mat.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(1,1,1,1)
 # Use a tinted texture per material so the exported texture is also the true source of the color.
 for key,mat in m.items():
  color={'white':(.86,.84,.79),'ink':(.012,.009,.007),'red':(.55,.045,.025),'pink':(.38,.12,.08),'ear':(.69,.31,.27),'gold':(.65,.40,.08),'pastry':(.58,.32,.14),'crust':(.23,.09,.025)}[key];pix=tile.copy();pix[:,:,:3]*=np.array(color);im=packed('nyanko-original-'+key+'-paint',pix)
  [n for n in mat.node_tree.nodes if n.type=='TEX_IMAGE'and n.image==detail][0].image=im
 make_rig();body(coat);limbs_ears_tail(m);facial(m);socket('NYANKO_HEAD_SOCKET',(0,.225,.82),'Head');socket('NYANKO_MOUTH_SOCKET',(0,face_y(0,.70)+.008,.70),'Head');prop=treat(m);accessory_atlas_and_batches(m);clips=animate()
 bpy.context.view_layer.update();scene.frame_set(0)
 source=OUT/'editable.blend';previous=OUT/'report.json'
 if source.exists():
  if not previous.exists()or json.loads(previous.read_text(encoding='utf-8')).get('sourceSha256')!=sha(source):raise RuntimeError('Manual source changes must be preserved before regeneration')
  hist=OUT/'history';hist.mkdir(exist_ok=True);shutil.copy2(source,hist/(sha(source)+'.blend'))
 bpy.ops.wm.save_as_mainfile(filepath=str(source));source_sha=sha(source);target=OUT/'character.glb'
 bpy.ops.object.select_all(action='DESELECT')
 for obj in list(CHAR.children_recursive)+[CHAR,prop]+list(prop.children_recursive):obj.select_set(True)
 bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_skins=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_frame_range=False,export_cameras=False,export_lights=False,export_morph=True)
 tri=0
 for obj in scene.objects:
  if obj.type=='MESH':obj.data.calc_loop_triangles();tri+=len(obj.data.loop_triangles)
 mats={mat.name for obj in scene.objects if obj.type=='MESH'for mat in obj.data.materials};layout={'schemaVersion':1,'id':'npc-nyanko','name':'猫咪老师','characterRoot':CHAR.name,'upAxis':'Y','forwardAxis':'-Z','height':.8,'radius':.35,'headSocket':'NYANKO_HEAD_SOCKET','mouthSocket':'NYANKO_MOUTH_SOCKET','clips':{k:k for k in clips},'clipInfo':clips,'props':{'treat':{'root':'PROP_NYANKO_TREAT'}},'source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'triangles':tri,'materialCount':len(mats),'textureStats':[{'name':im.name,'width':im.size[0],'height':im.size[1]}for im in bpy.data.images if im.type!='RENDER_RESULT'],'reference':REFERENCE,'sourceCredits':['Original Blender geometry, quadruped skin weights and local hand-painted calico patterns. Character design reference: Natsume Yuujinchou official Nyanko-sensei page; fan recreation for the user classroom park. No downloaded model or movie footage included.'],'userApproved':False,'runtimeIntegrated':False}
 write(OUT/'layout.json',layout);write(OUT/'report.json',{'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),**layout,'runtimeBytes':target.stat().st_size,'rendered':[],'notes':['Integrated-game placement and dialogue are performed separately by root.','Original complete quadruped mesh/rig and seven actual NLA clips; no skeleton-soldier mesh or motion was reused.']});print('NYANKO_EXPORT_READY',json.dumps({'triangles':tri,'materials':len(mats),'bytes':target.stat().st_size,'clips':clips}),flush=True)

def render():
 report=json.loads((OUT/'report.json').read_text(encoding='utf-8'));source=ROOT/report['source'];assert sha(source)==report['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(source));scene=bpy.context.scene
 for track in bpy.data.objects['NYANKO_QUADRUPED_RIG'].animation_data.nla_tracks:track.mute=True
 prop=bpy.data.objects['PROP_NYANKO_TREAT'];prop.hide_render=True
 for o in prop.children_recursive:o.hide_render=True
 scene.render.engine='CYCLES';scene.cycles.samples=24;scene.cycles.use_denoising=True
 if args.gpu:
  pref=bpy.context.preferences.addons['cycles'].preferences;pref.compute_device_type='OPTIX';pref.get_devices()
  for dev in pref.devices:dev.use=dev.type!='CPU'
  scene.cycles.device='GPU'
 scene.world=bpy.data.worlds.new('NYANKO_REVIEW_WORLD');scene.world.use_nodes=True;scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.12,.15,.19,1);scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.45;scene.view_settings.view_transform='AgX'
 floor_mat=material('NYANKO_review_floor',(.08,.105,.13),.8);bpy.ops.mesh.primitive_plane_add(size=200);floor=bpy.context.object;floor.name='NYANKO_REVIEW_ONLY_FLOOR';floor.location.z=-.008;floor.data.materials.append(floor_mat)
 for name,p,power,color,size in [('key',(-2,3,3),230,(1,.87,.72),3),('fill',(2,2,1.5),130,(.68,.81,1),3),('rim',(0,-2,2),200,(.7,.82,1),2)]:
  data=bpy.data.lights.new('NYANKO_REVIEW_'+name,'AREA');data.energy=power;data.color=color;data.size=size;obj=bpy.data.objects.new(data.name,data);scene.collection.objects.link(obj);obj.location=p;obj.rotation_euler=(Vector((0,0,.4))-obj.location).to_track_quat('-Z','Y').to_euler()
 camdata=bpy.data.cameras.new('NYANKO_REVIEW_CAMERA');cam=bpy.data.objects.new(camdata.name,camdata);scene.collection.objects.link(cam);scene.camera=cam;camdata.type='ORTHO';camdata.ortho_scale=1.2;scene.render.resolution_x=720;scene.render.resolution_y=720;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG'
 shots=[]
 for name,p,target,scale in [('front',(0,3,1.10),(0,0,.4),1.12),('side',(3,0,1),(0,0,.4),1.2),('back',(0,-3,1.1),(0,0,.4),1.2),('face',(0,3,.78),(0,.24,.60),.60)]:
  cam.location=p;cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler();camdata.ortho_scale=scale;scene.render.filepath=str(OUT/('review-'+name+'.png'));bpy.ops.render.render(write_still=True);shots.append({'view':name,'path':Path(scene.render.filepath).relative_to(ROOT).as_posix(),'sha256':sha(scene.render.filepath),'actualBlenderRender':True,'captureSourceSha256':report['sourceSha256']})
 # Six real pose renders are captured from the saved Blender actions.
 arm=bpy.data.objects['NYANKO_QUADRUPED_RIG'];cam.location=(1.8,3,1.4);cam.rotation_euler=(Vector((0,0,.4))-cam.location).to_track_quat('-Z','Y').to_euler();camdata.ortho_scale=1.2
 for name,frame in [('walk',9),('greet',18),('interact',32),('celebrate',18),('rest',60),('parade',28)]:
  arm.animation_data.action=bpy.data.actions[name];scene.frame_set(frame);scene.render.filepath=str(OUT/('pose-'+name+'.png'));bpy.ops.render.render(write_still=True);shots.append({'view':'pose-'+name,'frame':frame,'path':Path(scene.render.filepath).relative_to(ROOT).as_posix(),'sha256':sha(scene.render.filepath),'actualBlenderRender':True,'captureSourceSha256':report['sourceSha256']})
 report['rendered']=shots;write(OUT/'report.json',report);print('NYANKO_RENDER_COMPLETE',flush=True)
if args.render_only:render()
else:build()
