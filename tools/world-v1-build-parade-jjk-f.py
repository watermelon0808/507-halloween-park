"""Seven original fan performers modeled after actually viewed official art.

This batch owns only the seven human silhouettes. Jogo, Hanami, Dagon and Rika
belong to the other independent author and are intentionally not implemented.
"""
from pathlib import Path
import bpy,importlib.util,math
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('_kimetsu_tools',ROOT/'tools/world-v1-build-parade-kimetsu-f.py');D=importlib.util.module_from_spec(spec);spec.loader.exec_module(D);A=D.A;TAU=math.tau
BATCH=['yuji','megumi','nobara','gojo','sukuna','mahito','yuta']
LOOKS={
 'yuji':{'hair':(.58,.30,.25),'iris':(.29,.20,.12),'eye':.022,'rx':.112,'rz':.140,'brow':.004},
 'megumi':{'hair':(.018,.028,.040),'iris':(.16,.23,.20),'eye':.019,'rx':.104,'rz':.146,'brow':.004},
 'nobara':{'hair':(.43,.19,.065),'iris':(.34,.19,.085),'eye':.023,'rx':.103,'rz':.135,'brow':.003},
 'gojo':{'hair':(.81,.82,.76),'iris':(.08,.46,.65),'eye':.020,'rx':.103,'rz':.147,'brow':.004},
 'sukuna':{'hair':(.56,.28,.24),'iris':(.46,.08,.07),'eye':.021,'rx':.113,'rz':.145,'brow':.005},
 'mahito':{'hair':(.36,.48,.49),'iris':(.14,.27,.34),'eye':.022,'rx':.109,'rz':.147,'brow':.003},
 'yuta':{'hair':(.025,.041,.046),'iris':(.14,.19,.20),'eye':.023,'rx':.102,'rz':.141,'brow':.003},
}

def hair(row,d,head,profiles,mat):
 id=row['id'];rx,rz=d['rx'],d['rz'];D.hair_cap(row,d,head,profiles,mat)
 if id in['yuji','sukuna','megumi','gojo']:
  for j in range(28 if id in['megumi','gojo']else 23):
   a=j/(28 if id in['megumi','gojo']else 23)*TAU;x=rx*math.cos(a);y=.081*math.sin(a);start=(x*.60,y*.60,head+rz*.60)
   if id=='megumi':mid=(x*1.13,y*1.15,head+rz*.85);end=(x*1.78,y*1.65,head+rz*(.65+.55*math.sin(j*2.1)**2))
   elif id=='gojo':mid=(x*.95,y*.92,head+rz*1.08);end=(x*1.30,y*1.25,head+rz*(1.35+.15*math.sin(j*1.8)))
   else:mid=(x*.90,y*.95,head+rz*.91);end=(x*1.24,y*1.30,head+rz*(.90+.20*math.sin(j*2.1)**2))
   A.tube('actual '+id+' individual tapered spike '+str(j),[start,mid,end],[.023,.027,.001],mat,'Head',12,6)
  if id=='megumi':
   for x in[-.08,-.035,.035,.08]:A.tube('four spiky front locks '+str(x),[(x,.045,head+.105),(x*.9,.090,head+.075),(x*.8,.100,head+.028)],[.020,.024,.001],mat,'Head',12,5)
 elif id=='nobara':
  for j in range(14):
   a=.2+j/13*(TAU-.4);x=rx*math.cos(a);y=.086*math.sin(a);front=y>.045
   if front:
    A.tube('side swept auburn fringe '+str(j),[(x-.025,.040,head+.115),(x-.035,.085,head+.09),(x-.020,.092,head+.054)],[.020,.022,.001],mat,'Head',14,6)
   else:A.tube('separate chin length bob strand '+str(j),[(x*.8,y*.8,head+.10),(x*1.12,y*1.08,head-.035),(x*1.10,y*1.1,head-.14)],[.026,.030,.008],mat,'Head',14,6)
 elif id=='mahito':
  for j in range(14):
   a=j/14*TAU;x=rx*math.cos(a);y=.083*math.sin(a);front=y>.035 and abs(x)<.08
   points=[(x*.75,y*.75,head+.11),(x,y,head+.07 if front else head-.02),(x*1.25,y*1.18,head+.052 if front else head-.20)]
   A.tube('gray blue free hair strand '+str(j),points,[.023,.030,.002 if front else.012],mat,'Head',14,6)
  for s in[-1,1]:
   A.tube('actual long bound gray blue side tail '+str(s),[(s*.10,-.06,head-.01),(s*.15,-.04,head-.18),(s*.12,.06,head-.35),(s*.11,.09,head-.46)],[.036,.055,.045,.002],mat,'Head',18,7);A.tube('actual dark tail tie '+str(s),[(s*.085,.065,head-.34),(s*.135,.065,head-.34)],.012,A.material('mahito_dark_hair_tie',(.025,.035,.045)),'Head',10,4)
 else:
  for j in range(13):
   a=j/13*TAU;x=rx*math.cos(a);y=.083*math.sin(a);front=y>.025
   A.tube('yuta uneven short dark lock '+str(j),[(x*.7,y*.7,head+.11),(x*1.05,y*1.05,head+.055),(x*1.15,y*1.15,head+.033 if front else head-.08)],[.024,.027,.001],mat,'Head',14,5)

