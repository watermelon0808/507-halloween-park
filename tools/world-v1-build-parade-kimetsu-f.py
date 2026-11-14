"""Reference-observed Demon Slayer parade actors, original Blender fan meshes.

Only specifically implemented costumes and physical identity props are built.
Official frame/figure photos are reference evidence, never runtime textures.
"""
from pathlib import Path
import bpy,importlib.util,json,math,sys
import numpy as np
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('_parade_tools',ROOT/'tools/world-v1-build-parade-cast-f.py');A=importlib.util.module_from_spec(spec);spec.loader.exec_module(A)
TAU=math.tau;BATCH=['tanjiro','nezuko','zenitsu','inosuke','giyu','rengoku','shinobu']
DESIGNS={
 'tanjiro':{'hair':(.12,.025,.025),'iris':(.32,.07,.10),'eye':.026,'rx':.111,'rz':.137,'brow':.006,'coat':'checks'},
 'nezuko':{'hair':(.025,.018,.024),'iris':(.61,.22,.31),'eye':.029,'rx':.106,'rz':.133,'brow':.003,'coat':'black'},
 'zenitsu':{'hair':(.72,.46,.075),'iris':(.45,.25,.08),'eye':.025,'rx':.112,'rz':.133,'brow':.004,'coat':'triangles'},
 'inosuke':{'hair':(.25,.20,.13),'iris':(.05,.40,.62),'eye':.044,'rx':.17,'rz':.19,'brow':.004},
 'giyu':{'hair':(.022,.028,.038),'iris':(.04,.22,.39),'eye':.019,'rx':.106,'rz':.142,'brow':.0045,'coat':'split'},
 'rengoku':{'hair':(.84,.52,.07),'iris':(.58,.15,.035),'eye':.023,'rx':.116,'rz':.144,'brow':.010,'coat':'flames'},
 'shinobu':{'hair':(.025,.018,.035),'iris':(.28,.16,.40),'eye':.028,'rx':.102,'rz':.132,'brow':.003,'coat':'butterfly'},
}

def ring(name,p,rx,rz,mat,bone='Head',thick=.006):return A.tube(name,[(p[0]+rx*math.cos(i*TAU/36),p[1],p[2]+rz*math.sin(i*TAU/36))for i in range(37)],thick,mat,bone,10,1)

