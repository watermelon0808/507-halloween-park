"""Distinct reference-viewed Ghibli guests; shared authoring utilities only."""
from pathlib import Path
import bpy,importlib.util,json,math,sys
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('_parade_tools',ROOT/'tools/world-v1-build-parade-cast-f.py');A=importlib.util.module_from_spec(spec);spec.loader.exec_module(A)
TAU=math.tau;BATCH=['yubaba','zeniba','kamaji','haku','catbus','forest-spirit','yakul']

def sockets(head,mouth):A.CTX['socketPoints']=(head,mouth)
def ring(name,p,rx,rz,mat,bone='Head',thick=.012):return A.tube(name,[(p[0]+rx*math.cos(i*TAU/40),p[1],p[2]+rz*math.sin(i*TAU/40))for i in range(41)],thick,mat,bone,10,1)
def hand(name,p,mat,bone='Arm_L',scale=1):
 x,y,z=p;A.orb(name+' actual palm',p,(.065*scale,.044*scale,.07*scale),mat,bone,24,14)
 for j in range(4):A.tube(name+' separate finger '+str(j),[(x+(j-1.5)*.028*scale,y+.018*scale,z-.025*scale),(x+(j-1.5)*.030*scale,y+.045*scale,z-(.12-abs(j-1.5)*.015)*scale)],[.014*scale,.009*scale],mat,bone,10,4)
 A.tube(name+' distinct thumb',[(x+.05*scale,y,z+.02*scale),(x+.09*scale,y+.04*scale,z-.035*scale)],[.022*scale,.012*scale],mat,bone,12,4)

