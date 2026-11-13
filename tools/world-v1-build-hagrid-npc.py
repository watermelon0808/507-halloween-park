"""Independent Blender Hagrid fan character, feed prop and original winged cub.

Shares only mesh/UV/texture utility functions with the No-Face authoring recipe;
all character geometry, skeletons and animations here are new and separate.
"""
from pathlib import Path
import bpy,importlib.util,datetime,hashlib,json,math,sys,shutil
import numpy as np
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/named-npcs/hagrid';TAU=math.tau;FPS=30
spec=importlib.util.spec_from_file_location('_named_npc_art_util',ROOT/'tools/world-v1-build-noface-npc.py');A=importlib.util.module_from_spec(spec);spec.loader.exec_module(A);A.OUT=OUT;A.PREFIX='HAGRID_'
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,v):Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def uv_tile(ob,tile):
 x,y=tile%4,tile//4
 for row in ob.data.uv_layers.active.data:u,v=row.uv;row.uv=((x+.06+.88*(u%1))/4,(y+.06+.88*(v%1))/2)
 return ob
def orb(name,p,r,mat,bone,rig,sides=24,rows=14,tile=None):
 verts=[];uv=[];faces=[]
 for i in range(rows+1):
  a=.0001+(math.pi-.0002)*i/rows
  for j in range(sides):b=j/sides*TAU;verts.append((p[0]+r[0]*math.sin(a)*math.cos(b),p[1]+r[1]*math.sin(a)*math.sin(b),p[2]+r[2]*math.cos(a)));uv.append((j/sides,i/rows))
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 ob=A.mesh(name,verts,faces,mat,uv,[{bone:1}for _ in verts]if rig else None,rig)
 return uv_tile(ob,tile)if tile is not None else ob
def tube(name,points,radii,mat,bone,rig,sides=10,steps=2,tile=None):
 ob=A.tube(name,points,radii,mat,bone,rig,sides,steps);return uv_tile(ob,tile)if tile is not None else ob
def loft(name,profiles,mat,rig,weight,front_split=0,sides=48):
 verts=[];faces=[];uv=[];weights=[]
 for i,(z,rx,ry,cy)in enumerate(profiles):
  for j in range(sides):
   a=j/sides*TAU;fold=1+.022*math.sin(a*9+z*5)+.012*math.cos(a*15-z*7);x=rx*math.cos(a)*fold;y=cy+ry*math.sin(a)*fold;verts.append((x,y,z));uv.append((j/sides,i/(len(profiles)-1)));weights.append(weight(x,y,z))
 for i in range(len(profiles)-1):
  for j in range(sides):
   a=i*sides+j;b=i*sides+(j+1)%sides;cx=(verts[a][0]+verts[b][0])/2;yy=(verts[a][1]+verts[b][1])/2
   if front_split and yy>profiles[i][3]+profiles[i][2]*.45 and abs(cx)<front_split:continue
   faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(range(sides-1,-1,-1)),tuple((len(profiles)-1)*sides+j for j in range(sides))]);return A.mesh(name,verts,faces,mat,uv,weights,rig)
def panel(name,points,mat,bone,rig,tile=None,thickness=.012):
 ob=A.mesh(name,points,[tuple(range(len(points)))],mat,None,[{bone:1}for _ in points]if rig else None,rig)
 if thickness:
  solid=ob.modifiers.new('Actual panel edge thickness','SOLIDIFY');solid.thickness=thickness;solid.offset=0;bpy.context.view_layer.objects.active=ob
  if rig:bpy.ops.object.modifier_move_up(modifier=solid.name)
  bpy.ops.object.modifier_apply(modifier=solid.name)
 return uv_tile(ob,tile)if tile is not None else ob
def bone_rig(name,root,defs,prefix):
 data=bpy.data.armatures.new(name+'_SKELETON');rig=bpy.data.objects.new(name,data);bpy.context.scene.collection.objects.link(rig);rig.parent=root;bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for key,head,tail,parent in defs:
  b=data.edit_bones.new(prefix+key);b.head=head;b.tail=tail
  if parent:b.parent=data.edit_bones[prefix+parent]
 bpy.ops.object.mode_set(mode='OBJECT');rig.select_set(False)
 for b in rig.pose.bones:b.rotation_mode='XYZ'
 return rig
def socket(name,rig,bone,point=None):
 ob=A.empty(name,rig);ob.parent_type='BONE';ob.parent_bone=bone;ob.location=(0,0,0)
 if point is not None:
  bpy.context.view_layer.update();b=rig.pose.bones[bone];parent=rig.matrix_world@b.matrix@Matrix.Translation(Vector((0,b.bone.length,0)));ob.location=parent.inverted()@Vector(point)
 return ob