def paint(mat,kind):
 im=next(n.image for n in mat.node_tree.nodes if n.type=='TEX_IMAGE'and n.image.name.endswith('_basecolor'))
 if im.packed_file:im.unpack(method='REMOVE')
 size=1024;u,v=np.meshgrid((np.arange(size)+.5)/size,(np.arange(size)+.5)/size);a=np.ones((size,size,4),np.float32)
 if kind=='checks':
  checks=(np.floor(u*12)+np.floor(v*7)).astype(int)%2;a[:,:,:3]=np.where(checks[:,:,None],np.array([.045,.30,.21]),np.array([.018,.025,.025]))
 elif kind=='triangles':
  a[:,:,:3]=np.stack([.79-.07*v,.28+.24*v,.035+.04*v],-1);x=(u*12)%1-.5;y=(v*7)%1;tri=(abs(x)<y*.26)&(y<.76)&(y>.18);a[tri,:3]=(.88,.84,.65)
 elif kind=='split':
  a[:,:,:3]=(.27,.05,.10);x=u*12;y=v*8;side=u>.5;row=np.floor(y/1.5);col=np.floor((x-(row%2)*.866)/1.732);best=np.full_like(u,1e6);dx=np.zeros_like(u);dy=np.zeros_like(u)
  for dr in[-1,0,1]:
   rr=row+dr
   for dc in[-1,0,1]:
    cx=(col+dc)*1.732+(rr%2)*.866;cy=rr*1.5;xx=x-cx;yy=y-cy;dist=xx*xx+yy*yy;near=dist<best;dx=np.where(near,xx,dx);dy=np.where(near,yy,dy);best=np.minimum(best,dist)
  angle=(np.arctan2(dy,dx)+TAU)%TAU;geom=np.floor(angle/(TAU/3)).astype(int)%3;colors=np.array([[.49,.40,.075],[.075,.30,.18],[.31,.34,.075]]);a[side,:3]=colors[geom[side]]
 elif kind=='flames':
  a[:,:,:3]=(.86,.85,.72);curve=.20+.09*np.sin(u*TAU*9)+.055*np.sin(u*TAU*17);hot=v<curve;a[hot,:3]=(.76,.12,.035);a[(v<curve-.045)&hot,:3]=(.91,.50,.04)
 elif kind=='butterfly':
  a[:,:,:3]=(.84,.83,.73);lower=v<.24;a[lower,:3]=np.stack([.71+.10*v[lower]/.24,.47+.23*v[lower]/.24,.55+.17*v[lower]/.24],-1);vein=(abs(np.sin(u*TAU*8+v*6))<.035)|(abs(np.sin(u*TAU*8-v*7))<.035);a[vein,:3]=(.13,.12,.15);edge=v<.055;a[edge,:3]=(.06,.075,.08);dots=edge&(abs(np.sin(u*TAU*18))<.28);a[dots,:3]=(.82,.83,.70)
 elif kind=='hemp':
  a[:,:,:3]=(.72,.37,.43);x=u*12;y=v*10;line=(abs((x%1)-.5)<.018)|(abs(((x+y)%1)-.5)<.025)|(abs(((x-y)%1)-.5)<.025);a[line,:3]=(.39,.17,.24)
 elif kind=='flame-hair':
  a[:,:,:3]=(.84,.52,.07);a[v>.65,:3]=(.69,.065,.025)
 else:raise RuntimeError('Unimplemented identity pattern '+kind)
 a[:,:,:3]*=(.985+.015*np.sin(u*TAU*83)*np.cos(v*TAU*91))[:,:,None];im.scale(size,size);im.pixels.foreach_set(a.ravel());im.save();im.pack()

def face(row,d,head,skin,ink,white,hairmat):
 rx,rz=d['rx'],d['rz'];profiles=[(head-rz,.046,.048,.005),(head-rz*.64,.075,.068,.008),(head-rz*.13,rx,.084,.005),(head+rz*.46,rx*.99,.082,0),(head+rz*.90,rx*.68,.061,-.006),(head+rz,.018,.017,-.008)]
 A.loft('individual sculpted anime jaw forehead',profiles,skin,'Head',sides=52)
 for sign,side in[(1,'L'),(-1,'R')]:
  x=sign*.043;z=head+.008;eh=d['eye'];iris=A.material(row['id']+'_observed_iris',d['iris'],.38)
  A.orb('almond white eye '+side,(x,.089,z),(.036,.0045,eh),white,'Head',32,18);A.orb('colored iris '+side,(x,.0935,z),(.018,.0025,eh*.84),iris,'Head',26,16);A.orb('dark narrow pupil '+side,(x,.096,z),(.007,.0015,eh*.65),ink,'Head',22,14);A.orb('eye reflected catchlight '+side,(x-.006,.098,z+.009),(.003,.001,.004),white,'Head',14,8)
  A.face_line('curved upper eyelash '+side,[(x-.034,.089,z+.008),(x,.099,z+eh+.003),(x+.034,.088,z+.009)],ink,.003)
  brow=[(x-sign*.030,.084,z+.047),(x,.089,z+.057),(x+sign*.032,.079,z+.045)]
  if row['id']=='rengoku':brow=[(x-sign*.033,.09,z+.046),(x,.098,z+.068),(x+sign*.036,.075,z+.050)]
  A.face_line('specific brow shape '+side,brow,ink if row['id']=='rengoku'else hairmat,d['brow'])
  A.orb('ear volume '+side,(sign*(rx+.005),-.003,head-.008),(.023,.016,.039),skin,'Head',24,16);A.face_line('ear inner fold '+side,[(sign*(rx+.006),.014,head+.01),(sign*(rx+.012),.016,head-.02)],ink,.002)
 A.mesh('small sculpted nose',[(-.010,.080,head-.03),(.010,.080,head-.03),(0,.115,head-.043),(0,.080,head+.005)],[(0,1,2),(0,2,3),(1,3,2)],skin,'Head');A.face_line('friendly closed mouth',[(-.026,.079,head-.080),(0,.094,head-.086),(.026,.079,head-.080)],ink,.0025)
 return profiles

