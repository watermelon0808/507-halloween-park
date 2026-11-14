"""Observed Ghibli costumes, individual hair silhouettes and a true river spirit.

The stylized head construction is shared as an authoring method. Character
proportions, costumes, hairstyles and physical identity props are separate.
"""
from pathlib import Path
import bpy,importlib.util,json,math,sys
import numpy as np
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('_parade_tools',ROOT/'tools/world-v1-build-parade-cast-f.py');A=importlib.util.module_from_spec(spec);spec.loader.exec_module(A)
TAU=math.tau;BATCH=['lin','chihiro','ashitaka','san','kiki','howl','sophie','river-spirit']

def ring(name,p,rx,rz,mat,bone='Head',thick=.01):return A.tube(name,[(p[0]+rx*math.cos(i*TAU/40),p[1],p[2]+rz*math.sin(i*TAU/40))for i in range(41)],thick,mat,bone,10,1)
def horizontal_ring(name,p,rx,ry,mat,bone='Head',thick=.01):return A.tube(name,[(p[0]+rx*math.cos(i*TAU/40),p[1]+ry*math.sin(i*TAU/40),p[2])for i in range(41)],thick,mat,bone,10,1)
def surface_pattern(mat,kind):
 im=next(n.image for n in mat.node_tree.nodes if n.type=='TEX_IMAGE'and n.image.name.endswith('_basecolor'))
 if im.packed_file:im.unpack(method='REMOVE')
 size=1024;u,v=np.meshgrid((np.arange(size)+.5)/size,(np.arange(size)+.5)/size);a=np.ones((size,size,4),np.float32)
 if kind=='chihiro':a[:,:,:3]=(.83,.83,.73);mask=(v>.33)&(v<.66);a[mask,:3]=(.30,.46,.16)
 else:
  p=(np.floor((u+v)*7)+np.floor((u-v)*7)).astype(int)%2;a[:,:,:3]=np.where(p[:,:,None],np.array([.21,.36,.40]),np.array([.65,.31,.37]))
 a[:,:,:3]*=(.99+.01*np.sin(u*TAU*73)*np.cos(v*TAU*89))[:,:,None];im.scale(size,size);im.pixels.foreach_set(a.ravel());im.save();im.pack()