def detail_material():
 colors=[(.86,.83,.75),(.15,.11,.07),(.022,.025,.028),(.55,.36,.10),(.36,.59,.47),(.17,.34,.25),(.43,.22,.16),(.59,.41,.20)];size=512;pixels=np.ones((256,size,4));rough=np.ones_like(pixels);normal=np.ones_like(pixels)
 for tile,color in enumerate(colors):
  x,y=tile%4,tile//4;yy,xx=np.meshgrid(np.arange(128),np.arange(128),indexing='ij');grain=.018*np.sin(xx*.55)*np.cos(yy*.41);pixels[y*128:(y+1)*128,x*128:(x+1)*128,:3]=np.array(color)[None,None,:]*(1+grain[:,:,None]);rough[y*128:(y+1)*128,x*128:(x+1)*128,:3]=.42 if tile==3 else .58 if tile in[0,1,2]else .8
 normal[:,:,:3]=(.5,.5,1);im=A.image('HAGRID_DETAIL_PALETTE_basecolor',pixels);ri=A.image('HAGRID_DETAIL_PALETTE_roughness',rough,'Non-Color');ni=A.image('HAGRID_DETAIL_PALETTE_normal',normal,'Non-Color');m=A.simple_material('HAGRID_DETAIL_ATLAS',(.5,.5,.5),.7);bs=m.node_tree.nodes.get('Principled BSDF')
 for image,socket_name in[(im,'Base Color'),(ri,'Roughness')]:n=m.node_tree.nodes.new('ShaderNodeTexImage');n.image=image;m.node_tree.links.new(n.outputs['Color'],bs.inputs[socket_name])
 tex=m.node_tree.nodes.new('ShaderNodeTexImage');tex.image=ni;nm=m.node_tree.nodes.new('ShaderNodeNormalMap');m.node_tree.links.new(tex.outputs['Color'],nm.inputs['Color']);m.node_tree.links.new(nm.outputs['Normal'],bs.inputs['Normal']);return m
def hero_rig(root):
 defs=[('ROOT',(0,0,0),(0,0,.2),None),('HIPS',(0,0,1.32),(0,0,1.62),'ROOT'),('SPINE',(0,0,1.62),(0,0,1.94),'HIPS'),('CHEST',(0,0,1.94),(0,0,2.20),'SPINE'),('NECK',(0,0,2.20),(0,0,2.38),'CHEST'),('HEAD',(0,0,2.38),(0,0,2.79),'NECK'),('BEARD',(0,.14,2.46),(0,.20,1.98),'HEAD')]
 for side,sgn in[('R',-1),('L',1)]:
  defs.extend([('UPPER_'+side,(sgn*.43,0,2.12),(sgn*.61,.015,1.70),'CHEST'),('FORE_'+side,(sgn*.61,.015,1.70),(sgn*.63,.07,1.29),'UPPER_'+side),('HAND_'+side,(sgn*.63,.07,1.29),(sgn*.63,.20,1.23),'FORE_'+side),('UPLEG_'+side,(sgn*.24,0,1.32),(sgn*.24,.02,.80),'HIPS'),('LEG_'+side,(sgn*.24,.02,.80),(sgn*.24,0,.23),'UPLEG_'+side),('FOOT_'+side,(sgn*.24,0,.23),(sgn*.24,.24,.15),'LEG_'+side),('COAT_'+side,(sgn*.26,-.05,1.35),(sgn*.29,-.03,.52),'HIPS')])
 rig=bone_rig('HAGRID_RIG',root,defs,'HAGRID_');socket('HAGRID_HEAD_SOCKET',rig,'HAGRID_HEAD');socket('HAGRID_HAND_R_SOCKET',rig,'HAGRID_HAND_R');return rig