def hair_cap(row,d,head,profiles,hairmat):
 id=row['id'];rx,rz=d['rx'],d['rz'];verts=[];faces=[];uv=[]
 # A complete crown follows the same loft as the real head, preventing the
 # scalp-through-shell error seen and fixed in the previous source batch.
 for i in range(25):
  for j in range(56):
   a=j/56*TAU;front=max(0,math.sin(a));bottom=head+rz*(-.75+(1.65 if id=='kokushibo'else 1.15)*front);z=head+rz+.014+(bottom-head-rz-.014)*i/24;r=(z-head)/rz
   width=float(np.interp(z,[p[0]for p in profiles],[p[1]for p in profiles]))+.012;depth=float(np.interp(z,[p[0]for p in profiles],[p[2]for p in profiles]))+.013
   if r>1:width=depth=max(.002,.035*(1-(r-1)/(.014/rz)))
   verts.append((width*math.cos(a),depth*math.sin(a)-.007,z));uv.append((j/56,i/24))
 for i in range(24):
  for j in range(56):a=i*56+j;b=i*56+(j+1)%56;faces.append((a,b,b+56,a+56))
 A.mesh('closed cut and styled scalp cap',verts,faces,hairmat,'Head',uv);A.orb('complete closed hairstyle crown',(0,-.006,head+rz*.64),(rx*.79,.079,rz*.50),hairmat,'Head',36,22)
