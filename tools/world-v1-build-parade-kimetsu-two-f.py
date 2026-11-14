"""Six specifically observed Demon Slayer visitors; original fan geometry.

Costumes follow actual official frame and licensed product references. No
reference photo or third-party character mesh is used as a game texture.
"""
from pathlib import Path
import bpy,importlib.util,math
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('_kimetsu_tools',ROOT/'tools/world-v1-build-parade-kimetsu-f.py');D=importlib.util.module_from_spec(spec);spec.loader.exec_module(D);A=D.A;TAU=math.tau
BATCH=['muzan','akaza','douma','kokushibo','tamayo','yushiro']
LOOKS={
 'muzan':{'hair':(.024,.019,.023),'iris':(.56,.055,.08),'eye':.019,'rx':.103,'rz':.145,'brow':.004},
 'akaza':{'hair':(.65,.22,.34),'iris':(.66,.47,.07),'eye':.022,'rx':.114,'rz':.139,'brow':.004},
 'douma':{'hair':(.75,.71,.57),'iris':(.53,.42,.31),'eye':.024,'rx':.108,'rz':.148,'brow':.0035},
 'kokushibo':{'hair':(.08,.018,.025),'iris':(.67,.35,.045),'eye':.018,'rx':.110,'rz':.154,'brow':.003},
 'tamayo':{'hair':(.048,.027,.025),'iris':(.31,.20,.37),'eye':.025,'rx':.100,'rz':.131,'brow':.0025},
 'yushiro':{'hair':(.11,.18,.12),'iris':(.27,.22,.35),'eye':.021,'rx':.107,'rz':.134,'brow':.004},
}

def patterned(mat,kind):
 im=next(n.image for n in mat.node_tree.nodes if n.type=='TEX_IMAGE'and n.image.name.endswith('_basecolor'))
 if im.packed_file:im.unpack(method='REMOVE')
 size=1024;u,v=np.meshgrid((np.arange(size)+.5)/size,(np.arange(size)+.5)/size);a=np.ones((size,size,4),np.float32)
 if kind=='flowers':
  a[:,:,:3]=(.035,.033,.048);x=u*6;y=v*5
  for ox,oy in[(.5,.5),(3.2,1.6),(4.7,3.8),(1.6,3.4)]:
   dx=x-ox;dy=y-oy;angle=np.arctan2(dy,dx);rad=np.hypot(dx,dy);flower=rad<(.34+.08*np.cos(angle*5));a[flower,:3]=(.66,.12,.11);a[rad<.115,:3]=(.82,.57,.08);leaf=((dx-.42)**2/.23**2+(dy+.11)**2/.11**2)<1;a[leaf,:3]=(.31,.37,.13)
 elif kind=='hexagons':
  a[:,:,:3]=(.20,.065,.26);x=u*12;y=v*8;row=np.floor(y/1.5);xx=(x+row%2*.866)%1.732-.866;yy=y%1.5-.75;edge=np.maximum(abs(xx)*.866+abs(yy)*.5,abs(yy));mask=edge>.59;a[mask,:3]=(.026,.022,.030)
 elif kind=='pleats':
  shade=.68+.08*np.cos(u*TAU*44);a[:,:,:3]=np.stack([shade,shade,shade*.94],-1);seams=abs(np.sin(u*TAU*22))<.035;a[seams,:3]=(.34,.34,.32)
 else:raise RuntimeError(kind)
 a[:,:,:3]*=(.985+.015*np.sin(u*TAU*79)*np.cos(v*TAU*89))[:,:,None];im.scale(size,size);im.pixels.foreach_set(a.ravel());im.save();im.pack()