def body(rig,M):
 coat,leather,skin,hair,detail,shirt=M
 def torso_weight(x,y,z):
  if z<1.35:return{'COAT_R'if x<0 else'COAT_L':.85,'HIPS':.15}
  if z<1.75:return{'HIPS':.3,'SPINE':.7}
  return{'CHEST':.8,'SPINE':.2}
 loft('HAGRID_HEAVY_OPEN_LONG_COAT',[(.48,.49,.31,-.02),(.58,.54,.34,-.02),(.80,.53,.35,-.02),(1.10,.55,.37,-.01),(1.36,.56,.39,0),(1.60,.54,.39,0),(1.85,.49,.34,0),(2.06,.47,.29,0),(2.18,.36,.23,0)],coat,rig,torso_weight,.18,56)
 loft('HAGRID_WOVEN_WAISTCOAT_SHIRT',[(1.15,.39,.30,.01),(1.35,.50,.36,.01),(1.65,.46,.34,.01),(1.90,.40,.29,.01),(2.13,.32,.20,.01),(2.25,.14,.13,.01)],shirt,rig,lambda x,y,z:{'SPINE':.6,'CHEST':.4},0,40)
 for side,sgn in[('R',-1),('L',1)]:
  panel('HAGRID_FOLDED_COLLAR_LAPEL_'+side,[(sgn*.10,.23,2.20),(sgn*.38,.28,2.12),(sgn*.28,.40,1.86),(sgn*.21,.40,1.64),(sgn*.16,.34,1.95)],coat,'CHEST',rig,thickness=.024)
  panel('HAGRID_HEAVY_FRONT_COAT_EDGE_'+side,[(sgn*.18,.35,1.90),(sgn*.23,.43,1.65),(sgn*.23,.40,1.30),(sgn*.20,.35,.59),(sgn*.26,.36,.57),(sgn*.30,.45,1.65)],coat,'SPINE',rig,thickness=.014)
  tube('HAGRID_SEWN_COAT_POCKET_TOP_'+side,[(sgn*.32,.35,1.20),(sgn*.46,.32,1.20)], [.023,.023],leather,'HIPS',rig,8,3)
  for z in[1.82,1.55,1.30]:orb('HAGRID_LARGE_COAT_BUTTON_'+side+str(z),(sgn*.25,.442 if z>1.4 else .42,z),(.035,.015,.035),detail,'SPINE',rig,16,8,3)
  # Thick trousers, articulated knee transition, round toe and real sole.
  tube('HAGRID_TROUSER_THIGH_'+side,[(sgn*.24,0,1.35),(sgn*.24,.015,1.1),(sgn*.24,.02,.8)],[.225,.215,.175],leather,'UPLEG_'+side,rig,24,4)
  tube('HAGRID_TROUSER_SHIN_'+side,[(sgn*.24,.02,.80),(sgn*.24,0,.57),(sgn*.24,0,.30)],[.176,.165,.14],leather,'LEG_'+side,rig,24,4)
  ob=orb('HAGRID_ROUNDED_LEATHER_BOOT_'+side,(sgn*.24,.105,.17),(.205,.32,.17),leather,'FOOT_'+side,rig,28,12)
  sole=orb('HAGRID_THICK_STITCHED_BOOT_SOLE_'+side,(sgn*.24,.105,.045),(.22,.335,.044),leather,'FOOT_'+side,rig,28,8)
  tube('HAGRID_BOOT_CUFF_'+side,[(sgn*.24,-.01,.19),(sgn*.24,0,.37)],[.16,.165],leather,'FOOT_'+side,rig,24,2)
  shoulder=(sgn*.43,0,2.08);elbow=(sgn*.61,.015,1.70);wrist=(sgn*.63,.07,1.29)
  # One continuous, softly weighted sleeve. Separate capped upper/forearm
  # cylinders produced visible armour bands in the actual first render.
  sleeve=tube('HAGRID_CONTINUOUS_ROUND_COAT_SLEEVE_'+side,[shoulder,(sgn*.54,.01,1.98),elbow,(sgn*.64,.035,1.49),wrist],[.16,.185,.16,.15,.12],coat,'UPPER_'+side,rig,24,3)
  upper=sleeve.vertex_groups.get('HAGRID_UPPER_'+side);fore=sleeve.vertex_groups.new(name='HAGRID_FORE_'+side)
  for vertex in sleeve.data.vertices:
   w=max(0,min(1,(1.83-vertex.co.z)/.25));upper.remove([vertex.index]);upper.add([vertex.index],1-w,'REPLACE');fore.add([vertex.index],w,'REPLACE')
  orb('HAGRID_ROUND_COAT_SHOULDER_'+side,(sgn*.43,-.006,2.045),(.165,.185,.175),coat,'UPPER_'+side,rig,20,12)
  tube('HAGRID_HEAVY_CUFF_'+side,[(sgn*.63,.07,1.34),wrist],[.13,.13],leather,'FORE_'+side,rig,20,2)
  orb('HAGRID_BROAD_PALM_'+side,(sgn*.63,.15,1.23),(.11,.13,.065),skin,'HAND_'+side,rig,22,12)
  for i in range(4):
   x=sgn*.63+(i-1.5)*.046;length=.14+(.035 if i in[1,2]else 0)
   tube('HAGRID_FINGER_'+side+str(i),[(x,.20,1.23),(x,.25+length*.3,1.205),(x,.22+length,1.19),(x,.23+length,1.18)],[.026,.024,.020,.008],skin,'HAND_'+side,rig,10,3)
  tube('HAGRID_THUMB_'+side,[(sgn*.63-sgn*.07,.11,1.245),(sgn*.63-sgn*.14,.16,1.23),(sgn*.63-sgn*.14,.25,1.20)],[.038,.029,.012],skin,'HAND_'+side,rig,12,3)
 # Stout leather belt, a real framed brass buckle and side supply satchel.
 for side in[-1,1]:panel('HAGRID_LEATHER_BELT_'+str(side),[(side*.03,.393,1.49),(side*.44,.26,1.49),(side*.44,.26,1.40),(side*.03,.393,1.40)],leather,'HIPS',rig,thickness=.014)
 for a,b in[((-.085,.414,1.50),(.085,.414,1.50)),((-.085,.414,1.39),(.085,.414,1.39)),((-.085,.414,1.39),(-.085,.414,1.50)),((.085,.414,1.39),(.085,.414,1.50))]:tube('HAGRID_REAL_BRASS_BUCKLE_FRAME',[a,b],[.014,.014],detail,'HIPS',rig,8,2,3)
 orb('HAGRID_WORN_SUPPLY_SATCHEL',(-.57,.11,1.35),(.18,.13,.24),leather,'HIPS',rig,24,14)
 panel('HAGRID_SATCHEL_FOLDOVER_FLAP',[(-.75,.22,1.56),(-.39,.22,1.56),(-.42,.27,1.34),(-.72,.27,1.34)],leather,'HIPS',rig,thickness=.018)
 orb('HAGRID_SATCHEL_BRASS_CATCH',(-.57,.283,1.36),(.026,.012,.035),detail,'HIPS',rig,14,8,3)
 tube('HAGRID_SATCHEL_CONTINUOUS_SHOULDER_STRAP',[(-.57,.1,1.54),(-.49,.19,1.85),(-.32,.22,2.12)],[.031,.034,.036],leather,'CHEST',rig,8,4)