def hair(row,d,head,profiles,hairmat):
 id=row['id'];rx,rz=d['rx'],d['rz'];hair_cap(row,d,head,profiles,hairmat)
 if id=='zenitsu':
  orange=A.material('zenitsu_orange_hair_tips',(.65,.20,.035))
  for i in range(13):
   a=i/12*math.pi*1.75+.65;x=rx*math.cos(a);y=.095*math.sin(a);p=(x,y,head+rz*.5);end=(x*1.17,y*1.20,head-rz*(.08 if y>.025 else.55))
   if y>.025:end=(end[0],end[1],head+.050)
   A.tube('cut golden straight hair lock '+str(i),[p,(x*1.08,y*1.12,head+.070 if y>.025 else head+.005),end],[.025,.027,.007],hairmat,'Head',14,5);A.tube('actual orange lower hair edge '+str(i),[(end[0]*.98,end[1]*.98,end[2]+.018),end],[.020,.006],orange,'Head',14,3)
 elif id=='nezuko':
  orange=A.material('nezuko_orange_hair_ends',(.57,.20,.07))
  for i in range(13):
   a=math.pi*(i/12*1.4+.8);x=rx*math.cos(a);y=.095*math.sin(a);xx=x*1.5;yy=min(.03,y-.025)
   A.tube('long independently flowing black hair '+str(i),[(x,y,head+.055),(xx,yy,head-.18),(xx+.025*math.sin(i),yy-.025,head-.40),(xx,yy-.01,head-.59)],[.035,.045,.040,.026],hairmat,'Head',16,7);A.tube('visible burnt orange hair tip '+str(i),[(xx,yy-.01,head-.55),(xx-.018,yy-.035,head-.68)],[.030,.002],orange,'Head',14,5)
  pink=A.material('nezuko_pink_hair_ribbon',(.65,.29,.37))
  for s in[-1,1]:A.orb('small pink temple ribbon loop '+str(s),(.107+s*.018,.045,head+.058),(.025,.008,.016),pink,'Head',22,14)
 else:
  red=A.material('rengoku_red_hair_tips',(.66,.07,.025))if id=='rengoku'else A.material('shinobu_violet_hair_tips',(.22,.10,.33))if id=='shinobu'else hairmat
  count=15 if id in['rengoku','tanjiro']else 11
  for i in range(count):
   a=i/count*TAU;x=rx*math.cos(a);y=.085*math.sin(a);front=y>.03;length=.10 if id=='tanjiro'else.29 if id=='rengoku'else.13
   start=(x*.75,y*.75,head+rz*.62);mid=(x*1.08,y*1.10,head+rz*.38);end=(x*(1.35 if id!='shinobu'else 1.10),y*1.22,head+rz*.35-length)
   if id=='tanjiro':mid=(x*1.15,y*1.1,head+rz*.85);end=(x*1.40,y*1.3,head+rz*(.85 if not front else.60))
   elif front and abs(x)<.084:mid=(x*1.08,y*1.10,head+.105);end=(x*1.22,y*1.20,head+.060)
   A.tube('sculpted specific tapered hair lock '+str(i),[start,mid,end],[.025,.031,.0015],hairmat,'Head',14,6)
   if red!=hairmat:A.tube('observed dyed or flame hair edge '+str(i),[(mid[0]*.98,mid[1]*.98,mid[2]-.015),end],[.025,.001],red,'Head',12,4)
  if id in['giyu','shinobu']:
   A.tube('actual gathered rear hair',[(0,-.09,head+.05),(0,-.16,head+.04),(.01,-.17,head-.13),(.035,-.14,head-.22)],[.04,.07,.055,.008],hairmat,'Head',20,7)
  if id=='rengoku':
   for i in range(13):
    a=i/12*math.pi;start=(rx*.70*math.cos(a),-.025,head+rz*.70*math.sin(a));mid=(rx*1.10*math.cos(a),-.015,head+rz*1.10*math.sin(a));end=(rx*1.60*math.cos(a),-.005,head+rz*1.60*math.sin(a));A.tube('radiating golden flame crown '+str(i),[start,mid,end],[.028,.028,.001],hairmat,'Head',14,5);A.tube('real red flame crown tip '+str(i),[mid,end],[.024,.001],red,'Head',12,4)
  if id=='giyu':
   for s in[-1,1]:A.tube('long side black fringe '+str(s),[(s*.08,.045,head+.10),(s*.105,.08,head+.04),(s*.091,.095,head-.025)],[.025,.022,.001],hairmat,'Head',14,5)
  if id=='shinobu':
   violet=A.material('shinobu_butterfly_purple',(.35,.24,.47));mint=A.material('shinobu_butterfly_mint',(.39,.58,.45))
   for s in[-1,1]:
    A.panel('three dimensional butterfly hair wing '+str(s),[(0,-.10,head+.11),(s*.13,-.10,head+.22),(s*.13,-.10,head+.13),(s*.07,-.10,head+.04)],mint,'Head',.009);A.tube('violet butterfly wing rim '+str(s),[(0,-.10,head+.11),(s*.13,-.10,head+.22),(s*.13,-.10,head+.13),(s*.07,-.10,head+.04)],.008,violet,'Head',10,3)

def coat(row,kind,shoulder,hips,breadth,material):
 low=hips-.17 if kind not in['flames','black']else hips-.34;verts=[];faces=[];uv=[];rings=[(low,breadth*1.48,.19),(hips,breadth*1.31,.16),(shoulder-.08,breadth*1.30,.135),(shoulder+.005,breadth*.82,.10)]
 for i,(z,rx,ry)in enumerate(rings):
  for j in range(65):
   a=math.pi/2+.34+j/64*(TAU-.68);f=1+.02*math.sin(a*9+z*4);verts.append((rx*math.cos(a)*f,ry*math.sin(a)*f-.005,z));uv.append((j/64,(z-low)/.84))
 for i in range(3):
  for j in range(64):a=i*65+j;faces.append((a,a+1,a+66,a+65))
 def weights(p):
  t=max(0,min(1,(shoulder-.16-p[2])/max(.1,shoulder-.16-low)));return {'Chest':1-t,'Coat_L'if p[0]>=0 else'Coat_R':t}
 o=A.mesh('actual open front flowing '+kind+' haori',verts,faces,material,'Chest',uv,weights);solid=o.modifiers.new('Real coat cloth thickness','SOLIDIFY');solid.thickness=.012;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_move_up(modifier=solid.name);bpy.ops.object.modifier_apply(modifier=solid.name)
 for sign,side in[(1,'L'),(-1,'R')]:
  elbow=(sign*breadth*1.38,.01,shoulder-.23);sm=material
  if kind=='split'and sign<0:sm=A.material('giyu_solid_burgundy_half',(.27,.05,.10))
  if kind=='flames':continue
  crown=A.orb('rounded continuous haori sleeve head '+side,(sign*breadth*.97,0,shoulder-.055),(.090,.087,.075),sm,'Arm_'+side,28,18);sleeve=A.tube('wide real hanging haori sleeve '+side,[(sign*breadth,0,shoulder-.04),elbow],[.094,.084],sm,'Arm_'+side,28,8)
  if sm==material:
   for item in[crown,sleeve]:
    for loop in item.data.loops:
     p=item.data.vertices[loop.vertex_index].co;uv=item.data.uv_layers.active.data[loop.index].uv;uv.x=(.52+uv.x*.45)if kind=='split'else uv.x*.40;uv.y=(p.z-low)/.84
 return low