def hair(row,h,head,rx,ry,rz,mat):
 # Follow the actual jaw/crown loft. A narrower ellipsoid fell inside the
 # upper skull and left a bald band in the actual reviewed first render.
 style=row['hair'];verts=[];faces=[];uv=[];sides=56;rows=26;skullrz=rz/1.08;skullrx=rx/1.07;profile=[(-1,.055,.057),(-.65,.091,.079),(-.1,skullrx,.095),(.45,skullrx*.98,.092),(.90,skullrx*.70,.068),(1,.025,.025)]
 for i in range(rows+1):
  for j in range(sides):
   a=j/sides*TAU;front=max(0,math.sin(a));top=head+skullrz+.018;bottom=head+skullrz*(-.78+1.06*front);z=top+(bottom-top)*i/rows;rel=(z-head)/skullrz
   if rel>1:width=depth=max(.001,.042*(top-z)/.018)
   else:width=float(np.interp(rel,[q[0]for q in profile],[q[1]for q in profile]))+.014;depth=float(np.interp(rel,[q[0]for q in profile],[q[2]for q in profile]))+.015
   verts.append((width*math.cos(a),depth*math.sin(a)-.004,z));uv.append((j/sides,i/rows))
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 A.mesh('individually cut hair cap',verts,faces,mat,'Head',uv)
 A.orb('closed sculpted crown under hair cap',(0,-.005,head+skullrz*.64),(skullrx*.78,.088,skullrz*.50),mat,'Head',40,24)
 id=row['id'];bangs=4 if id=='lin'else 5 if id in['ashitaka','san','sophie']else 7
 for i in range(bangs):
  x=([- .105,-.079,.079,.105][i]if id=='lin'else(i-(bangs-1)/2)*skullrx*1.64/(bangs-1));length=skullrz*(1.25 if id=='lin'else.94 if id=='howl'else.49 if id=='sophie'else.66)*(1+.17*math.sin(i*2.2));w=.023 if id not in['ashitaka','howl']else.034;shift=.023 if id=='ashitaka'else(-.015 if i%2 else.008)
  A.panel('individual curved tapering fringe '+str(i),[(x-w,.079,head+skullrz*.84),(x+w,.08,head+skullrz*.84),(x+w*.7+shift,.12,head+skullrz*.43),(x+shift,.122,head+skullrz*.82-length),(x-w*.5,.111,head+skullrz*.26)],mat,'Head',.009)
 if id=='howl':
  for side in[-1,1]:A.panel('long golden side hair '+str(side),[(side*.09,.02,head+.10),(side*.14,.01,head+.04),(side*.15,-.01,head-.17),(side*.12,.025,head-.21),(side*.105,.05,head-.08)],mat,'Head',.02)
 if style in['pony','long','braid']:
  if style=='pony':
   A.tube('long swept ponytail',[(0,-.10,head+.06),(.03,-.21,head+.01),(.07,-.24,head-.17),(.04,-.20,head-.31)],[.055,.085,.080,.014],mat,'Head',24,7);ring('real ponytail red tie',(0,-.13,head+.025),.055,.047,A.material('hair_red_tie',(.48,.10,.075)),thick=.012)
  elif style=='braid':
   for side in[-1,1]:
    for i in range(6):A.orb('braided silver lock '+str(side)+'-'+str(i),(side*.078+math.sin(i*2)*.016,-.10,head-.05-i*.035),(.034,.032,.041),mat,'Head',20,12)
  else:
   for side in[-1,1]:A.tube('long falling side hair '+str(side),[(side*.10,-.04,head+.02),(side*.125,-.06,head-.15),(side*.11,-.04,head-.32)],[.055,.052,.013],mat,'Head',20,6)
 if row['id']=='ashitaka':A.tube('small tied black topknot',[(0,-.03,head+rz*.92),(0,-.04,head+rz*1.25),(.03,-.07,head+rz*1.28)],[.037,.04,.012],mat,'Head',18,5)