def face_and_hair(rig,M):
 coat,leather,skin,hair,detail,shirt=M
 orb('HAGRID_ORGANIC_FACE_CORE',(0,.035,2.565),(.245,.205,.285),skin,'HEAD',rig,40,24)
 orb('HAGRID_NECK',(0,0,2.31),(.155,.14,.20),skin,'NECK',rig,24,14)
 for side in[-1,1]:
  orb('HAGRID_CHEEK_'+str(side),(side*.157,.17,2.535),(.10,.073,.11),skin,'HEAD',rig,24,14)
  orb('HAGRID_EAR_'+str(side),(side*.245,.008,2.58),(.060,.043,.105),skin,'HEAD',rig,20,12)
  orb('HAGRID_SOFT_EYE_WHITE_'+str(side),(side*.105,.225,2.62),(.048,.024,.027),detail,'HEAD',rig,24,12,0)
  orb('HAGRID_BROWN_IRIS_'+str(side),(side*.104,.247,2.62),(.017,.006,.018),detail,'HEAD',rig,20,10,1)
  orb('HAGRID_DARK_PUPIL_'+str(side),(side*.104,.252,2.62),(.0085,.003,.011),detail,'HEAD',rig,16,8,2)
  orb('HAGRID_EYE_CATCHLIGHT_'+str(side),(side*.104-.004,.255,2.627),(.004,.002,.004),detail,'HEAD',rig,10,6,0)
  upper=[(side*.105+.05*math.cos(a),.235+.013*math.sin(a),2.62+.028*math.sin(a))for a in np.linspace(0,math.pi,10)]
  tube('HAGRID_THICK_UPPER_EYELID_'+str(side),upper,[.010]*len(upper),skin,'HEAD',rig,8,1)
  for i in range(6):
   x=side*(.05+i*.022);z=2.687-i*.004;tube('HAGRID_THICK_FRIENDLY_BROW_'+str(side)+str(i),[(x-side*.014,.21,z-.005),(x,.244,z+.012),(x+side*.018,.24,z)],[.012,.018,.007],hair,'HEAD',rig,8,2)
 orb('HAGRID_NOSE_BRIDGE',(0,.232,2.57),(.052,.057,.086),skin,'HEAD',rig,24,16)
 orb('HAGRID_BROAD_NOSE_TIP',(0,.292,2.524),(.075,.061,.047),skin,'HEAD',rig,28,14)
 for side in[-1,1]:orb('HAGRID_NOSE_WING_'+str(side),(side*.055,.272,2.51),(.036,.037,.029),skin,'HEAD',rig,20,12)
 orb('HAGRID_SMALL_SOFT_LOWER_LIP',(0,.261,2.432),(.060,.022,.018),detail,'HEAD',rig,24,10,6)
 # Dark hair mass is open in front; individually curved locks add real volume.
 verts=[];uv=[];faces=[];profiles=[(2.18,.31,.17,-.07),(2.34,.35,.22,-.06),(2.54,.36,.25,-.045),(2.72,.34,.235,-.035),(2.84,.21,.18,-.03),(2.895,.04,.045,-.02)];sides=40
 for i,(z,rx,ry,cy)in enumerate(profiles):
  for j in range(sides):a=j/sides*TAU;verts.append((rx*math.cos(a),cy+ry*math.sin(a),z));uv.append((j/sides,i/(len(profiles)-1)))
 for i in range(len(profiles)-1):
  for j in range(sides):
   a=i*sides+j;b=i*sides+(j+1)%sides;angle=(j+.5)/sides*TAU
   if math.sin(angle)>.35 and i<3:continue
   faces.append((a,b,b+sides,a+sides))
 faces.append(tuple((len(profiles)-1)*sides+j for j in range(sides)))
 A.mesh('HAGRID_LONG_HAIR_CAP_AND_BACK_VOLUME',verts,faces,hair,uv,[{'HEAD':1}for _ in verts],rig)
 for index in range(43):
  angle=index/43*TAU;front=math.sin(angle)>.42
  if front and abs(math.cos(angle))<.70:continue
  start_z=2.81-.05*(index%3);end_z=2.20+.035*(index%5);points=[]
  for j in range(14):
   t=j/13;z=start_z+(end_z-start_z)*t;rx=float(np.interp(z,[p[0]for p in profiles],[p[1]for p in profiles]))+.016;ry=float(np.interp(z,[p[0]for p in profiles],[p[2]for p in profiles]))+.019;cy=float(np.interp(z,[p[0]for p in profiles],[p[3]for p in profiles]));wave=.014*math.sin(t*TAU*(2+index%3*.3)+index*.83);aa=angle+.045*math.sin(t*TAU*2+index);points.append(((rx+wave)*math.cos(aa),cy+(ry+wave)*math.sin(aa),z))
  radius=.018+.007*(index%3);tube('HAGRID_LONG_WAVY_LOCK_'+str(index),points,[radius*(1-.68*j/13)for j in range(14)],hair,'HEAD',rig,7,1)
 # Short irregular curls sit on the scalp surface, rather than disappearing
 # inside the under-volume. They close the crown and break its helmet outline.
 for index in range(50):
  a=index*2.3999632297;theta=.11+(index/49)*1.46;z=2.565+.29*math.cos(theta);rx=float(np.interp(z,[p[0]for p in profiles],[p[1]for p in profiles]))+.022;ry=float(np.interp(z,[p[0]for p in profiles],[p[2]for p in profiles]))+.024;cy=float(np.interp(z,[p[0]for p in profiles],[p[3]for p in profiles]));center=Vector((rx*math.cos(a),cy+ry*math.sin(a),z))
  if center.y>.11 and center.z<2.755:continue
  normal=Vector((math.sin(theta)*math.cos(a),math.sin(theta)*math.sin(a),math.cos(theta)));tangent=Vector((-math.sin(a),math.cos(a),0));down=normal.cross(tangent);points=[]
  for j in range(9):
   t=j/8;phase=t*TAU*1.3+index*.47;point=center+normal*(.008+.010*math.cos(phase))+tangent*(.034*math.sin(phase))+down*((t-.5)*.080+.009*math.cos(phase));points.append(tuple(point))
  tube('HAGRID_CROWN_CURL_'+str(index),points,[.014+.004*math.sin(j/8*math.pi)for j in range(9)],hair,'HEAD',rig,6,1)
 # Beard is broad and heavy, with curly locks tapering to the chest.
 orb('HAGRID_BEARD_UNDER_VOLUME',(0,.17,2.27),(.255,.12,.23),hair,'BEARD',rig,24,14)
 for index in range(36):
  u=(index%9-4)/4;row=index//9;start=(u*.23,.267+.025*row,2.45-row*.025);end_z=2.02+.10*abs(u)+.025*(index%3);points=[]
  for j in range(13):
   t=j/12;points.append((start[0]*(1-.40*t)+.013*math.sin(t*TAU*(1.6+.2*(index%4))+index),start[1]+.055*math.sin(math.pi*t)+.010*math.cos(t*TAU*2.4+index),start[2]+(end_z-start[2])*t))
  radius=.018+.0015*(index%4);tube('HAGRID_CURLY_BEARD_LOCK_'+str(index),points,[radius*(1-.75*j/12)for j in range(13)],hair,'BEARD',rig,7,1)
 for side in[-1,1]:
  for i in range(5):tube('HAGRID_SOFT_MOUSTACHE_'+str(side)+str(i),[(side*.015,.305,2.485-i*.004),(side*.075,.314,2.455-i*.006),(side*.14,.285,2.44-i*.007)],[.015,.022,.006],hair,'HEAD',rig,8,4)