def hand(p,side,skin):
 x,y,z=p;A.orb('real relaxed palm '+side,(x,y+.012,z-.025),(.032,.024,.042),skin,'Fore_'+side,24,16)
 for j in range(4):A.tube('separate fingertip '+side+str(j),[(x+(j-1.5)*.013,y+.012,z-.050),(x+(j-1.5)*.014,y+.022,z-.102+abs(j-1.5)*.010)],[.008,.0055],skin,'Fore_'+side,10,4)
 sign=1 if side=='L'else-1;A.tube('separate opposable thumb '+side,[(x+sign*.023,y+.018,z-.015),(x+sign*.048,y+.032,z-.044)],[.012,.006],skin,'Fore_'+side,10,4)

def sword(row,hips,navy,ivory,gold,red):
 id=row['id'];x=-.22;bottom=(x-.15,-.035,hips-.47);top=(x,.015,hips+.13)
 A.tube('closed dark decorative sword sheath',[bottom,top],[.022,.022],navy,'Hips',14,7);A.tube('woven sword handle',[(x,.015,hips+.14),(x+.045,.030,hips+.34)],[.020,.018],ivory,'Hips',14,6)
 for i in range(8):
  p=(x+i*.0056,.016+i*.0018,hips+.15+i*.023);A.tube('eight real hilt braid wraps '+str(i),[(p[0]-.020,p[1]-.016,p[2]),(p[0]+.020,p[1]+.016,p[2]+.013)],.003,navy,'Hips',8,3)
 A.orb('specific hand guard',(x,.015,hips+.13),(.054,.044,.008),gold if id!='giyu'else red,'Hips',28,12)