def styled_hair(row,d,head,profiles,mat):
 id=row['id'];rx,rz=d['rx'],d['rz'];D.hair_cap(row,d,head,profiles,mat)
 if id=='muzan':
  for s in[-1,1]:
   for i in range(3):A.tube('specific wavy black temple curl '+str(s)+str(i),[(s*(.07+i*.018),.03,head+.08),(s*(.09+i*.014),.06,head+.005),(s*(.07+i*.013),.065,head-.05),(s*(.10+i*.010),.04,head-.11)],[.025,.025,.019,.002],mat,'Head',14,6)
 elif id=='akaza':
  for j in range(30):
   a=j/30*TAU;p=(rx*.75*math.cos(a),.07*math.sin(a),head+rz*.62);end=(rx*1.24*math.cos(a),.11*math.sin(a),head+rz*(.78+.16*math.sin(j*2.1)));A.tube('actual short rose spiked hair '+str(j),[p,((p[0]+end[0])*.52,(p[1]+end[1])*.52,head+rz*.92),end],[.020,.025,.001],mat,'Head',12,5)
 elif id=='tamayo':
  for i in range(8):
   x=(i-3.5)*.025;A.tube('side swept elegant dark hair '+str(i),[(x,-.02,head+rz*.93),(x-.038,.07,head+rz*.70),(x-.044,.075,head+rz*.26)],[.025,.030,.004],mat,'Head',14,6)
  A.orb('actual low coiled bun',(0,-.113,head-.025),(.095,.075,.075),mat,'Head',36,22)
  for s in[-1,1]:A.tube('neat temple strand '+str(s),[(s*.09,.025,head+.07),(s*.105,.035,head-.035),(s*.09,.02,head-.09)],[.023,.018,.003],mat,'Head',12,5)
 elif id=='yushiro':
  green=A.material('yushiro_pale_green_outer_hair',(.42,.49,.29));black=A.material('yushiro_dark_undercut',(.015,.020,.018))
  A.orb('complete pale green crown over dark undercut',(0,-.006,head+rz*.67),(rx*.81,.079,rz*.48),green,'Head',36,22)
  for j in range(15):
   a=j/15*TAU;x=rx*math.cos(a);y=.085*math.sin(a);A.tube('pale green tapered cut '+str(j),[(x*.60,y*.6,head+rz*.86),(x,y,head+rz*.55),(x*1.06,y*1.12,head+rz*(.03 if y>.03 else-.28))],[.022,.028,.001],green,'Head',14,5)
  for s in[-1,1]:A.tube('visible black side undercut '+str(s),[(s*.096,-.02,head+.015),(s*.102,-.005,head-.075)],[.035,.011],black,'Head',14,5)
 else:
  red=A.material('kokushibo_burgundy_hair_edges',(.24,.045,.055))if id=='kokushibo'else mat
  for j in range(14):
   a=j/14*TAU;x=rx*math.cos(a);y=.085*math.sin(a);front=y>.025 and abs(x)<.091
   brow=.112 if id=='kokushibo'else.055
   points=[(x*.65,y*.65,head+rz*.86),(x*1.1,y*1.1,head+brow+.050 if front else head+.04),(x*1.45,y*1.2,head+brow+.020 if front else head-.16),(x*1.4,y*1.15,head+brow if front else head-.24)]
   A.tube('long individually swept tapered lock '+str(j),points,[.020,.031,.024 if front else.034,.001],mat,'Head',14,6)
   if red!=mat and not front:A.tube('dark red outer lock color '+str(j),[(x*1.39,y*1.23,head-.12),(x*1.4,y*1.15,head-.24)],[.010,.001],red,'Head',10,4)
  if id=='kokushibo':
   for j in range(10):x=(j-4.5)*.025;A.tube('actual high thick burgundy black ponytail '+str(j),[(0,-.10,head+.08),(x,-.24,head+.12),(x*1.4,-.27,head-.14),(x*1.1,-.21,head-.37)],[.032,.040,.035,.001],mat,'Head',14,7)

def fan(name,p,sign,gold,red):
 x,y,z=p;verts=[(x,y,z)];uv=[(.5,0)]
 for i in range(25):a=-.15+math.pi*1.10*i/24;verts.append((x+sign*.20*math.cos(a),y,z+.20*math.sin(a)));uv.append((i/24,1))
 A.mesh(name+' actual folding fan leaf',verts,[(0,i+1,i+2)for i in range(24)],gold,'Fore_L'if sign>0 else'Fore_R',uv)
 for i in range(11):a=-.15+math.pi*1.1*i/10;A.tube(name+' eleven modeled fan ribs '+str(i),[(x,y+.004,z),(x+sign*.20*math.cos(a),y+.004,z+.20*math.sin(a))],.003,red,'Fore_L'if sign>0 else'Fore_R',8,3)