def human(row):
 id=row['id'];h=row['height'];child=id=='chihiro';old=id=='sophie';headHeight=.28 if child else.29 if old else.30;head=h-headHeight*.52;shoulder=h-headHeight-.06;hips=h*.51;knee=h*.27;ankle=.10
 defs=[('Root',(0,0,0),(0,0,.1),None),('Hips',(0,0,hips),(0,0,hips+.10),'Root'),('Spine',(0,0,hips+.10),(0,0,shoulder-.12),'Hips'),('Chest',(0,0,shoulder-.12),(0,0,shoulder),'Spine'),('Head',(0,0,shoulder),(0,0,head+.09),'Chest')]
 breadth=h*(.105 if child else.11)
 for sign,side in[(1,'L'),(-1,'R')]:
  shoulderPoint=(sign*breadth,0,shoulder);elbow=(sign*breadth*1.30,.01,shoulder-h*.15);wrist=(sign*breadth*1.38,.035,shoulder-h*.28)
  defs.extend([('Arm_'+side,shoulderPoint,elbow,'Chest'),('Fore_'+side,elbow,wrist,'Arm_'+side),('Leg_'+side,(sign*h*.052,0,hips),(sign*h*.052,.012,knee),'Hips'),('Shin_'+side,(sign*h*.052,.012,knee),(sign*h*.052,0,ankle),'Leg_'+side),('Coat_'+side,(sign*.08,-.04,hips),(sign*.14,-.08,h*.20),'Hips')])
 A.rig(row,defs);skin=A.material(id+'_skin',(.72,.51,.34)if id in['ashitaka','san','lin']else(.76,.57,.40));ink=A.material('soft_face_lines',(.14,.075,.05));eyeWhite=A.material('anime_eye_white',(.82,.82,.73),.4);pupil=A.material('anime_pupil',(.022,.028,.027),.3);hairColor=(.69,.59,.29)if id=='howl'else(.61,.64,.59)if old else(.12,.065,.035)if id in['lin','chihiro']else(.035,.025,.021);hairmat=A.material(id+'_hair',hairColor,.74);blue=A.material('hunter_cobalt',(.06,.21,.33));cream=A.material('cloth_cream',(.78,.76,.63));navy=A.material('deep_navy_cloth',(.045,.055,.09));brown=A.material('old_leather',(.24,.10,.035));red=A.material('rust_red_cloth',(.48,.09,.065));gold=A.material('old_gold',(.58,.40,.13),.4)
 # Separate authored adult/child face profiles avoid the large toy head.
 rx=.128 if child else.122;ry=.096;rz=headHeight*.53
 A.loft('shaped cheek jaw and crown',[(head-rz,.055,.057,.005),(head-rz*.65,.091,.079,.008),(head-rz*.1,rx,.095,0),(head+rz*.45,rx*.98,.092,0),(head+rz*.90,rx*.70,.068,-.007),(head+rz,.025,.025,-.01)],skin,'Head',sides=56)
 A.tube('real neck',[(0,0,shoulder-.035),(0,0,head-rz+.02)],[.046,.042],skin,'Head',24,5)
 for sign,side in[(1,'L'),(-1,'R')]:
  x=sign*.045;z=head+.008;eyeh=.028 if child else.021 if id in['lin','san','ashitaka','howl']else.025;A.orb('flat almond eye '+side,(x,.098,z),(.040,.005,eyeh),eyeWhite,'Head',32,18);A.orb('dark brown iris '+side,(x,.103,z),(.019,.0025,eyeh*.88),brown,'Head',26,16);A.orb('round dark pupil '+side,(x,.1055,z),(.010,.001,eyeh*.67),pupil,'Head',22,14);A.orb('eye white catchlight '+side,(x-.005,.107,z+.008),(.003,.001,.005),eyeWhite,'Head',14,8)
  A.face_line('upper fine eyelid '+side,[(x-.036,.098,z+.008),(x,.110,z+.027),(x+.035,.098,z+.010)],ink,.0035);A.face_line('individual eyebrow '+side,[(x-.035,.081,z+.047),(x,.093,z+.056),(x+.032,.078,z+.045)],hairmat,.004)
  A.orb('actual ear '+side,(sign*.123,-.003,head-.01),(.025,.017,.046),skin,'Head',26,16);A.face_line('ear cartilage '+side,[(sign*.130,.014,head+.014),(sign*.133,.017,head-.015)],ink,.0025)
 A.mesh('small actual nose',[(-.013,.09,head-.03),(.013,.09,head-.03),(0,.129,head-.047),(0,.089,head+.012)],[(0,1,2),(0,2,3),(1,3,2)],skin,'Head');A.face_line('quiet friendly mouth',[(-.028,.085,head-.087),(0,.103,head-.092),(.028,.085,head-.087)],ink,.003)
 hair(row,h,head,rx*1.07,ry*1.11,rz*1.08,hairmat)
 # Full fingers, wrists, tapered arms and separately deforming knees.
 for sign,side in[(1,'L'),(-1,'R')]:
  x=sign*breadth*1.38;wz=shoulder-h*.28;A.orb('relaxed palm '+side,(x,.052,wz-.035),(.035,.028,.045),skin,'Fore_'+side,22,14)
  A.tube('continuous real wrist '+side,[(x,.036,wz+.025),(x,.052,wz-.045)],[.026,.027],skin,'Fore_'+side,18,4)
  for j in range(4):A.tube('separate finger '+side+str(j),[(x+(j-1.5)*.014,.054,wz-.055),(x+(j-1.5)*.014,.065,wz-.11+abs(j-1.5)*.009)],[.009,.006],skin,'Fore_'+side,10,4)
  A.tube('separate thumb '+side,[(x+sign*.026,.057,wz-.02),(x+sign*.052,.072,wz-.05)],[.013,.008],skin,'Fore_'+side,10,4)
  legMat=cream if id=='ashitaka'else navy if id in['howl','lin']else skin
  if child:
   A.tube('actual red short thigh '+side,[(sign*h*.052,0,hips),(sign*h*.052,.008,hips-.15)],[h*.060,h*.050],red,'Leg_'+side,24,6);A.tube('bare thigh below red short '+side,[(sign*h*.052,.008,hips-.15),(sign*h*.052,.012,knee)],[h*.039,h*.032],skin,'Leg_'+side,22,6)
  else:A.tube('weighted upper leg '+side,[(sign*h*.052,0,hips),(sign*h*.052,.008,(hips+knee)/2),(sign*h*.052,.012,knee)],[h*.060,h*.048,h*.032],legMat,'Leg_'+side,24,6)
  A.tube('weighted lower leg '+side,[(sign*h*.052,.012,knee),(sign*h*.052,0,(knee+ankle)/2),(sign*h*.052,0,ankle)],[h*.032,h*.030,h*.023],skin if id in['chihiro','lin','san','kiki']else navy,'Shin_'+side,22,6)
  shoe=red if id=='kiki'else A.material('chihiro_yellow_shoes',(.67,.46,.10))if child else skin if id=='lin'else brown;A.orb('specific rounded footwear '+side,(sign*h*.052,.045,.055),(h*.037,h*.070,.055),shoe,'Shin_'+side,28,16)
 # Each costume is built from different cloth profiles, collars and sleeves.
 if id in['kiki','sophie','san']:
  mat=navy if id in['kiki','san']else A.material('sophie_blue_grey_linen',(.19,.30,.31));low=h*.30 if id=='kiki'else h*.10 if old else h*.35
  A.loft(id+' actual dress',[(low,h*.14,h*.10,0),(hips-.03,h*.12,h*.09,0),(hips+.12,h*.10,h*.08,0),(shoulder-.04,breadth,.085,0),(shoulder+.01,.055,.05,0)],mat,'Spine',folds=.02,sides=56)
 elif id in['lin','chihiro']:
  mat=A.material('lin_coral_work_clothes',(.61,.22,.20))if id=='lin'else A.material('chihiro_white_green_shirt',(.82,.82,.72));low=hips-.09 if id=='lin'else hips+.01
  A.loft(id+' exact working top',[(low,h*.115,.085,0),(hips+.06,h*.108,.081,0),(shoulder-.04,breadth,.085,0),(shoulder+.01,.045,.043,0)],mat,'Spine',folds=.012,sides=48)
  if child:surface_pattern(mat,'chihiro');A.loft('actual red shorts',[(hips-.15,h*.088,.07,0),(hips+.03,h*.10,.08,0)],red,'Hips',sides=40);horizontal_ring('green neck collar',(0,.002,shoulder+.005),.047,.044,A.material('chihiro_collar_green',(.25,.40,.14)),'Chest',.012)
  else:
   A.panel('actual long navy work apron',[(-.13,.095,hips+.02),(.13,.095,hips+.02),(.17,.12,h*.29),(-.17,.12,h*.29)],navy,'Hips',.018)
   for s in[-1,1]:A.tube('white shoulder work strap '+str(s),[(s*.07,-.06,shoulder),(s*.10,.08,shoulder-.02),(s*.08,.10,hips+.08)],.012,cream,'Chest',10,5)
 elif id=='ashitaka':
  mat=blue;A.loft('cobalt hunters wrap tunic',[(hips-.12,.18,.10,0),(hips+.08,.16,.10,0),(shoulder-.04,breadth,.10,0),(shoulder,.08,.055,0)],blue,'Spine',folds=.012,sides=48)
  A.panel('dark V neck collar',[(-.075,.125,shoulder),(0,.125,shoulder-.17),(.075,.125,shoulder)],navy,'Chest',.016)
 else:
  mat=cream;A.loft('Howl loose open white shirt',[(hips-.08,.14,.095,0),(hips+.08,.135,.085,0),(shoulder-.05,breadth,.10,0),(shoulder,.06,.04,0)],cream,'Spine',folds=.02,sides=48)
 for sign,side in[(1,'L'),(-1,'R')]:
  elbow=(sign*breadth*1.30,.01,shoulder-h*.15);wrist=(sign*breadth*1.38,.035,shoulder-h*.28);sleeve=mat
  if id=='san':sleeve=skin
  A.orb('continuous tailored sleeve crown '+side,(sign*breadth*.92,0,shoulder-.055),(h*.058,h*.052,h*.058),sleeve,'Arm_'+side,32,20)
  A.tube('specific upper sleeve '+side,[(sign*breadth,0,shoulder-.03),elbow],[h*.049,h*.035],sleeve,'Arm_'+side,24,7);A.tube('continuous lower sleeve or bare forearm '+side,[elbow,wrist],[h*.036,h*.023],skin if id in['kiki','chihiro','lin','san','sophie']else sleeve,'Fore_'+side,22,7)
 if id=='kiki':
  for sign in[-1,1]:A.orb('large red bow loop '+str(sign),(sign*.10,-.005,h+.035),(.11,.035,.075),red,'Head',32,18)
  A.orb('bow actual knot',(0,.015,h+.035),(.035,.03,.04),red,'Head',24,14);A.tube('broom shaped thin shaft',[(.30,.05,.18),(.29,.05,1.33)],[.017,.014],brown,'Fore_L',14,8)
  for i in range(26):a=i/26*TAU;A.tube('individual broom straw '+str(i),[(.30,.05,.30),(.30+.10*math.cos(a),.05+.07*math.sin(a),.06)],[.004,.002],A.material('kiki_broom_straw',(.55,.38,.14)),'Fore_L',8,4)
  A.orb('coral delivery shoulder bag',(.15,-.085,hips),(.12,.065,.14),A.material('kiki_delivery_bag',(.65,.28,.16)),'Hips',32,20);A.tube('bag cross body strap',[(-.12,.075,shoulder-.03),(0,.145,hips+.16),(.14,.13,hips)],.012,red,'Spine',10,6)
 if id=='howl':
  cape=A.material('howl_original_diamond_cloth',(.6,.3,.4));surface_pattern(cape,'diamonds')
  for sign in[-1,1]:
   A.panel('full diamond cape panel '+str(sign),[(sign*.04,-.10,shoulder+.03),(sign*.25,-.10,shoulder-.03),(sign*.34,-.14,hips-.12),(sign*.05,-.17,hips-.07)],cape,'Coat_L'if sign>0 else'Coat_R',.025);A.tube('cape gold piping '+str(sign),[(sign*.04,-.10,shoulder+.03),(sign*.05,-.17,hips-.07)],.008,gold,'Spine',10,6)
   A.orb('Howl green drop earring '+str(sign),(sign*.125,.005,head-.07),(.013,.012,.029),A.material('howl_green_jewel',(.11,.34,.17),.28),'Head',20,14)
  A.tube('gold pendant chain',[(-.04,.09,shoulder),(0,.13,shoulder-.08),(.04,.09,shoulder)],.004,gold,'Chest',8,4);A.orb('blue teardrop pendant',(0,.14,shoulder-.10),(.018,.009,.026),blue,'Chest',24,14)
 if id=='sophie':
  straw=A.material('sophie_woven_hat',(.64,.47,.25));A.orb('wide brim woven hat',(0,-.015,h-.01),(.25,.20,.025),straw,'Head',56,16);A.loft('low round straw hat crown',[(h-.01,.13,.11,-.015),(h+.12,.12,.10,-.015),(h+.14,.03,.025,-.015)],straw,'Head',sides=48);A.loft('dark red fabric hat ribbon',[(h+.005,.135,.115,-.015),(h+.047,.135,.115,-.015)],red,'Head',sides=48)
  for z in[shoulder-.09,shoulder-.16,shoulder-.23]:A.orb('linen dress front button '+str(z),(0,.108,z),(.012,.008,.012),navy,'Spine',16,10)
  for sign in[-1,1]:A.face_line('fine old eye crease '+str(sign),[(sign*.03,.10,head-.03),(sign*.065,.093,head-.035)],ink,.0025)
 if id=='ashitaka':
  A.panel('folded red hood behind shoulders',[(-.12,-.09,shoulder+.04),(.12,-.09,shoulder+.04),(.16,-.14,shoulder-.16),(0,-.18,shoulder-.09),(-.16,-.14,shoulder-.16)],red,'Chest',.025)
  A.tube('long recurved hunter bow',[(-.22,-.15,hips-.10),(-.28,-.17,shoulder-.1),(-.20,-.15,h-.08)],[.015,.022,.009],red,'Spine',14,8);A.tube('actual fine bow string',[(-.22,-.15,hips-.10),(-.20,-.15,h-.08)],.003,brown,'Spine',6,3)
  A.tube('physical arrow quiver',[(.16,-.13,hips+.03),(.16,-.13,shoulder-.10)],[.07,.065],brown,'Spine',20,6)
  for i in range(4):x=.12+i*.026;A.tube('one carried arrow '+str(i),[(x,-.13,shoulder-.08),(x,-.13,shoulder+.22)],[.004,.004],brown,'Spine',8,4);A.panel('arrow feather '+str(i),[(x,-.13,shoulder+.13),(x+.025,-.13,shoulder+.18),(x,-.13,shoulder+.22)],navy,'Spine',.006)
 if id=='san':
  fur=A.material('san_cream_wolf_pelt',(.73,.70,.57));A.panel('actual wolf pelt back',[(-.20,-.10,shoulder),(.20,-.10,shoulder),(.21,-.16,hips-.12),(.10,-.17,hips-.08),(0,-.17,hips-.15),(-.10,-.17,hips-.08),(-.21,-.16,hips-.12)],fur,'Spine',.045)
  A.loft('curved cream wolf pelt vest over dark dress',[(hips+.035,h*.12+.015,h*.09+.018,0),(hips+.13,h*.11+.015,h*.085+.018,0),(shoulder-.055,breadth+.015,.108,0),(shoulder-.015,.065,.061,0)],fur,'Chest',sides=56)
  for sign in[-1,1]:
   A.panel('real red cheek marking '+str(sign),[(sign*.05,.106,head-.015),(sign*.08,.098,head-.035),(sign*.075,.095,head-.07)],red,'Head',.003);A.orb('ivory oval earring '+str(sign),(sign*.125,.004,head-.075),(.018,.012,.04),fur,'Head',24,16)
  A.tube('visible necklace cord over wolf pelt',[(-.065,.105,shoulder-.02),(0,.155,shoulder-.075),(.065,.105,shoulder-.02)],.006,brown,'Chest',10,5)
  for i in range(5):x=(i-2)*.024;A.tube('necklace actual tooth '+str(i),[(x,.151,shoulder-.055),(x,.160,shoulder-.125)],[.012,.002],fur,'Chest',12,4)
  A.orb('red ceremonial mask carried on back',(0,-.22,shoulder-.10),(.17,.045,.20),red,'Chest',40,24)
  for x in[-.07,.07]:ring('mask white carved eye ring '+str(x),(x,-.27,shoulder-.08),.045,.045,fur,'Chest',.014)
  horizontal_ring('blue headband',(0,0,head+.06),.132,.10,navy,'Head',.012)
 # Weld real shoulder and wrist surfaces while retaining source bone weights.
 # Costumes and skin keep separate materials; heads are not recolored props.
 coat=A.fuse_parts(mat,.008)
 if child:
  for loop in coat.data.loops:p=coat.data.vertices[loop.vertex_index].co;coat.data.uv_layers.active.data[loop.index].uv.y=(p.z-low)/max(.01,shoulder+.01-low)
 A.fuse_parts(skin,.006)
 A.CTX['socketPoints']=((0,.005,head),(0,.105,head-.09))