def model(row):
 id=row['id'];d=DESIGNS[id];h=row['height'];head=h-d['rz']*.94;shoulder=h-.30;hips=h*.51;knee=h*.265;breadth=h*(.115 if id=='inosuke'else.10);defs=[('Root',(0,0,0),(0,0,.1),None),('Hips',(0,0,hips),(0,0,hips+.10),'Root'),('Spine',(0,0,hips+.10),(0,0,shoulder-.12),'Hips'),('Chest',(0,0,shoulder-.12),(0,0,shoulder),'Spine'),('Head',(0,0,shoulder),(0,0,head+.10),'Chest')]
 for sign,side in[(1,'L'),(-1,'R')]:
  elbow=(sign*breadth*1.38,.01,shoulder-h*.15);wrist=(sign*breadth*1.48,.030,shoulder-h*.28);defs.extend([('Arm_'+side,(sign*breadth,0,shoulder),elbow,'Chest'),('Fore_'+side,elbow,wrist,'Arm_'+side),('Leg_'+side,(sign*h*.052,0,hips),(sign*h*.052,.01,knee),'Hips'),('Shin_'+side,(sign*h*.052,.01,knee),(sign*h*.052,0,.09),'Leg_'+side),('Coat_'+side,(sign*.10,-.04,hips),(sign*.17,-.08,hips-.25),'Hips')])
 A.rig(row,defs);skin=A.material(id+'_skin',(.74,.55,.39)if id!='nezuko'else(.80,.63,.49));ink=A.material('kimetsu_soft_ink',(.018,.022,.027),.7);white=A.material('kimetsu_ivory',(.84,.83,.73));navy=A.material('kimetsu_corps_near_black',(.032,.035,.043));gold=A.material('kimetsu_brass',(.57,.38,.10),.38);red=A.material('kimetsu_deep_red',(.43,.055,.055));hairmat=A.material(id+'_hair',d['hair']);pink=A.material('kimetsu_pink_cloth',(.65,.32,.39))
 if id!='inosuke':
  if id=='rengoku':paint(hairmat,'flame-hair')
  profiles=face(row,d,head,skin,ink,white,hairmat);hair(row,d,head,profiles,hairmat)
  A.tube('actual neck',[(0,0,shoulder-.025),(0,0,head-d['rz']+.02)],[.042,.038],skin,'Head',22,5)
 else:
  fur=A.material('inosuke_grey_brown_boar_fur',(.39,.33,.25));muzzle=A.material('inosuke_pink_nose',(.57,.20,.29));darkfur=A.material('inosuke_dark_eye_socket',(.18,.14,.105));blueeye=A.material('inosuke_blue_mask_eyes',(.09,.48,.68),.35)
  A.orb('actual large wild boar mask head',(0,.015,head),(.198,.17,.204),fur,'Head',52,30);A.orb('projecting pink boar muzzle',(0,.190,head-.05),(.091,.066,.068),muzzle,'Head',36,22)
  for sign,side in[(1,'L'),(-1,'R')]:
   A.orb('boar nostril '+side,(sign*.033,.249,head-.055),(.016,.007,.021),darkfur,'Head',22,14);A.orb('deep boar eye surround '+side,(sign*.097,.155,head+.033),(.063,.022,.067),darkfur,'Head',30,20);A.orb('large blue boar mask eye '+side,(sign*.097,.175,head+.033),(.048,.015,.053),blueeye,'Head',30,20);A.orb('mask dark pupil '+side,(sign*.097,.190,head+.033),(.020,.004,.028),ink,'Head',24,16);A.orb('boar mask catchlight '+side,(sign*.107,.196,head+.05),(.006,.003,.007),white,'Head',16,10)
   A.panel('pointed boar ear '+side,[(sign*.11,0,head+.11),(sign*.22,-.02,head+.27),(sign*.21,.035,head+.10)],fur,'Head',.020);A.panel('pink inner mask ear '+side,[(sign*.145,.01,head+.12),(sign*.208,-.005,head+.235),(sign*.195,.04,head+.13)],muzzle,'Head',.008);A.tube('one real ivory boar tusk '+side,[(sign*.083,.19,head-.075),(sign*.112,.20,head-.006),(sign*.11,.19,head+.025)],[.018,.012,.001],white,'Head',14,6)
  for i in range(24):a=i/24*TAU;A.tube('individual bristling boar mask tuft '+str(i),[(.17*math.cos(a),.015,head+.17*math.sin(a)),(.225*math.cos(a),.025,head+.225*math.sin(a))],[.027,.001],fur,'Head',12,4)
  A.loft('sculpted muscular bare torso',[(hips-.03,.12,.075,0),(hips+.15,.12,.08,0),(shoulder-.12,breadth*.96,.102,0),(shoulder-.01,breadth*.87,.087,0),(shoulder+.03,.055,.045,0)],skin,'Spine',sides=48)
  for s in[-1,1]:
   A.orb('defined pectoral muscle '+str(s),(s*.077,.075,shoulder-.14),(.092,.044,.070),skin,'Chest',30,20)
   for j in range(3):A.orb('defined abdominal muscle '+str(s)+str(j),(s*.043,.076,hips+.10+j*.065),(.046,.024,.035),skin,'Spine',24,16)
  A.tube('neck beneath real boar mask',[(0,0,shoulder-.015),(0,0,head-.13)],[.052,.045],skin,'Head',22,5)
 kimono=id=='nezuko';uniform=navy
 if kimono:
  cloth=A.material('nezuko_hemp_pattern',(.69,.34,.41));paint(cloth,'hemp');A.loft('overlapping long pink patterned kimono',[(.26,.21,.14,0),(hips-.10,.17,.11,0),(hips+.10,.14,.10,0),(shoulder-.03,breadth,.095,0),(shoulder+.015,.055,.045,0)],cloth,'Spine',folds=.012,sides=56);A.loft('actual red checkered wide obi',[(hips-.005,.168,.118,0),(hips+.15,.163,.116,0)],red,'Hips',sides=48)
  for x in[-.13,-.06,.01,.08]:A.panel('white obi check '+str(x),[(x,.123,hips+.02),(x+.06,.123,hips+.02),(x+.06,.123,hips+.08),(x,.123,hips+.08)],white,'Hips',.004)
  A.tube('orange obi cord',[(-.17,.05,hips+.09),(0,.135,hips+.09),(.17,.05,hips+.09)],.007,A.material('nezuko_obi_orange',(.70,.23,.055)),'Hips',10,5)
 elif id!='inosuke':
  A.loft('tailored corps jacket with waist',[(hips-.055,h*.105,.09,0),(hips+.06,h*.09,.075,0),(shoulder-.07,breadth,.092,0),(shoulder+.020,.055,.045,0)],navy,'Spine',folds=.012,sides=48)
  A.loft('white stand collar',[(shoulder-.005,.057,.047,0),(shoulder+.041,.054,.045,0)],white,'Chest',sides=36);A.loft('dark collar center',[(shoulder+.001,.048,.049,.002),(shoulder+.037,.046,.047,.002)],navy,'Chest',sides=36)
  for j in range(4):A.orb('four corps brass buttons '+str(j),(0,.096,shoulder-.07-j*.095),(.009,.004,.009),gold,'Chest',16,12)
  A.loft('white leather waist belt',[(hips+.015,h*.111,.101,0),(hips+.054,h*.111,.101,0)],white,'Hips',sides=40);A.panel('rectangular belt buckle',[(-.024,.111,hips+.012),(.024,.111,hips+.012),(.024,.111,hips+.057),(-.024,.111,hips+.057)],gold,'Hips',.006)
 for sign,side in[(1,'L'),(-1,'R')]:
  x=sign*h*.052
  if not kimono:
   A.tube('loose upper trouser with knee '+side,[(x,0,hips),(x,.005,hips-.20),(x,.015,knee)],[h*.071,h*.074,h*.052],navy,'Leg_'+side,28,8);A.tube('lower trouser tucked into wraps '+side,[(x,.015,knee),(x,0,.16)],[h*.052,h*.035],navy,'Shin_'+side,24,7)
  else:A.tube('lower leg beneath kimono '+side,[(x,0,.35),(x,0,.10)],[.034,.028],skin,'Shin_'+side,20,6)
  wraps=white if id in['tanjiro','giyu','shinobu']else A.material('zenitsu_ochre_leg_wrap',(.71,.28,.055))if id=='zenitsu'else red if id=='rengoku'else navy
  A.tube('fitted lower leg gaiter '+side,[(x,0,.34),(x,0,.11)],[.047,.038],wraps,'Shin_'+side,24,7)
  for j in range(6):A.tube('six visible cloth wrap bindings '+side+str(j),[(x-.041,0,.13+j*.031),(x,.043,.133+j*.031),(x+.041,0,.135+j*.031)],.003,white if id!='inosuke'else hairmat,'Shin_'+side,8,4)
  A.orb('real dark sandal sole '+side,(x,.035,.038),(.059,.118,.025),navy,'Shin_'+side,28,16);A.orb('white tabi or bare toes '+side,(x,.046,.068),(.045,.091,.027),skin if id in['inosuke','nezuko']else white,'Shin_'+side,28,16);A.tube('sandal cross strap '+side,[(x-.050,.025,.08),(x,.11,.084),(x+.050,.025,.08)],.010,red if id in['nezuko','rengoku']else navy,'Shin_'+side,10,5)
  elbow=(sign*breadth*1.38,.01,shoulder-h*.15);wrist=(sign*breadth*1.48,.030,shoulder-h*.28);sleeve=skin if id=='inosuke'else cloth if kimono else navy
  A.orb('anatomical closed shoulder '+side,(sign*breadth*.97,0,shoulder-.052),(.067,.065,.066),sleeve,'Arm_'+side,28,18);A.tube('tapered upper arm sleeve '+side,[(sign*breadth,0,shoulder-.03),elbow],[.064,.048],sleeve,'Arm_'+side,24,7);A.tube('weighted forearm or cuff '+side,[elbow,wrist],[.047,.025],sleeve,'Fore_'+side,24,7);hand(wrist,side,skin)
 if d.get('coat'):
  kind=d['coat'];cm=A.material(id+'_observed_haori',(.025,.021,.026)if kind=='black'else(.76,.76,.65));
  if kind!='black':paint(cm,kind)
  coat(row,kind,shoulder,hips,breadth,cm)
 if id!='inosuke':A.fuse_parts(navy,.007)
 A.fuse_parts(skin,.006)
 if id=='tanjiro':
  A.panel('non bloody old forehead birthmark',[(-.102,.075,head+.051),(-.034,.094,head+.054),(-.020,.082,head+.109),(-.063,.075,head+.124),(-.099,.064,head+.112)],red,'Head',.002)
  for s in[-1,1]:
   A.tube('earring actual thin hanger '+str(s),[(s*.118,.008,head-.022),(s*.129,.015,head-.085)],.003,gold,'Head',8,4);A.panel('rectangular hanafuda earring '+str(s),[(s*.129-.016,.024,head-.075),(s*.129+.016,.024,head-.075),(s*.129+.016,.024,head-.145),(s*.129-.016,.024,head-.145)],white,'Head',.004);A.orb('earring small red medallion '+str(s),(s*.129,.028,head-.092),(.011,.002,.012),red,'Head',18,12)
  wood=A.material('tanjiro_weathered_wood_box',(.25,.13,.065));A.loft('real wooden carried box',[(hips-.015,.17,.075,-.18),(shoulder+.02,.17,.075,-.18)],wood,'Spine',sides=4)
  for z in[hips+.02,hips+.09,hips+.17,hips+.25,shoulder]:A.tube('back box horizontal slat '+str(z),[(-.165,-.255,z),(.165,-.255,z)],.008,gold,'Spine',8,3)
  for s in[-1,1]:A.tube('box white shoulder strap '+str(s),[(s*.13,-.20,shoulder),(s*.14,.085,shoulder-.04),(s*.12,.105,hips+.12)],.010,white,'Chest',10,6)
 if id=='nezuko':
  bamboo=A.material('nezuko_real_green_bamboo',(.17,.34,.12));A.tube('actual thin green mouth bamboo',[(-.083,.114,head-.065),(.083,.114,head-.065)],[.026,.026],bamboo,'Head',22,7)
  for x in[-.065,.065]:ring('bamboo end growth ring '+str(x),(x,.115,head-.065),.024,.025,A.material('bamboo_pale_node',(.30,.47,.19)),'Head',.003)
 if id=='inosuke':
  fur=A.material('inosuke_waist_fur',(.30,.17,.075))
  for i in range(48):a=i/48*TAU;x=.18*math.cos(a);y=.12*math.sin(a);A.tube('waist pelt actual tapered lock '+str(i),[(x,y,hips+.10),(x*1.2,y*1.2,hips+.035),(x*1.32,y*1.32,hips-.10-(i%3)*.013)],[.029,.032,.001],fur,'Hips',12,5)
  for s in[-1,1]:A.tube('two wrapped harmless ceremonial blade sheaths '+str(s),[(s*.26,-.02,hips-.49),(s*.20,-.03,hips+.18)],[.025,.025],white,'Hips',16,7)
 elif id!='nezuko':sword(row,hips,navy,white,gold,red)
 A.CTX['socketPoints']=((0,.005,head),(0,.12 if id!='inosuke'else.26,head-.07))

A.RECIPES.update({k:model for k in BATCH});A.BATCH=BATCH
if __name__=='__main__':
 if A.args.render_only:A.render()
 else:A.build()