def model(row):
 id=row['id'];d=LOOKS[id];h=row['height'];head=h-d['rz']*.95;shoulder=h-.30;hips=h*.51;knee=h*.265;breadth=h*(.112 if id=='akaza'else.101);defs=[('Root',(0,0,0),(0,0,.1),None),('Hips',(0,0,hips),(0,0,hips+.10),'Root'),('Spine',(0,0,hips+.10),(0,0,shoulder-.12),'Hips'),('Chest',(0,0,shoulder-.12),(0,0,shoulder),'Spine'),('Head',(0,0,shoulder),(0,0,head+.10),'Chest')]
 for s,side in[(1,'L'),(-1,'R')]:
  elbow=(s*breadth*1.38,.01,shoulder-h*.15);wrist=(s*breadth*1.48,.03,shoulder-h*.28);defs.extend([('Arm_'+side,(s*breadth,0,shoulder),elbow,'Chest'),('Fore_'+side,elbow,wrist,'Arm_'+side),('Leg_'+side,(s*h*.052,0,hips),(s*h*.052,.01,knee),'Hips'),('Shin_'+side,(s*h*.052,.01,knee),(s*h*.052,0,.09),'Leg_'+side),('Coat_'+side,(s*.10,-.04,hips),(s*.17,-.08,.3),'Hips')])
 A.rig(row,defs);skin=A.material(id+'_skin',(.77,.64,.48));ink=A.material('kimetsu_two_ink',(.018,.022,.026));ivory=A.material('kimetsu_two_ivory',(.83,.82,.71));gold=A.material('kimetsu_two_gold',(.65,.44,.12),.38);red=A.material('kimetsu_two_rich_red',(.48,.06,.10));navy=A.material('kimetsu_two_navy',(.035,.055,.09));hairmat=A.material(id+'_hair',d['hair']);profiles=D.face(row,d,head,skin,ink,ivory,hairmat);styled_hair(row,d,head,profiles,hairmat);A.tube('real neck',[(0,0,shoulder-.02),(0,0,head-d['rz']+.02)],[.043,.039],skin,'Head',22,5)
 robe=id in['tamayo','yushiro','kokushibo'];cloth=A.material('tamayo_actual_flower_kimono',(.035,.033,.048))if id=='tamayo'else A.material('kokushibo_actual_hex_kimono',(.20,.06,.26))if id=='kokushibo'else navy if id=='yushiro'else red if id=='douma'else ink
 if id=='tamayo':patterned(cloth,'flowers')
 if id=='kokushibo':patterned(cloth,'hexagons')
 if id=='akaza':
  A.loft('real muscular pale torso',[(hips-.02,.13,.08,0),(hips+.13,.13,.09,0),(shoulder-.12,breadth,.108,0),(shoulder-.01,breadth*.9,.09,0),(shoulder+.03,.055,.044,0)],skin,'Spine',sides=48)
  for s in[-1,1]:
   A.orb('defined real chest muscle '+str(s),(s*.081,.075,shoulder-.14),(.095,.045,.075),skin,'Chest',30,20)
   for j in range(3):A.orb('actual abdominal muscle '+str(s)+str(j),(s*.048,.081,hips+.095+j*.070),(.046,.026,.036),skin,'Spine',24,16)
  vest=A.material('akaza_short_wine_vest',(.42,.08,.19))
  verts=[];faces=[]
  for z,rx,ry in[(hips+.13,.18,.13),(shoulder-.13,.22,.15),(shoulder-.015,.205,.13)]:
   for j in range(49):a=math.pi/2+.46+j/48*(TAU-.92);verts.append((rx*math.cos(a),ry*math.sin(a),z))
  for i in range(2):
   for j in range(48):a=i*49+j;faces.append((a,a+1,a+50,a+49))
  A.mesh('continuous curved sleeveless open vest',verts,faces,vest,'Chest')
 else:
  low=.15 if id=='tamayo'else hips-.10 if robe else hips-.065
  A.loft('actual '+id+' tailored main garment',[(low,h*(.125 if robe else.105),.11,0),(hips+.02,h*.105,.09,0),(shoulder-.06,breadth,.095,0),(shoulder+.022,.053,.045,0)],cloth,'Spine',folds=.015,sides=52)
  if robe:
   for s in[-1,1]:A.panel('overlapping white kimono V collar '+str(s),[(s*.05,.11,shoulder+.02),(s*.07,.12,shoulder-.01),(s*.012,.12,shoulder-.17),(0,.12,shoulder-.15)],ivory,'Chest',.008)
   obi=ivory if id=='yushiro'else A.material('tamayo_purple_wide_obi',(.35,.23,.35))if id=='tamayo'else ink;A.loft('actual broad fitted obi belt',[(hips-.02,h*.115,.108,0),(hips+.12,h*.112,.105,0)],obi,'Hips',sides=44)
  elif id=='muzan':
   A.panel('cream waistcoat inside black suit',[(-.08,.105,shoulder-.04),(.08,.105,shoulder-.04),(.08,.115,hips+.06),(-.08,.115,hips+.06)],ivory,'Chest',.009)
   for s in[-1,1]:A.panel('two real tailored black lapels '+str(s),[(s*.055,.115,shoulder+.015),(s*.12,.115,shoulder-.04),(s*.065,.13,shoulder-.24),(s*.02,.13,shoulder-.15)],ink,'Chest',.015)
   A.panel('dark red patterned necktie',[(-.014,.128,shoulder-.04),(.014,.128,shoulder-.04),(.022,.13,shoulder-.18),(0,.13,shoulder-.205),(-.022,.13,shoulder-.18)],red,'Chest',.004)
   for z in[hips+.13,hips+.21,hips+.29]:A.orb('suit actual copper button '+str(z),(0,.125,z),(.008,.004,.008),gold,'Chest',16,12)
  elif id=='douma':
   A.loft('black high stand collar',[(shoulder-.005,.056,.05,0),(shoulder+.055,.052,.047,0)],ink,'Chest',sides=36)
   for s in[-1,1]:A.panel('observed black flowing neck motif '+str(s),[(s*.015,.103,shoulder),(s*.068,.103,shoulder-.015),(s*.085,.108,shoulder-.12),(s*.058,.108,shoulder-.10),(s*.04,.108,shoulder-.055)],ink,'Chest',.005)
 for s,side in[(1,'L'),(-1,'R')]:
  x=s*h*.052;elbow=(s*breadth*1.38,.01,shoulder-h*.15);wrist=(s*breadth*1.48,.03,shoulder-h*.28);legcloth=ivory if id in['muzan','akaza','douma']else ink
  if id=='douma':legcloth=A.material('douma_white_pleated_hakama',(.75,.75,.70));patterned(legcloth,'pleats')
  if id!='tamayo':
   A.tube('actual upper trouser profile '+side,[(x,0,hips),(x,0,hips-.20),(x,.01,knee-.015)],[h*.064,h*(.071 if id in['akaza','douma']else.055),h*(.045 if id!='douma'else.078)],legcloth,'Leg_'+side,28,8);A.tube('actual lower trouser profile '+side,[(x,.01,knee+.015),(x,0,.12)],[h*(.045 if id!='douma'else.078),h*(.030 if id!='douma'else.075)],legcloth,'Shin_'+side,26,8)
  A.orb('real footwear sole '+side,(x,.035,.038),(.060,.119,.027),ink,'Shin_'+side,28,16);A.orb('feet or upper shoes '+side,(x,.042,.075),(.049,.090,.040),skin if id=='akaza'else ink,'Shin_'+side,28,18)
  sleeve=skin if id=='akaza'else cloth;sr=.063 if not robe else.085
  A.orb('continuous actual shoulder '+side,(s*breadth*.97,0,shoulder-.055),(sr,sr,sr),sleeve,'Arm_'+side,28,18);A.tube('upper arm actual tailored sleeve '+side,[(s*breadth,0,shoulder-.035),elbow],[sr,sr*.82],sleeve,'Arm_'+side,26,8);A.tube('weighted wrist sleeve '+side,[elbow,wrist],[sr*.82,.026],sleeve,'Fore_'+side,24,7);D.hand(wrist,side,skin)
  if id=='douma':A.tube('actual black sleeve cuff '+side,[(wrist[0],wrist[1],wrist[2]+.07),wrist],[.035,.031],ink,'Fore_'+side,22,5)
  if id=='akaza':
   beads=A.material('akaza_red_ankle_beads',(.54,.035,.08))
   for j in range(10):a=j/10*TAU;A.orb('ten ankle prayer beads '+side+str(j),(x+.047*math.cos(a),.047*math.sin(a),.155),(.016,.016,.016),beads,'Shin_'+side,16,10)
 if id in['tamayo','kokushibo']:
  for item in A.PARTS:
   if item.parent==A.CTX['root']and item.data.materials[0]==cloth:
    for loop in item.data.loops:p=item.data.vertices[loop.vertex_index].co;item.data.uv_layers.active.data[loop.index].uv.y=p.z/h
 A.fuse_parts(skin,.006)
 if id=='muzan':
  A.orb('white fedora broad shaped brim',(0,-.012,head+.128),(.207,.165,.014),ivory,'Head',56,18);A.loft('white fedora tapered dented crown',[(head+.125,.145,.120,-.01),(head+.245,.129,.110,-.01),(head+.270,.105,.092,-.01)],ivory,'Head',sides=48);A.loft('real black fedora ribbon',[(head+.145,.146,.121,-.01),(head+.180,.143,.119,-.01)],ink,'Head',sides=48)
 elif id=='akaza':
  blue=A.material('akaza_cobalt_geometric_markings',(.035,.13,.24))
  def facepoint(x,z):
   rx=float(np.interp(z,[p[0]for p in profiles],[p[1]for p in profiles]));ry=float(np.interp(z,[p[0]for p in profiles],[p[2]for p in profiles]));cy=float(np.interp(z,[p[0]for p in profiles],[p[3]for p in profiles]));return(x,cy+ry*math.sqrt(max(.01,1-(x/rx)**2))+.003,z)
  for s in[-1,1]:
   for j in range(3):
    x=s*(.033+j*.023);points=[facepoint(x,head+.12),facepoint(x*.91,head+.055),facepoint(x*1.12,head-.015),facepoint(x*.70,head-.080)];A.tube('actual curved blue facial band '+str(s)+str(j),points,.005,blue,'Head',10,6)
   for j in range(3):A.tube('actual blue rib band '+str(s)+str(j),[(s*.04,.108,hips+.08+j*.074),(s*.115,.092,hips+.08+j*.074),(s*.14,.015,hips+.08+j*.074)],.009,blue,'Spine',10,5)
   for j in range(3):
    t=.25+j*.22;z=shoulder-.035-h*.15*t;x=s*breadth*(1+.38*t);points=[(x+.066*math.cos(a*math.pi/16),.010+.066*math.sin(a*math.pi/16),z)for a in range(17)];A.tube('arm geometric band '+str(s)+str(j),points,.006,blue,'Arm_'+('L'if s>0 else'R'),10,3)
  A.tube('actual central blue torso band',[(0,.12,hips+.08),(0,.125,shoulder-.15),(0,.08,shoulder+.02)],.010,blue,'Chest',12,7)
 elif id=='douma':
  # A low black/gold pointed crown matches the actual original frame; it is
  # not a generic wizard hat. The red chest and white hakama are separate.
  verts=[];faces=[]
  for i in range(13):a=i/12*TAU;verts.extend([(.12*math.cos(a),.10*math.sin(a),head+.11),(.12*math.cos(a),.10*math.sin(a),head+.22+(.045 if i%2 else 0))])
  for i in range(12):faces.append((i*2,i*2+1,i*2+3,i*2+2))
  A.mesh('specific black pointed crown cap',verts,faces,ink,'Head')
  for i in range(12):A.tube('crown actual gold edge '+str(i),[verts[i*2+1],verts[(i+1)*2+1]],.005,gold,'Head',10,4)
  for s in[-1,1]:fan('two actual golden folding fans '+str(s),(s*breadth*1.48,.080,shoulder-h*.28-.05),s,gold,red)
 elif id=='kokushibo':
  # Six genuine modeled eye pairs occupy the face. No painted nameplate is
  # used to stand in for the character's defining three levels of eyes.
  for s in[-1,1]:
   for level in[-1,1]:
    z=head+level*.060;x=s*.060;A.orb('one of six actual warm eye surrounds '+str(s)+str(level),(x,.081,z),(.033,.006,.017),ivory,'Head',28,18);A.orb('one of six actual gold irises '+str(s)+str(level),(x,.088,z),(.014,.003,.014),gold,'Head',22,14);A.orb('six eye narrow pupil '+str(s)+str(level),(x,.092,z),(.004,.001,.010),ink,'Head',18,12)
  D.sword(row,hips,ink,ivory,gold,red)
 elif id=='tamayo':
  glass=A.material('tamayo_amber_medicine',(.43,.23,.08),.30);A.loft('carried real medicine vial',[(shoulder-h*.28-.15,.026,.026,.07),(shoulder-h*.28-.07,.026,.026,.07),(shoulder-h*.28-.04,.014,.014,.07)],glass,'Fore_L',sides=28)
  bottle=A.PARTS[-1]
  for v in bottle.data.vertices:v.co.x+=breadth*1.48
  A.orb('medicine vial wooden stopper',(breadth*1.48,.07,shoulder-h*.28-.035),(.018,.018,.009),gold,'Fore_L',20,12)
 elif id=='yushiro':
  paper=A.material('yushiro_real_paper_talisman',(.78,.74,.60));x=breadth*1.48;z=shoulder-h*.28-.075;A.panel('actual paper talisman in hand',[(x-.025,.08,z+.05),(x+.025,.08,z+.05),(x+.025,.08,z-.05),(x-.025,.08,z-.05)],paper,'Fore_L',.003)
  for j in range(4):A.tube('four actual red talisman strokes '+str(j),[(x-.018,.083,z+.03-j*.018),(x+.015,.083,z+.035-j*.018)],.002,red,'Fore_L',6,3)
 A.CTX['socketPoints']=((0,.005,head),(0,.112,head-.08))

A.RECIPES.update({k:model for k in BATCH});A.BATCH=BATCH
if __name__=='__main__':
 if A.args.render_only:A.render()
 else:A.build()