def creature(M):
 A.PREFIX='HAGRID_BEAST_';detail=M[4];root=A.empty('HAGRID_CREATURE_ROOT');defs=[('ROOT',(0,0,0),(0,0,.12),None),('SPINE',(0,0,.25),(0,.05,.42),'ROOT'),('HEAD',(0,.13,.40),(0,.25,.56),'SPINE'),('TAIL',(0,-.19,.29),(0,-.44,.28),'ROOT')]
 for side,sgn in[('R',-1),('L',1)]:defs.extend([('WING_'+side,(sgn*.16,-.02,.39),(sgn*.39,-.03,.46),'SPINE'),('LEG_F_'+side,(sgn*.15,.16,.22),(sgn*.15,.19,.07),'ROOT'),('LEG_B_'+side,(sgn*.15,-.14,.22),(sgn*.15,-.14,.07),'ROOT')])
 rig=bone_rig('HAGRID_CREATURE_RIG',root,defs,'HAGRID_BEAST_');socket('HAGRID_CREATURE_MOUTH_SOCKET',rig,'HAGRID_BEAST_HEAD',(0,.411,.43));socket('HAGRID_CREATURE_HEAD_SOCKET',rig,'HAGRID_BEAST_HEAD',(0,.23,.64))
 orb('BEAST_PLUMP_PEAR_BODY',(0,-.015,.30),(.23,.30,.23),detail,'SPINE',rig,20,12,4);orb('BEAST_FRIENDLY_ROUND_HEAD',(0,.20,.47),(.19,.16,.17),detail,'HEAD',rig,20,14,4)
 orb('BEAST_ROUND_SOFT_MUZZLE',(0,.33,.43),(.12,.08,.075),detail,'HEAD',rig,18,10,0)
 for side,sgn in[('R',-1),('L',1)]:
  orb('BEAST_BIG_WHITE_EYE_'+side,(sgn*.105,.315,.53),(.053,.027,.055),detail,'HEAD',rig,16,10,0);orb('BEAST_GLOSSY_DARK_IRIS_'+side,(sgn*.103,.339,.53),(.032,.012,.037),detail,'HEAD',rig,16,10,2);orb('BEAST_EYE_GLINT_'+side,(sgn*.103-.009,.35,.544),(.010,.004,.012),detail,'HEAD',rig,10,6,0)
  tube('BEAST_SOFT_EAR_'+side,[(sgn*.13,.13,.57),(sgn*.21,.09,.65),(sgn*.21,.07,.58)],[.045,.020,.005],detail,'HEAD',rig,10,3,5)
  for suffix,yy in[('F',.16),('B',-.14)]:
   orb('BEAST_SHORT_LEG_'+side+suffix,(sgn*.15,yy,.115),(.068,.075,.10),detail,'LEG_'+suffix+'_'+side,rig,10,7,4);orb('BEAST_ROUNDED_PAW_'+side+suffix,(sgn*.15,yy+.025,.055),(.08,.09,.05),detail,'LEG_'+suffix+'_'+side,rig,12,7,0)
  wing=[(sgn*.15,-.03,.39),(sgn*.23,-.06,.53),(sgn*.38,-.04,.59),(sgn*.46,.04,.46),(sgn*.33,.06,.40),(sgn*.24,.07,.36)];panel('BEAST_FOLDED_LEAF_WING_'+side,wing,detail,'WING_'+side,rig,5,.010)
  tube('BEAST_WING_CURVED_SUPPORT_'+side,[wing[0],wing[1],wing[2]],[.022,.018,.006],detail,'WING_'+side,rig,8,3,4)
 tube('BEAST_SOFT_TAPERED_TAIL',[(0,-.18,.31),(0,-.33,.28),(.07,-.47,.28),(.12,-.52,.35)],[.07,.055,.035,.005],detail,'TAIL',rig,12,3,4)
 A.PREFIX='HAGRID_';return root,rig