def model(row):
 id=row['id'];d=LOOKS[id];h=row['height'];head=h-d['rz']*.96;shoulder=h-.30;hips=h*.51;knee=h*.265;breadth=h*(.097 if id in['nobara','yuta']else.102);defs=[('Root',(0,0,0),(0,0,.1),None),('Hips',(0,0,hips),(0,0,hips+.10),'Root'),('Spine',(0,0,hips+.10),(0,0,shoulder-.12),'Hips'),('Chest',(0,0,shoulder-.12),(0,0,shoulder),'Spine'),('Head',(0,0,shoulder),(0,0,head+.10),'Chest')]
 for s,side in[(1,'L'),(-1,'R')]:
  elbow=(s*breadth*1.35,.01,shoulder-h*.15);wrist=(s*breadth*1.45,.03,shoulder-h*.28);defs.extend([('Arm_'+side,(s*breadth,0,shoulder),elbow,'Chest'),('Fore_'+side,elbow,wrist,'Arm_'+side),('Leg_'+side,(s*h*.052,0,hips),(s*h*.052,.01,knee),'Hips'),('Shin_'+side,(s*h*.052,.01,knee),(s*h*.052,0,.09),'Leg_'+side),('Coat_'+side,(s*.08,0,hips),(s*.14,0,.4),'Hips')])
 A.rig(row,defs);skin=A.material(id+'_skin',(.74,.56,.42)if id not in['gojo','mahito']else(.79,.66,.51));ink=A.material('jjk_charcoal',(.021,.025,.035));ivory=A.material('jjk_warm_white',(.84,.83,.75));navy=A.material('jjk_dark_indigo_uniform',(.055,.065,.115));gold=A.material('jjk_aged_brass',(.56,.40,.12),.40);red=A.material('jjk_yuji_red',(.48,.075,.065));leather=A.material('jjk_warm_brown_leather',(.27,.14,.065));hairmat=A.material(id+'_hair',d['hair']);profiles=D.face(row,d,head,skin,ink,ivory,hairmat);hair(row,d,head,profiles,hairmat);A.tube('real weighted neck',[(0,0,shoulder-.02),(0,0,head-d['rz']+.02)],[.042,.038],skin,'Head',22,5)
 cloth=ivory if id in['yuta','sukuna']else ink if id in['gojo','mahito']else navy;robe=id=='sukuna';low=.15 if robe else hips+.12 if id=='nobara'else hips-.05
 A.loft('actual '+id+' distinctive main garment',[(low,breadth*1.06,.095,0),(hips+.13,breadth*.92,.083,0),(shoulder-.05,breadth,.091,0),(shoulder+.022,.050,.044,0)],cloth,'Spine',folds=.012,sides=52)
 if id=='nobara':
  A.loft('complete dark waist layer beneath cropped jacket',[(hips-.005,.147,.092,0),(hips+.145,.145,.092,0)],ink,'Hips',sides=44)
  def skirt_weight(p):
   t=max(0,min(1,(hips-p[2])/.22));return{'Hips':1-t,'Coat_L'if p[0]>=0 else'Coat_R':t}
  A.loft('real pleated separate uniform skirt',[(hips-.27,.24,.135,0),(hips-.12,.205,.12,0),(hips+.05,.16,.10,0)],navy,'Hips',folds=.065,sides=72,weight=skirt_weight);A.loft('dark fitted leather belt',[(hips+.015,.171,.111,0),(hips+.055,.169,.110,0)],leather,'Hips',sides=40)
  for z in[shoulder-.10,shoulder-.20,shoulder-.30]:A.orb('three real brass jacket buttons '+str(z),(0,.103,z),(.009,.004,.009),gold,'Chest',16,12)
  A.loft('specific small stand collar',[(shoulder+.008,.054,.045,0),(shoulder+.048,.052,.043,0)],navy,'Chest',sides=36)
 elif id=='yuji':
  A.loft('actual red hood high folded neck',[(shoulder-.02,.076,.061,0),(shoulder+.020,.084,.065,0),(shoulder+.060,.070,.058,0)],red,'Chest',folds=.012,sides=48);A.orb('hollow looking red hood folded at back',(0,-.085,shoulder+.025),(.11,.055,.075),red,'Chest',36,22)
  for x,z in[(.05,shoulder+.015),(.05,shoulder+.048),(.13,shoulder-.07)]:A.orb('three asymmetrical brass fastenings '+str(z),(x,.080 if z>shoulder else.095,z),(.009,.004,.009),gold,'Chest',16,12)
  A.tube('asymmetric uniform front seam',[(.13,.093,shoulder-.07),(.11,.100,hips+.10),(.11,.105,hips-.025)],.003,ink,'Chest',8,4)
 elif id in['megumi','gojo','yuta']:
  A.loft('real high stand uniform collar',[(shoulder+.008,.057,.048,0),(shoulder+.075,.054,.047,0)],cloth,'Chest',sides=40)
  A.tube('observed asymmetric jacket seam',[(.065,.097,shoulder+.01),(.11,.106,shoulder-.065),(.105,.104,hips-.025)],.0035,ink if id=='yuta'else navy,'Chest',8,5)
  for x,z in[(.07,shoulder+.047),(.125,shoulder-.075)]:A.orb('real side brass uniform button '+str(z),(x,.097,z),(.009,.004,.009),gold,'Chest',16,12)
 elif id=='sukuna':
  for s in[-1,1]:A.panel('broad dark overlapping kimono lapel '+str(s),[(s*.055,.108,shoulder+.015),(s*.078,.12,shoulder-.01),(0,.13,shoulder-.20),(-s*.019,.12,shoulder-.19)],navy,'Chest',.010)
  A.loft('broad dark geometric obi',[(hips-.01,breadth*1.08,.115,0),(hips+.13,breadth*1.07,.113,0)],navy,'Hips',sides=48)
  for j in range(9):x=(j-4)*.039;A.tube('actual pale crossed obi stitch '+str(j),[(x-.018,.120,hips+.015),(x+.018,.120,hips+.12)],.0025,ivory,'Hips',6,3)
  A.loft('black thick neck scarf folds',[(shoulder-.005,.077,.064,0),(shoulder+.035,.087,.073,0),(shoulder+.082,.074,.061,0)],ink,'Chest',folds=.020,sides=48)
 for s,side in[(1,'L'),(-1,'R')]:
  x=s*h*.052;elbow=(s*breadth*1.35,.01,shoulder-h*.15);wrist=(s*breadth*1.45,.03,shoulder-h*.28);legs=ink if id!='sukuna'else navy
  if id!='sukuna':
   lm=leather if id=='nobara'else legs
   A.tube('actual upper legs or trouser '+side,[(x,0,hips),(x,0,hips-.20),(x,.01,knee-.015)],[h*(.035 if id=='nobara'else.058),h*(.033 if id=='nobara'else.053),h*(.027 if id=='nobara'else.033)],lm,'Leg_'+side,26,8);A.tube('overlapped articulated lower leg '+side,[(x,.01,knee+.015),(x,0,.12)],[h*(.027 if id=='nobara'else.034),h*.024],lm,'Shin_'+side,24,7)
  shoe=red if id=='yuji'else leather if id in['nobara','megumi']else ivory if id in['mahito','yuta']else ink
  A.orb('real shaped shoe sole '+side,(x,.030,.035),(.056,.119,.023),ink,'Shin_'+side,28,16);A.orb('specific character shoe upper '+side,(x,.040,.078),(.051,.103,.047),shoe,'Shin_'+side,28,18)
  if id in['yuji','megumi','yuta']:
   A.tube('real ankle boot collar '+side,[(x,0,.10),(x,0,.22)],[.046,.038],shoe,'Shin_'+side,24,6)
   for j in range(5):A.tube('five physical boot laces '+side+str(j),[(x-.028,.069,.10+j*.019),(x+.028,.069,.112+j*.019)],.0025,ivory if id!='yuji'else ink,'Shin_'+side,6,3)
  sm=cloth;bare=id=='mahito'and s>0;sr=.074 if robe else.061
  A.orb('closed tailored shoulder '+side,(s*breadth*.97,0,shoulder-.052),(sr,sr,sr),skin if bare else sm,'Arm_'+side,28,18);A.tube('real upper sleeve or bare arm '+side,[(s*breadth,0,shoulder-.035),elbow],[sr,sr*.72],skin if bare else sm,'Arm_'+side,24,7);A.tube('real weighted forearm '+side,[elbow,wrist],[sr*.73,.025],skin if bare else sm,'Fore_'+side,24,7);D.hand(wrist,side,skin)
  if id=='yuji'and s>0:A.tube('visible red cuff '+side,[(wrist[0],wrist[1],wrist[2]+.04),wrist],[.030,.028],red,'Fore_'+side,20,5)
 A.fuse_parts(skin,.006)
 if id=='gojo':
  verts=[];faces=[]
  for i,z in enumerate([head-.016,head+.072]):
   for j in range(64):a=j/64*TAU;verts.append((.125*math.cos(a),.118*math.sin(a),z+.006*math.cos(a*2)))
  for j in range(64):faces.append((j,(j+1)%64,(j+1)%64+64,j+64))
  A.mesh('actual wraparound black cloth blindfold',verts,faces,ink,'Head')
 elif id=='nobara':
  bag=A.material('nobara_actual_leather_kit',(.29,.13,.055));p=(.16,-.02,hips-.01);A.orb('real leather nail pouch',p,(.07,.05,.08),bag,'Hips',28,18);x=breadth*1.45;z=shoulder-h*.28-.04;A.tube('actual short wooden hammer handle',[(x,.07,z-.12),(x,.07,z+.10)],[.012,.012],leather,'Fore_L',14,6);A.orb('actual metal hammer head',(x,.07,z+.11),(.054,.025,.027),A.material('nobara_dark_hammer_steel',(.23,.24,.23),.35),'Fore_L',28,16)
 elif id in['sukuna','mahito']:
  def stitch(name,points,bone='Head',thick=.0025):A.tube(name,points,thick,ink,bone,8,5)
  if id=='sukuna':
   for s in[-1,1]:
    stitch('two actual dark cheek markings '+str(s),[(s*.037,.090,head-.015),(s*.075,.074,head-.044),(s*.065,.067,head-.065)],thick=.004);stitch('double under eye black marking '+str(s),[(s*.025,.097,head-.019),(s*.068,.085,head-.020)],thick=.003)
    stitch('chin black diagonal '+str(s),[(s*.015,.077,head-.086),(s*.029,.067,head-.110)],thick=.003)
    wrist=(s*breadth*1.45,.03,shoulder-h*.28)
    for j in range(2):
     verts=[(wrist[0]+.030*math.cos(a*TAU/36),wrist[1]+.030*math.sin(a*TAU/36),wrist[2]+.025+j*.025)for a in range(37)];stitch('two real wrist marking bands '+str(s)+str(j),verts,'Fore_'+('L'if s>0 else'R'),.004)
   stitch('forehead four branch sigil',[(-.014,.081,head+.095),(0,.098,head+.070),(.014,.081,head+.095)],thick=.004);stitch('central forehead sigil',[(0,.093,head+.065),(0,.099,head+.030)],thick=.004)
  else:
   # Decorative stitched seams, no wounds, gore or transformation violence.
   for z in[head-.025,head-.07]:
    stitch('actual horizontal face seam '+str(z),[(-.085,.061,z),(0,.096,z),(.085,.061,z)])
    for x in[-.065,-.025,.025,.065]:stitch('physical face thread '+str(z)+str(x),[(x,.094,z-.008),(x+.002,.095,z+.008)],thick=.0015)
   for s in[-1,1]:stitch('actual neck thread '+str(s),[(s*.025,.04,shoulder+.02),(s*.020,.042,shoulder+.065)],'Head',.0015)
   for j in range(8):
    z=hips+.04+j*.045;stitch('subtle patchwork shirt seam '+str(j),[(-.13,.105,z),(.13,.105,z)],'Chest',.0015)
    for k,x in enumerate([-.11,-.04,.03,.10]):stitch('short actual patchwork vertical seam '+str(j)+str(k),[(x,.105,z-.015),(x,.105,z+.018)],'Chest',.0013)
 elif id=='yuta':
  x=breadth*1.45;z=shoulder-h*.28-.055;D.ring('physical silver promise ring',(x+.008,.060,z),.012,.010,A.material('yuta_silver_ring',(.61,.62,.59),.28),'Fore_L',.0025)
  A.tube('long wrapped closed back sword case',[(-.16,-.14,hips-.20),(.12,-.14,shoulder+.14)],[.024,.025],ivory,'Spine',16,8)
  A.tube('real carrying shoulder strap',[(-.11,-.15,shoulder),(-.12,.07,shoulder-.04),(.10,.10,hips+.10)],.011,leather,'Chest',12,6)
 A.CTX['socketPoints']=((0,.005,head),(0,.112,head-.08))

A.RECIPES.update({k:model for k in BATCH});A.BATCH=BATCH
if __name__=='__main__':
 if A.args.render_only:A.render()
 else:A.build()