def river(row):
 points=[(.2,-2.30,.25),(.10,-1.70,.55),(-.10,-1.10,.80),(0,-.45,.98),(.10,.18,1.20),(0,.76,1.38)]
 defs=[('Root',(0,0,0),(0,0,.1),None),('Spine',points[0],points[1],'Root')]
 for i in range(1,len(points)-1):defs.append(('Segment_'+str(i),points[i],points[i+1],'Spine'if i==1 else'Segment_'+str(i-1)))
 defs.append(('Head',points[-1],(0,1.18,1.43),'Segment_4'))
 for sign,side in[(1,'L'),(-1,'R')]:
  for i,y in enumerate([-1.4,-.65,.10]):defs.append(('Arm_'+side if i==0 else'Arm_'+str(i)+side,(sign*.18,y,.8+i*.14),(sign*.44,y+.12,.8+i*.14),'Spine'if i==0 else'Segment_'+str(i+1)))
 A.rig(row,defs);mist=A.material('river_spirit_pale_body',(.72,.80,.71),.65,.06);ivory=A.material('river_spirit_white_mane',(.83,.83,.70));wood=A.material('river_spirit_carved_wood',(.34,.23,.10));shadow=A.material('river_spirit_wood_recess',(.13,.075,.025));teeth=A.material('river_spirit_old_teeth',(.75,.70,.47));body=A.tube('long white restored river spirit',points,[.025,.13,.21,.25,.27,.25],mist,'Spine',32,7)
 body.vertex_groups.clear()
 for vert in body.data.vertices:
  i=min(range(len(points)-1),key=lambda j:(Vector(points[j])-vert.co).length);name=A.CTX['prefix']+('Spine'if i==0 else'Segment_'+str(min(4,i)));g=body.vertex_groups.get(name)or body.vertex_groups.new(name=name);g.add([vert.index],1,'REPLACE')
 A.orb('actual long carved wooden face',(0,1.04,1.38),(.30,.16,.37),wood,'Head',52,32);A.orb('large kindly wooden nose',(0,1.20,1.40),(.09,.10,.12),wood,'Head',32,20)
 for sign,side in[(1,'L'),(-1,'R')]:
  A.face_line('closed laughing eye '+side,[(sign*.06,1.187,1.49),(sign*.13,1.19,1.51),(sign*.22,1.14,1.46)],shadow,.012)
  for j in range(5):A.tube('long white eyebrow tuft '+side+str(j),[(sign*.07,1.17,1.57),(sign*.17,1.16,1.61+j*.009),(sign*(.28+j*.012),1.07,1.61+j*.008)],[.018,.020,.002],ivory,'Head',12,5)
  for j in range(5):A.face_line('radial wooden age line '+side+str(j),[(sign*.05,1.178,1.62+j*.01),(sign*(.13+j*.02),1.13,1.69+j*.015),(sign*.24,1.02,1.59+j*.015)],shadow,.004)
  for i,y in enumerate([-1.4,-.65,.10]):
   bone='Arm_'+side if i==0 else'Arm_'+str(i)+side;z=.80+i*.14;A.tube('delicate pale water arm '+bone,[(sign*.18,y,z),(sign*.38,y+.04,z+.05),(sign*.47,y+.13,z+.14)],[.045,.029,.015],mist,bone,16,6)
   for k in range(4):A.tube('four light water fingers '+bone+str(k),[(sign*.47,y+.13,z+.14),(sign*(.49+k*.016),y+.17,z+.22+(k-1.5)*.02)],[.009,.002],mist,bone,8,4)
 A.orb('deep smiling mask mouth',(0,1.21,1.20),(.19,.018,.10),shadow,'Head',40,24)
 for i in range(9):x=(i-4)*.039;A.orb('uneven kindly old tooth '+str(i),(x,1.232,1.235-abs(i-4)*.008),(.023,.015,.041+(i%3)*.008),teeth,'Head',20,14)
 for i in range(8):x=(i-3.5)*.045;A.tube('white lower jaw beard tuft '+str(i),[(x,1.13,1.06),(x*.9,1.12,.98),(x*.8,1.12,.95)],[.022,.020,.002],ivory,'Head',12,4)
 for i,p in enumerate(points):
  for j in range(3):A.panel('soft long white body mane '+str(i)+str(j),[(p[0]-.06,p[1]+j*.1,p[2]+.17),(p[0]+.06,p[1]+j*.1,p[2]+.17),(p[0]+.07,p[1]-.22+j*.1,p[2]+.25),(p[0],p[1]-.35+j*.1,p[2]+.20)],ivory,'Spine'if i==0 else'Segment_'+str(min(4,i)),.014)
 A.CTX['socketPoints']=((0,1.04,1.42),(0,1.24,1.20))

A.RECIPES.update({k:human for k in BATCH if k!='river-spirit'});A.RECIPES['river-spirit']=river;A.BATCH=BATCH
if A.args.render_only:A.render()
else:A.build()