def feed_prop(M):
 root=A.empty('PROP_HAGRID_FEED');A.PREFIX='HAGRID_';detail=M[4]
 # Small soft pouch and a few rounded feed pieces, all local to the hand grip.
 bag=orb('HAGRID_FEED_POUCH',(0,0,-.035),(.09,.055,.115),M[0],None,None,22,14);bag.parent=root
 for i in range(5):
  a=i/5*TAU;piece=orb('HAGRID_FEED_GRAIN_'+str(i),(.035*math.cos(a),.025*math.sin(a),.07),(.022,.018,.020),detail,None,None,12,8,7);piece.parent=root
 return root

HERO_CLIPS={'idle':4.,'walk':1.8,'greet':1.2,'interact':3.,'celebrate':1.5,'parade':4.,'rest':4.};BEAST_CLIPS={'creature_idle':3.,'creature_eat':2.,'creature_happy':2.}
def set_keys(rig,prefix,clips,beast=False):
 rig.animation_data_create();actions={}
 for name,duration in clips.items():
  action=bpy.data.actions.new(name);action.use_fake_user=True;rig.animation_data.action=action;frames=round(duration*FPS)
  for frame in range(frames+1):
   t=frame/frames;p=t*TAU;envelope=math.sin(math.pi*t)**2
   for b in rig.pose.bones:b.location=(0,0,0);b.rotation_euler=(0,0,0);b.scale=(1,1,1)
   bone=lambda key:rig.pose.bones[prefix+key]
   if beast:
    bone('SPINE').scale=(1+.025*math.sin(p),1,1+.02*math.sin(p));bone('TAIL').rotation_euler.y=.16*math.sin(p)
    if name=='creature_eat':bone('HEAD').rotation_euler.x=.24*envelope;bone('HEAD').rotation_euler.y=.025*math.sin(p*3)*envelope
    if name=='creature_happy':bone('ROOT').location.y=.045*envelope;bone('HEAD').rotation_euler.y=.10*math.sin(p*2)*envelope;bone('WING_L').rotation_euler.x=.35*math.sin(p*3)*envelope;bone('WING_R').rotation_euler.x=-.35*math.sin(p*3)*envelope
   else:
    if name in['idle','rest']:bone('CHEST').rotation_euler.x=.008*math.sin(p);bone('HEAD').rotation_euler.y=.028*math.sin(p);bone('BEARD').rotation_euler.x=.012*math.sin(p-.4)
    if name in['walk','parade']:
     phase=p if name=='walk'else 2*p
     for side,sgn in[('R',1),('L',-1)]:
      bone('UPLEG_'+side).rotation_euler.x=sgn*.34*math.sin(phase);bone('LEG_'+side).rotation_euler.x=.20*max(0,-sgn*math.sin(phase));bone('FOOT_'+side).rotation_euler.x=-sgn*.10*math.sin(phase);bone('UPPER_'+side).rotation_euler.x=-sgn*.12*math.sin(phase);bone('COAT_'+side).rotation_euler.x=sgn*.05*math.sin(phase-.3)
     bone('HIPS').location.y=.015*(1-math.cos(phase*2));bone('SPINE').rotation_euler.z=.02*math.sin(phase);bone('BEARD').rotation_euler.x=.018*math.sin(phase-.3)
     if name=='parade':bone('UPPER_R').rotation_euler.x=.35*(1-math.cos(p));bone('FORE_R').rotation_euler.x=.18*(1-math.cos(p));bone('HAND_R').rotation_euler.z=.12*math.sin(p*3)
    if name=='greet':bone('SPINE').rotation_euler.x=-.12*envelope;bone('HEAD').rotation_euler.x=.10*envelope;bone('UPPER_R').rotation_euler.x=.30*envelope;bone('FORE_R').rotation_euler.x=.35*envelope
    if name=='celebrate':bone('HEAD').rotation_euler.x=.10*envelope;bone('UPPER_R').rotation_euler.x=.75*envelope;bone('FORE_R').rotation_euler.x=.45*envelope;bone('HAND_R').rotation_euler.z=.16*math.sin(p*2)*envelope
    if name=='interact':
     q=min(1,t/.36)if t<.36 else 1 if t<.73 else max(0,(1-t)/.27);q=q*q*(3-2*q);bone('HIPS').location.y=-.44*q
     for side in['R','L']:bone('UPLEG_'+side).rotation_euler.x=.95*q;bone('LEG_'+side).rotation_euler.x=-1.85*q;bone('FOOT_'+side).rotation_euler.x=.90*q
     bone('SPINE').rotation_euler.x=-.32*q;bone('CHEST').rotation_euler.x=-.10*q;bone('HEAD').rotation_euler.x=.18*q;bone('UPPER_R').rotation_euler.x=.30*q;bone('FORE_R').rotation_euler.x=.40*q;bone('HAND_R').rotation_euler.z=-.10*q;bone('UPPER_L').rotation_euler.x=.15*q;bone('FORE_L').rotation_euler.x=.40*q
     # Preserve actual ankle contact while changing the crouch, rather than
     # lowering the full model through the floor or leaving feet floating.
     bpy.context.view_layer.update();ankles=sum(bone('FOOT_'+s).matrix.translation.z for s in['R','L'])/2;bone('HIPS').location.y-=ankles-.23
   for b in rig.pose.bones:b.keyframe_insert('location',frame=frame+1,group=b.name);b.keyframe_insert('rotation_euler',frame=frame+1,group=b.name);b.keyframe_insert('scale',frame=frame+1,group=b.name)
  actions[name]=action
 for name,action in actions.items():
  rig.animation_data.action=None;track=rig.animation_data.nla_tracks.new();track.name=name;strip=track.strips.new(name,1,action);strip.action_frame_start=1;strip.action_frame_end=1+round(clips[name]*FPS);strip.name=name;track.mute=True
 rig.animation_data.action=actions['creature_idle'if beast else'idle'];return actions