def granny(row):
 zen=row['id']=='zeniba';A.simple_rig(row,.65,1.25,.45,.24)
 skin=A.material('granny_warm_skin',(.65,.43,.27));blue=A.material('granny_heavy_blue_gown',(.055,.17,.29));hair=A.material('granny_ivory_updo',(.72,.73,.62));dark=A.material('granny_soft_wrinkle',(.22,.105,.065));ink=A.material('ink',(.012,.015,.018),.3);gold=A.material('granny_gold',(.75,.48,.09),.4);purple=A.material('granny_purple_makeup',(.30,.23,.46));red=A.material('granny_ruby',(.48,.045,.075),.3)
 A.loft('wide heavy blue dress',[(.05,.34,.25,0),(.18,.42,.29,0),(.40,.35,.27,0),(.65,.31,.23,0),(.77,.18,.15,0)],blue,folds=.028,sides=56)
 A.orb('specific huge old head',(0,.04,1.08),(.48,.30,.38),skin,'Head',56,32);A.orb('long hooked bridge',(0,.30,1.05),(.11,.22,.21),skin,'Head',36,24);A.orb('curved downturned nose tip',(0,.47,.95),(.12,.12,.11),skin,'Head',32,20)
 for sign,side in[(1,'L'),(-1,'R')]:
  A.orb('aged cheek '+side,(sign*.27,.26,.96),(.19,.09,.15),skin,'Head',32,20);A.orb('low cheek and jowl '+side,(sign*.20,.23,.83),(.21,.09,.12),skin,'Head',32,20)
  A.orb('large violet eyelid '+side,(sign*.21,.285,1.15),(.19,.040,.12),purple,'Head',36,20);A.orb('actual almond eye '+side,(sign*.21,.321,1.13),(.16,.025,.071),A.material('eye_white',(.83,.82,.71),.4),'Head',36,20);A.orb('brown iris '+side,(sign*.18,.347,1.12),(.047,.012,.058),dark,'Head',28,16);A.orb('small pupil '+side,(sign*.18,.359,1.12),(.022,.008,.032),ink,'Head',24,12)
  A.face_line('arched silver eyebrow '+side,[(sign*.09,.29,1.25),(sign*.20,.29,1.30),(sign*.32,.25,1.25)],hair,.022)
  for i in range(5):A.face_line('upper eyelash '+side+str(i),[(sign*(.12+i*.04),.345,1.17),(sign*(.11+i*.045),.34,1.215)],ink,.005)
  for i in range(3):A.face_line('under eye age crease '+side+str(i),[(sign*.12,.322,1.01-i*.032),(sign*.25,.327,.99-i*.032),(sign*.36,.275,1.035-i*.035)],dark,.004)
  A.tube('blue puff sleeve '+side,[(sign*.31,0,.70),(sign*.46,.01,.61),(sign*.50,.06,.43)],[.15,.17,.10],blue,'Arm_'+side,28,6);A.tube('actual continuous wrist '+side,[(sign*.50,.06,.48),(sign*.50,.11,.32)],[.063,.055],skin,'Arm_'+side,20,5);hand('bony jeweled hand '+side,(sign*.50,.11,.31),skin,'Arm_'+side,1.25)
  for j in range(3):A.orb('large gem ring '+side+str(j),(sign*.50+(j-1)*.034,.153,.285),(.027,.018,.029),[red,gold,A.material('granny_emerald',(.10,.43,.10),.35)][j],'Arm_'+side,20,12)
  A.orb('gold disc earring '+side,(sign*.49,.025,1.09),(.10,.04,.11),gold,'Head',28,18)
  A.orb('low round black shoe '+side,(sign*.18,.12,.06),(.12,.21,.07),ink,'Leg_'+side,28,16)
 A.orb('forehead rose birthmark',(0,.317,1.31),(.052,.017,.063),A.material('granny_forehead_pink',(.63,.28,.20)),'Head',28,16)
 A.face_line('patient closed mouth',[(-.16,.32,.84),(0,.359,.82),(.16,.32,.84)],dark,.009)
 for z,w in[(1.37,.10),(1.40,.07)]:A.face_line('forehead crease '+str(z),[(-w,.26,z),(0,.28,z-.02),(w,.26,z)],dark,.005)
 # Broad swept silver side rolls and a rear bun, rather than a generic sphere.
 for i in range(13):
  a=(i/12)*math.pi;x=.54*math.cos(a);z=1.28+.29*math.sin(a);A.orb('swept silver hair roll '+str(i),(x,-.02,z),(.18,.24,.23),hair,'Head',28,18)
 A.orb('back coiled bun',(0,-.25,1.40),(.30,.22,.24),hair,'Head',36,22)
 for i in range(9):a=i/8*math.pi;A.face_line('updo carved sweep '+str(i),[(.52*math.cos(a),.13,1.27+.26*math.sin(a)),(.50*math.cos(a+.1),.10,1.38+.29*math.sin(a))],A.material('granny_hair_fine_shadows',(.49,.51,.44)),.006)
 A.orb('gold setting of ruby neck brooch',(0,.245,.73),(.08,.026,.075),gold,'Spine',28,16);A.orb('ruby neck brooch',(0,.272,.73),(.06,.018,.055),red,'Spine',24,16)
 A.fuse_parts(skin,.012);A.fuse_parts(hair,.014);A.fuse_parts(blue,.014)
 if zen:
  silver=A.material('zeniba_thin_spectacles',(.40,.35,.25),.4)
  for x in[-.19,.19]:ring('small reading spectacles '+str(x),(x,.378,1.11),.12,.075,silver,thick=.006)
  A.face_line('spectacle nose bridge',[(-.07,.38,1.13),(0,.40,1.15),(.07,.38,1.13)],silver,.006)
  basket=A.material('zeniba_woven_basket',(.42,.26,.09));o=A.loft('woven knitting basket',[(.07,.13,.09,.17),(.16,.16,.11,.17),(.26,.16,.11,.17)],basket,'Arm_L',sides=36)
  for v in o.data.vertices:v.co.x+=.50
  A.tube('basket handle actually in left hand',[(.35,.17,.25),(.37,.14,.35),(.50,.11,.37),(.63,.14,.35),(.65,.17,.25)],.014,basket,'Arm_L',12,5)
  for i in range(4):A.orb('colored yarn ball '+str(i),(.50+(i%2-.5)*.11,.14+(i//2)*.08,.27),(.05,.05,.05),[purple,blue,red,hair][i],'Arm_L',20,12)
  for x in[.45,.53]:A.tube('actual knitting needle '+str(x),[(x,.16,.25),(x+.06,.18,.42)],.006,gold,'Arm_L',10,3)
 sockets((0,.04,1.08),(0,.36,.83))

def kamaji(row):
 defs=[('Root',(0,0,0),(0,0,.1),None),('Spine',(0,0,.50),(0,0,.9),'Root'),('Head',(0,.1,.9),(0,.15,1.35),'Spine')]
 for side,sign in[('L',1),('R',-1)]:
  defs.append(('Leg_'+side,(sign*.21,0,.52),(sign*.33,.02,.08),'Root'))
  for i in range(3):name='Arm_'+side if i==0 else'Arm_'+str(i)+side;defs.append((name,(sign*.23,0,.86-i*.14),(sign*(.84+i*.16),.12,.70-i*.14),'Spine'))
 A.rig(row,defs);skin=A.material('kamaji_aged_skin',(.61,.40,.23));coat=A.material('kamaji_charcoal_workwear',(.09,.075,.10));beard=A.material('kamaji_grey_bristle',(.38,.35,.28));ink=A.material('ink',(.012,.015,.018),.22);silver=A.material('kamaji_lens_rim',(.22,.23,.24),.35)
 A.orb('hunched oval working torso',(0,-.06,.64),(.29,.25,.29),coat,'Spine',40,24);A.orb('bald tilted old head',(0,.12,1.15),(.20,.17,.25),skin,'Head',40,24);A.orb('large round nose',(0,.30,1.12),(.10,.10,.075),skin,'Head',32,18)
 for sign,side in[(1,'L'),(-1,'R')]:
  A.orb('round black spectacle lens '+side,(sign*.12,.268,1.26),(.105,.023,.11),ink,'Head',36,20);ring('round metal spectacle rim '+side,(sign*.12,.291,1.26),.109,.113,silver,thick=.009)
  A.tube('bent narrow working leg '+side,[(sign*.16,-.02,.50),(sign*.31,-.03,.26),(sign*.34,.08,.08)],[.075,.06,.044],coat,'Leg_'+side,20,5);A.orb('flat work sandal '+side,(sign*.34,.14,.05),(.08,.16,.04),beard,'Leg_'+side,28,14)
  for i in range(3):
   bone='Arm_'+side if i==0 else'Arm_'+str(i)+side;p=(sign*(.84+i*.16),.12,.70-i*.14);A.tube('one of six long continuous arms '+bone,[(sign*.23,0,.86-i*.14),(sign*.54,-.04,.67-i*.13),p],[.055,.048,.03],coat,bone,18,7);hand('fine long worker hand '+bone,p,skin,bone,.65)
  for i in range(6):
   a=i/5;A.tube('wide moustache bristle '+side+str(i),[(sign*.035,.29,1.10),(sign*(.16+a*.16),.32,1.04-a*.02),(sign*(.38+a*.08),.28,1.12-a*.10)],[.026,.027,.003],beard,'Head',12,5)
 A.face_line('spectacle bridge',[(-.03,.294,1.25),(0,.31,1.26),(.03,.294,1.25)],silver,.009);A.fuse_parts(skin,.008);A.fuse_parts(coat,.012);sockets((0,.12,1.15),(0,.32,1.04))

def haku(row):
 points=[(0,-2.6,.30),(.12,-2.05,.58),(.22,-1.45,.77),(.06,-.80,.87),(-.14,-.15,.93),(-.10,.48,1.16),(0,.95,1.44),(0,1.26,1.58)]
 defs=[('Root',(0,0,0),(0,0,.1),None),('Spine',points[0],points[1],'Root')]
 for i in range(1,len(points)-1):defs.append(('Segment_'+str(i),points[i],points[i+1],'Spine'if i==1 else'Segment_'+str(i-1)))
 defs.append(('Head',points[-1],(0,1.75,1.65),'Segment_6'))
 for side,sign in[('L',1),('R',-1)]:
  for end,y in[('Front',.42),('Back',-1.45)]:defs.append((end+'_'+side,(sign*.16,y,1.0 if end=='Front'else .75),(sign*.31,y+.10,.47),'Segment_5'if end=='Front'else'Segment_2'))
 A.rig(row,defs);white=A.material('haku_white_fur',(.77,.82,.80));teal=A.material('haku_teal_mane',(.12,.34,.30));horn=A.material('haku_ivory_horn',(.65,.63,.48));pink=A.material('haku_ear_pink',(.47,.35,.41));ink=A.material('ink',(.012,.015,.018),.35);eye=A.material('haku_green_iris',(.12,.32,.18),.35)
 body=A.tube('long sinuous white dragon body',points,[.025,.08,.13,.16,.18,.18,.20,.18],white,'Spine',28,7)
 body.vertex_groups.clear()
 for v in body.data.vertices:
  i=min(range(len(points)-1),key=lambda j:(Vector(points[j])-v.co).length);bone='Spine'if i==0 else'Segment_'+str(min(6,i));name=A.CTX['prefix']+bone;g=body.vertex_groups.get(name)or body.vertex_groups.new(name=name);g.add([v.index],1,'REPLACE')
 skull=[];faces=[];sections=[(1.16,.16,.15,1.60),(1.36,.19,.17,1.62),(1.58,.16,.13,1.60),(1.77,.10,.09,1.55),(1.95,.065,.065,1.54)]
 for y,rx,rz,z in sections:
  for j in range(40):a=j/40*TAU;skull.append((rx*math.cos(a),y,z+rz*math.sin(a)))
 for i in range(len(sections)-1):
  for j in range(40):a=i*40+j;b=i*40+(j+1)%40;faces.append((a,b,b+40,a+40))
 faces.extend([tuple(range(39,-1,-1)),tuple((len(sections)-1)*40+j for j in range(40))]);A.mesh('specific tapered wolf dragon skull',skull,faces,white,'Head');A.orb('small lavender nose',(0,1.956,1.55),(.064,.022,.033),pink,'Head',28,16)
 for sign,side in[(1,'L'),(-1,'R')]:
  A.orb('slanted white eye surround '+side,(sign*.13,1.54,1.69),(.069,.018,.030),A.material('eye_white',(.83,.82,.71),.4),'Head',28,16);A.orb('green almond iris '+side,(sign*.14,1.558,1.69),(.025,.008,.025),eye,'Head',24,14);A.orb('dark dragon pupil '+side,(sign*.14,1.566,1.69),(.008,.004,.020),ink,'Head',20,12)
  A.panel('tall pointed white ear '+side,[(sign*.15,1.27,1.70),(sign*.37,1.18,1.99),(sign*.34,1.07,1.74)],white,'Head',.04);A.panel('lavender ear hollow '+side,[(sign*.21,1.275,1.73),(sign*.34,1.20,1.92),(sign*.31,1.15,1.76)],pink,'Head',.012)
  A.tube('long pale forehead horn '+side,[(sign*.10,1.18,1.77),(sign*.17,1.09,2.05),(sign*.20,.97,2.31)],[.035,.026,.003],horn,'Head',16,6)
  A.tube('one long curled whisker '+side,[(sign*.09,1.88,1.53),(sign*.40,1.97,1.46),(sign*.64,1.79,1.51),(sign*.65,1.49,1.73)],[.012,.011,.008,.003],white,'Head',10,6)
  for end,y,z in[('Front',.42,1.0),('Back',-1.45,.75)]:
   bone=end+'_'+side;A.tube('curved slender leg '+bone,[(sign*.16,y,z),(sign*.32,y+.08,z-.20),(sign*.29,y+.16,z-.39)],[.065,.046,.032],white,bone,18,6)
   for j in range(3):A.tube('three delicate claws '+bone+str(j),[(sign*.29+(j-1)*.045,y+.16,z-.39),(sign*.29+(j-1)*.056,y+.27,z-.43)],[.019,.004],horn,bone,10,3)
 for i,p in enumerate(points[1:]):
  bone='Segment_'+str(min(6,i+1))if i<6 else'Head'
  for k in range(5):
   yy=p[1]-.12+k*.075;xx=p[0]+(.025 if k%2 else-.025);zz=p[2]+.12
   A.tube('sculpted flowing teal mane lock '+str(i)+'-'+str(k),[(xx,yy,zz),(xx+.015,yy-.13,zz+.09),(xx+.010,yy-.29,zz+.09),(xx,yy-.44,zz+.035)],[.041,.046,.028,.0015],teal,bone,16,5)
 A.face_line('fine dragon mouth crease',[(-.08,1.87,1.49),(0,1.92,1.48),(.08,1.87,1.49)],ink,.005);sockets((0,1.43,1.64),(0,1.93,1.49))

def quadruped(row):
 spirit=row['id']=='forest-spirit';scale=1.15 if spirit else.82;defs=[('Root',(0,0,0),(0,0,.1),None),('Spine',(0,-.2,.85*scale),(0,.30,1.0*scale),'Root'),('Head',(0,.55,1.15*scale),(0,.73,1.50*scale),'Spine'),('Tail',(0,-.6,.95*scale),(0,-.8,.94*scale),'Spine')]
 for side,sign in[('L',1),('R',-1)]:
  for end,y in[('Front',.35),('Back',-.43)]:defs.extend([(end+'_'+side,(sign*.20,y,.9*scale),(sign*.22,y-.025,.45*scale),'Spine'),('Shin_'+end+'_'+side,(sign*.22,y-.025,.45*scale),(sign*.21,y+.02,.09),end+'_'+side)])
 A.rig(row,defs);fur=A.material('deer_spirit_red_fur'if spirit else'yakul_copper_coat',(.40,.21,.10)if spirit else(.46,.23,.10));cream=A.material('deer_cream',(.73,.67,.47));horn=A.material('deer_amber_crown',(.43,.30,.14));ink=A.material('ink',(.012,.015,.018),.35);red=A.material('spirit_red_face',(.40,.08,.065));gold=A.material('spirit_cream_face',(.70,.65,.41));blue=A.material('yakul_blue_saddle',(.055,.17,.31));leather=A.material('yakul_brown_tack',(.20,.075,.035))
 A.orb('long natural deer torso',(0,-.05,.88*scale),(.31*scale,.58*scale,.32*scale),fur,'Spine',44,26);A.tube('upright long deer neck',[(0,.30,.9*scale),(0,.52,1.15*scale),(0,.61,1.40*scale)],[.20*scale,.15*scale,.10*scale],fur,'Head',28,6)
 A.orb('narrow deer head',(0,.69,1.48*scale),((.20 if spirit else.15)*scale,(.19 if spirit else.23)*scale,(.26 if spirit else.21)*scale),fur,'Head',40,24)
 if not spirit:A.orb('light narrow muzzle',(0,.86,1.40*scale),(.11*scale,.15*scale,.09*scale),cream,'Head',32,20)
 for sign,side in[(1,'L'),(-1,'R')]:
  for end,y in[('Front',.35),('Back',-.43)]:
   bone=end+'_'+side;lower='Shin_'+bone;A.tube('muscular upper deer leg '+bone,[(sign*.20,y,.88*scale),(sign*.23,y-.025,.63*scale),(sign*.22,y-.025,.45*scale)],[.085*scale,.066*scale,.043*scale],fur,bone,24,7);A.tube('tapered lower articulated deer leg '+bone,[(sign*.22,y-.025,.45*scale),(sign*.21,y+.01,.24*scale),(sign*.21,y+.02,.09)],[.043*scale,.027*scale,.025*scale],fur,lower,20,7)
   for half in[-1,1]:
    hoof=A.loft('separate cloven hoof '+bone+str(half),[(.012,.025,.061,0),(.055,.026,.057,0),(.10,.021,.033,0)],horn,lower,sides=24)
    for v in hoof.data.vertices:v.co.x+=sign*.21+half*.025;v.co.y+=y+.06
  A.panel('long natural deer ear '+side,[(sign*.12,.62,1.57*scale),(sign*.40,.56,1.71*scale),(sign*.30,.68,1.49*scale)],fur,'Head',.025)
  if not spirit:A.eye('deer calm eye '+side,(sign*.118,.81,1.50*scale),.030*scale,.014*scale)
  if spirit:
   A.tube('crowned broad antler '+side,[(sign*.08,.52,1.65*scale),(sign*.22,.42,1.90*scale),(sign*.46,.29,2.15*scale),(sign*.72,.27,2.23*scale)],[.05,.045,.025,.004],horn,'Head',18,6)
   for k in range(6):x=sign*(.18+k*.085);z=(1.87+k*.055)*scale;A.tube('individual rising crown tine '+side+str(k),[(x,.38,z),(x+sign*.06,.36,z+.18),(x+sign*.02,.38,z+.28)],[.025,.015,.002],horn,'Head',12,4)
  else:
   A.tube('long backward antelope horn '+side,[(sign*.10,.55,1.65*scale),(sign*.20,.40,1.88*scale),(sign*.28,.18,2.06*scale),(sign*.31,-.08,2.10*scale)],[.045,.035,.020,.003],horn,'Head',18,7)
   hp=[Vector(p)for p in[(sign*.10,.55,1.65*scale),(sign*.20,.40,1.88*scale),(sign*.28,.18,2.06*scale),(sign*.31,-.08,2.10*scale)]];hr=[.045,.035,.020,.003]
   def curve(t):
    at=min(2,int(t*3));u=t*3-at;a,b,c,d=[hp[k]for k in[max(0,at-1),at,at+1,min(3,at+2)]];return .5*(2*b+(-a+c)*u+(2*a-5*b+4*c-d)*u*u+(-a+3*b-3*c+d)*u*u*u),hr[at]*(1-u)+hr[at+1]*u
   for j in range(9):
    t=.06+j*.095;c,r=curve(t);axis=(curve(t+.001)[0]-curve(t-.001)[0]).normalized();u=axis.cross(Vector((1,0,0))).normalized();v=axis.cross(u).normalized();A.tube('actual horn growth ridge '+side+str(j),[tuple(c+(r+.001)*(u*math.cos(a*TAU/24)+v*math.sin(a*TAU/24)))for a in range(25)],.003,horn,'Head',8,1)
 if spirit:
  A.loft('sculpted long human spirit face',[(1.27*scale,.04,.035,.90),(1.38*scale,.10,.055,.91),(1.52*scale,.14,.070,.91),(1.67*scale,.16,.060,.89),(1.78*scale,.13,.050,.86)],red,'Head',sides=48)
  A.mesh('sculpted ivory V shaped nose bridge',[(-.11,.95,1.74*scale),(.11,.95,1.74*scale),(-.045,1.00,1.57*scale),(.045,1.00,1.57*scale),(-.03,1.035,1.46*scale),(.03,1.035,1.46*scale)],[(0,1,3,2),(2,3,5,4)],gold,'Head')
  for sign in[-1,1]:
   A.orb('actual large green spirit eye '+str(sign),(sign*.085,.996,1.64*scale),(.064,.009,.043),A.material('spirit_green_eye',(.44,.62,.43),.4),'Head',32,20);A.orb('red calm spirit iris '+str(sign),(sign*.085,1.006,1.64*scale),(.025,.005,.026),red,'Head',24,14);A.orb('dark spirit pupil '+str(sign),(sign*.085,1.011,1.64*scale),(.009,.003,.018),ink,'Head',20,12)
   A.face_line('spirit upper eyelid '+str(sign),[(sign*.025,1.006,1.66*scale),(sign*.085,1.012,1.685*scale),(sign*.15,.982,1.65*scale)],ink,.005)
   for j in range(5):A.tube('flowing volumetric white cheek fur '+str(sign)+str(j),[(sign*(.13+j*.016),.90,1.70*scale),(sign*(.22+j*.02),.89,1.49*scale),(sign*(.18+j*.02),.90,(1.26-j*.018)*scale)],[.035,.043,.002],cream,'Head',14,6)
  A.orb('small actual spirit nose',(0,1.045,1.47*scale),(.041,.012,.023),ink,'Head',24,14);A.face_line('quiet spirit mouth',[(-.065,1.00,1.38*scale),(0,1.02,1.36*scale),(.065,1.00,1.38*scale)],ink,.005);A.tube('long cream chest mane',[(0,.47,1.23*scale),(0,.55,1.00*scale),(0,.50,.77*scale)],[.12,.14,.02],cream,'Spine',24,6)
 else:
  A.orb('cream chest bib',(0,.40,.90*scale),(.20,.10,.24),cream,'Spine',32,20);verts=[];faces=[]
  # Sample the actual ellipsoid in its angular coordinates. The old coarse
  # Cartesian patch cut straight triangles underneath the curved animal.
  for i in range(65):
   angle=(i/64-.5)*math.pi*1.28
   for j in range(49):
    y=-.34+j*.55/48;section=math.sqrt(max(.001,1-((y+.05)/(.58*scale))**2));x=(.31*scale*section+.026)*math.sin(angle);z=.88*scale+(.32*scale*section+.026)*math.cos(angle);verts.append((x,y,z))
  for i in range(64):
   for j in range(48):a=i*49+j;faces.append((a,a+1,a+50,a+49))
  A.mesh('curved draped blue riding blanket',verts,faces,blue,'Spine');A.orb('raised leather riding saddle',(0,-.04,1.20*scale+.05),(.21,.21,.06),leather,'Spine',32,16);A.panel('white forehead blaze',[(-.045,.90,1.66*scale),(.045,.90,1.66*scale),(0,.95,1.49*scale)],cream,'Head',.005)
  for sign in[-1,1]:A.tube('real bridle strap '+str(sign),[(sign*.14,.50,1.59*scale),(sign*.17,.72,1.43*scale),(sign*.12,.94,1.40*scale)],.018,leather,'Head',10,4)
 A.fuse_parts(fur,.012);sockets((0,.69,1.48*scale),(0,.99,1.40*scale))

def catbus(row):
 defs=[('Root',(0,0,0),(0,0,.1),None),('Spine',(0,-.6,1.0),(0,.5,1.2),'Root'),('Head',(0,1.0,1.0),(0,1.5,1.3),'Spine'),('Tail',(0,-1.7,1.0),(.3,-2.6,1.05),'Spine')]
 for sign,side in[(1,'L'),(-1,'R')]:
  for i,y in enumerate([-1.5,-.94,-.38,.18,.74,1.22]):defs.append(('Leg_'+str(i)+'_'+side,(sign*.56,y,.9),(sign*.68,y,.12),'Spine'))
 A.rig(row,defs);tan=A.material('catbus_warm_fur',(.48,.30,.12));dark=A.material('catbus_dark_stripes',(.16,.105,.055));cream=A.material('catbus_cream_muzzle',(.76,.57,.25));ink=A.material('ink',(.012,.015,.018),.35);yellow=A.material('catbus_yellow_eyes',(.80,.61,.08),.35,.12);ivory=A.material('catbus_teeth',(.83,.82,.68),.55);glass=A.material('catbus_window_glass',(.12,.25,.32),.28)
 glass.node_tree.nodes.get('Principled BSDF').inputs['Alpha'].default_value=.32;glass.surface_render_method='DITHERED'
 # The bus is a hollow 3D body with framed windows, interior seats and a full
 # feline face. Window apertures are cut from the generated side cage.
 ys=[-1.92,-1.70,-1.21,-1.05,-.56,-.40,.09,.25,.74,.90,1.10];sides=64;verts=[];faces=[];uv=[]
 for i,y in enumerate(ys):
  for j in range(sides):a=j/sides*TAU;c=math.cos(a);s=math.sin(a);x=.73*math.copysign(abs(c)**.45,c);z=1.40+.72*math.copysign(abs(s)**.45,s);verts.append((x,y,z));uv.append((j/sides,i/(len(ys)-1)))
 for i in range(len(ys)-1):
  for j in range(sides):
   a=i*sides+j;b=i*sides+(j+1)%sides;p=(Vector(verts[a])+Vector(verts[b])+Vector(verts[b+sides])+Vector(verts[a+sides]))/4;window=abs(p.x)>.65 and 1.1<p.z<1.96 and i in[1,3,5,7]
   if not window:faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(range(sides-1,-1,-1)),tuple((len(ys)-1)*sides+j for j in range(sides))]);A.mesh('actual hollow bus cage',verts,faces,tan,'Spine',uv)
 for sign,side in[(1,'L'),(-1,'R')]:
  for i,y in enumerate([-1.45,-.80,-.15,.50]):
   A.panel('transparent side window '+side+str(i),[(sign*.724,y-.22,1.13),(sign*.724,y+.22,1.13),(sign*.68,y+.22,1.93),(sign*.68,y-.22,1.93)],glass,'Spine',.006)
   A.orb('interior padded bus seat '+side+str(i),(sign*.42,y,1.03),(.19,.23,.07),dark,'Spine',24,12)
  for i,y in enumerate([-1.5,-.94,-.38,.18,.74,1.22]):
   bone='Leg_'+str(i)+'_'+side;A.tube('one of twelve actual cat legs '+bone,[(sign*.56,y,.90),(sign*.71,y+.05,.47),(sign*.68,y+.18,.12)],[.11,.09,.07],tan,bone,20,6);A.orb('broad cat paw '+bone,(sign*.68,y+.22,.095),(.14,.23,.09),cream,bone,28,14)
  A.panel('large sharp bus cat ear '+side,[(sign*.41,1.14,1.67),(sign*.70,1.12,2.16),(sign*.72,.93,1.60)],tan,'Head',.065);A.panel('bus cat ear hollow '+side,[(sign*.47,1.19,1.69),(sign*.66,1.15,2.03),(sign*.67,1.04,1.68)],cream,'Head',.014)
  A.orb('huge yellow headlight eye '+side,(sign*.36,1.65,1.40),(.18,.06,.20),yellow,'Head',40,24);A.orb('narrow slit pupil '+side,(sign*.36,1.702,1.40),(.025,.015,.15),ink,'Head',28,18)
  for i in range(3):A.face_line('long catbus whisker '+side+str(i),[(sign*.55,1.60,1.20-i*.055),(sign*1.0,1.70,1.35-i*.12)],ink,.009)
 A.orb('large genuine cat head',(0,1.25,1.22),(.74,.42,.51),tan,'Head',56,32);A.orb('broad cream muzzle',(0,1.58,1.07),(.64,.12,.30),cream,'Head',48,26);A.orb('very broad grin',(0,1.701,1.05),(.53,.035,.12),ivory,'Head',48,20)
 for x in[-.36,-.24,-.12,0,.12,.24,.36]:A.face_line('seven tooth seams '+str(x),[(x,1.735,.96),(x,1.736,1.14)],dark,.007)
 A.orb('triangular orange nose',(0,1.71,1.30),(.12,.05,.065),A.material('catbus_orange_nose',(.58,.24,.075)),'Head',28,18)
 A.tube('long curled striped tail',[(0,-1.8,1.0),(.3,-2.3,1.05),(.70,-2.7,1.18),(.83,-2.4,1.35)],[.13,.13,.10,.025],tan,'Tail',24,7)
 for i in range(3):A.orb('tail dark band '+str(i),(.18+i*.19,-2.1-i*.17,1.03+i*.06),(.14,.13,.13),dark,'Tail',24,14)
 A.panel('roof destination sign',[(-.30,.77,2.08),(.30,.77,2.08),(.30,.77,2.28),(-.30,.77,2.28)],dark,'Spine',.03);sockets((0,1.25,1.3),(0,1.74,1.04))

A.RECIPES.update({'yubaba':granny,'zeniba':granny,'kamaji':kamaji,'haku':haku,'catbus':catbus,'forest-spirit':quadruped,'yakul':quadruped});A.BATCH=BATCH
if A.args.render_only:A.render()
else:A.build()