def join_parts(rig,prefix):
 groups={}
 for ob in list(bpy.context.scene.objects):
  if ob.type=='MESH'and ob.parent==rig:groups.setdefault(ob.data.materials[0].name,[]).append(ob)
 for name,items in groups.items():
  if len(items)<2:continue
  bpy.ops.object.select_all(action='DESELECT')
  for ob in items:ob.select_set(True)
  bpy.context.view_layer.objects.active=items[0];bpy.ops.object.join();items[0].name=prefix+name
 bpy.ops.object.select_all(action='DESELECT')
def build():
 OUT.mkdir(parents=True,exist_ok=True);source=OUT/'editable.blend'
 if source.exists():
  old=OUT/'layout.json'
  if not old.exists()or json.loads(old.read_text(encoding='utf-8')).get('sourceSha256')!=sha(source):raise RuntimeError('Preserve changed editable Hagrid source; no automatic overwrite.')
  history=OUT/'history';history.mkdir(exist_ok=True);shutil.copy2(source,history/('editable-'+sha(source)[:12]+'.blend'))
 bpy.ops.wm.read_factory_settings(use_empty=True);scene=bpy.context.scene;scene.render.fps=FPS;scene.frame_start=1;scene.frame_end=121;root=A.empty('HAGRID_CHARACTER_ROOT');root['character']='Rubeus Hagrid, friendly film-inspired fan rendition';root['reference']='Official Harry Potter fact-file and film-image portraits';rig=hero_rig(root)
 M=[A.texture_material('HAGRID_WORN_BROWN_TWEED',(.25,.17,.105),.9,True),A.texture_material('HAGRID_WORN_LEATHER',(.105,.075,.048),.66),A.texture_material('HAGRID_WARM_SKIN',(.68,.45,.31),.58),A.texture_material('HAGRID_DARK_CURLY_HAIR',(.065,.035,.018),.63),detail_material(),A.texture_material('HAGRID_KNITTED_INNER_SHIRT',(.36,.32,.25),.93,True)]
 body(rig,M);face_and_hair(rig,M);join_parts(rig,'HAGRID_SKINNED_');baby,baby_rig=creature(M);join_parts(baby_rig,'BEAST_SKINNED_');prop=feed_prop(M);set_keys(rig,'HAGRID_',HERO_CLIPS);set_keys(baby_rig,'HAGRID_BEAST_',BEAST_CLIPS,True);scene.frame_set(1);bpy.context.view_layer.update();bpy.ops.wm.save_as_mainfile(filepath=str(source),check_existing=False)
 bpy.ops.object.select_all(action='DESELECT')
 for node in[root,*root.children_recursive,baby,*baby.children_recursive,prop,*prop.children_recursive]:node.select_set(True)
 rig.animation_data.action=None;baby_rig.animation_data.action=None
 bpy.ops.export_scene.gltf(filepath=str(OUT/'character.glb'),export_format='GLB',use_selection=True,export_yup=True,export_apply=False,export_animations=True,export_animation_mode='NLA_TRACKS',export_merge_animation='NLA_TRACK',export_anim_single_armature=False,export_anim_slide_to_zero=True,export_force_sampling=True,export_frame_range=False,export_skins=True,export_all_influences=False,export_texcoords=True,export_normals=True,export_materials='EXPORT',export_lights=False,export_cameras=False,export_extras=True)
 def statistics(part):
  rows=[]
  for ob in part.children_recursive:
   if ob.type=='MESH':ob.data.calc_loop_triangles();rows.append({'name':ob.name,'triangles':len(ob.data.loop_triangles),'uvSets':len(ob.data.uv_layers),'boneGroups':len(ob.vertex_groups)})
  return rows
 hero_stats=statistics(root);baby_stats=statistics(baby);layout={'schemaVersion':1,'id':'npc-hagrid','name':'海格','characterRoot':root.name,'upAxis':'Y','forwardAxis':'-Z','height':2.9,'radius':.65,'headSocket':'HAGRID_HEAD_SOCKET','handSocket':'HAGRID_HAND_R_SOCKET','walkSpeed':.8,'clips':{k:k for k in HERO_CLIPS},'clipDurations':HERO_CLIPS,'props':{'feed':{'root':'PROP_HAGRID_FEED','socketPosition':[0,0,0],'socketRotation':[0,0,0]}},'creature':{'root':'HAGRID_CREATURE_ROOT','name':'微翼幼兽','height':.65,'headSocket':'HAGRID_CREATURE_HEAD_SOCKET','mouthSocket':'HAGRID_CREATURE_MOUTH_SOCKET','clips':{'idle':'creature_idle','eat':'creature_eat','happy':'creature_happy'},'clipDurations':BEAST_CLIPS,'suggestedContactOffset':[-.63,0,-.72],'suggestedRotationY':math.pi},'source':'assets/production/world-v1/named-npcs/hagrid/editable.blend','sourceSha256':sha(source),'runtime':'assets/production/world-v1/named-npcs/hagrid/character.glb','runtimeSha256':sha(OUT/'character.glb'),'triangles':sum(m['triangles']for m in hero_stats),'creatureTriangles':sum(m['triangles']for m in baby_stats),'materialCount':6,'textureStats':{'originalAuthoredImages':18,'maximumSize':512},'runtimeIntegrated':False,'userApproved':False,'referenceURLs':['https://www.harrypotter.com/fact-file/characters-and-pets/rubeus-hagrid'],'sourceCredits':['New Blender-authored fan character, original mesh/UV/rig/animation and all baked texture pixels by this project.','Hagrid and Harry Potter characters and elements © & TM Warner Bros. Entertainment Inc.; publishing rights © J.K. Rowling. Not official licensed model artwork.','Official fact-file illustrated full body and film full-body/face photos were actually inspected; no reference-image pixels embedded in textures.','The small winged cub is an original friendly creature, not a cloned cat character.'],'interactionContact':{'crouchHoldSeconds':[1.08,2.19],'feedPalmExtendedSeconds':[1.08,2.19],'feedTouchSeconds':1.5,'durationSeconds':3,'note':'Both ankles compensated to the authored rest height during crouch; right hand reaches toward the small creature and returns.'}}
 write(OUT/'layout.json',layout);write(OUT/'report.json',{'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'stage':'authored-draft-exported-awaiting-render-and-runtime-review','sourceSha256':layout['sourceSha256'],'runtimeSha256':layout['runtimeSha256'],'runtimeBytes':(OUT/'character.glb').stat().st_size,'heroMeshes':hero_stats,'creatureMeshes':baby_stats,'heroClips':HERO_CLIPS,'creatureClips':BEAST_CLIPS,'actualBlenderRenders':[],'visualApproval':False,'sourceMetadataPreserved':True});print('HAGRID_BUILD',json.dumps({'source':layout['sourceSha256'],'glb':layout['runtimeSha256'],'bytes':(OUT/'character.glb').stat().st_size,'heroTriangles':layout['triangles'],'creatureTriangles':layout['creatureTriangles']}))
if __name__=='__main__':build()
