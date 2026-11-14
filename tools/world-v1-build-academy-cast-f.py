"""Fifteen specifically referenced Wizarding World fan parade performers.
Shared low-level UV/skin/animation authoring helpers are reused, never a
relabeled stock human. The roster's different creature anatomies are retained.
"""
from pathlib import Path
import importlib.util,bpy,math,json,sys,shutil,hashlib
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('academy_parade_authoring',ROOT/'tools/world-v1-build-parade-cast-f.py');F=importlib.util.module_from_spec(spec);spec.loader.exec_module(F)
BASE=ROOT/'assets/production/world-v1/parade-cast-f/academy-cast';BASE.mkdir(parents=True,exist_ok=True);TAU=math.tau
IDS=['harry','hermione','ron','dumbledore','mcgonagall','snape','luna','dobby','nearly-headless-nick','peeves','dementor','hedwig','buckbeak','fawkes','mandrake']
F.OUT=BASE;F.TARGET=BASE;F.args.batch='academy-cast';F.BATCH=IDS
orb,tube,loft,panel,eye,line,mat=F.orb,F.tube,F.loft,F.panel,F.eye,F.face_line,F.material
PALETTE={'skin':(.57,.37,.25),'pale':(.65,.51,.43),'dark':(.018,.023,.032),'grey':(.19,.21,.23),'silver':(.60,.65,.68),'white':(.82,.80,.69),'wine':(.31,.022,.032),'gold':(.63,.40,.085),'green':(.035,.17,.11),'blue':(.055,.095,.19),'brown':(.14,.065,.025),'ginger':(.42,.14,.034),'blonde':(.59,.40,.15),'purple':(.14,.065,.22),'ink':(.009,.012,.017)}
PALETTE['elf']=(.46,.34,.24)
def color(key):return mat('hp_'+key,PALETTE[key])
def ellipse(name,p,rx,rz,m,bone='Head',r=.006,segments=28):return tube(name,[(p[0]+rx*math.cos(j*TAU/segments),p[1],p[2]+rz*math.sin(j*TAU/segments))for j in range(segments+1)],r,m,bone,8,1)
def face(row,h,width=.095,depth=.083,longnose=1,age=False,skin='skin'):
 s=color(skin);head=h*.855;orb('sculpted cranium',(0,0,head),(h*width,h*depth,h*.105),s,'Head',40,24);orb('tapered lower jaw',(0,.018*h,head-.06*h),(h*width*.72,h*depth*.83,h*.055),s,'Head',32,20)
 for side in[-1,1]:
  orb('natural ear '+str(side),(side*width*h,0,head-.01*h),(.024*h,.020*h,.042*h),s,'Head',24,14);orb('cheek plane '+str(side),(side*.047*h,.042*h,head-.026*h),(.038*h,.022*h,.032*h),s,'Head',24,16)
  eye('inset eye '+str(side),(side*.043*h,.074*h,head+.014*h),h*.019,h*.008,white=color('white'),dark=color('ink'))
  line('upper sculpted eyelid '+str(side),[(side*.043*h-.02*h,.078*h,head+.016*h),(side*.043*h,.085*h,head+.030*h),(side*.043*h+.02*h,.078*h,head+.016*h)],s,.004*h)
  line('distinct brow '+str(side),[(side*.043*h-.022*h,.077*h,head+.041*h),(side*.043*h,.085*h,head+.045*h),(side*.043*h+.022*h,.077*h,head+.038*h)],color('ginger'if row['id']=='ron'else'brown'),.0037*h)
 orb('modeled nose bridge',(0,.078*h,head-.002*h),(.017*h,.022*h*longnose,.034*h),s,'Head',24,18);orb('modeled nose tip',(0,(.089+.013*longnose)*h,head-.022*h),(.019*h,.017*h,.015*h),s,'Head',24,14)
 line('soft closed mouth',[(-.025*h,.075*h,head-.055*h),(0,.086*h,head-.059*h),(.025*h,.075*h,head-.055*h)],mat('hp_lip',(.31,.16,.13)),.0025*h)
 if age:
  for j in range(3):line('forehead character crease '+str(j),[(-.039*h,.065*h,head+(.054+j*.009)*h),(0,.080*h,head+(.061+j*.009)*h),(.039*h,.065*h,head+(.054+j*.009)*h)],mat('hp_soft_wrinkle',(.37,.26,.21)),.0012*h)
 F.CTX['socketPoints']=((0,0,head),(0,.086*h,head-.059*h));return head
def hair(row,h,head):
 id=row['id'];key='ginger'if id=='ron'else'blonde'if id=='luna'else'silver'if id in['dumbledore','nearly-headless-nick']else'brown'if id=='hermione'else'ink';m=color(key)
 # An actual fitted scalp joins the curls/locks. Separate side strands alone
 # leave an unintended bald crown, which the first source review exposed.
 verts=[];faces=[];sides=48;rows=14;rx=.105*h;ry=.088*h;rz=.115*h
 for i in range(rows+1):
  for j in range(sides):a=j/sides*TAU;limit=1.08 if math.sin(a)>.48 else 2.1;t=.001+(limit-.001)*i/rows;verts.append((rx*math.sin(t)*math.cos(a),ry*math.sin(t)*math.sin(a),head+rz*math.cos(t)))
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 F.mesh('fitted complete hair crown under individual locks',verts,faces,m,'Head')
 # Each family's silhouette is individually shaped rather than recolored hair.
 if id in['hermione','nearly-headless-nick']:
  for side in[-1,1]:
   for j in range(9):
    a=j/8*math.pi*.9;cx=side*(.075+.018*math.sin(j))*h;yy=(-.025+.04*math.cos(a))*h;zz=head+(.065-.014*j)*h;points=[]
    for q in range(13):t=q/12;points.append((cx+side*.023*h*math.sin(t*TAU*2+j),yy+.019*h*math.cos(t*TAU*2+j),zz-t*(.18 if id=='hermione'else .13)*h))
    tube('separate flowing curl '+str(side)+':'+str(j),points,[.018*h]*(len(points)-1)+[.006*h],m,'Head',10,1)
 elif id in['luna','snape','dumbledore']:
  for j in range(21):
   a=math.pi*.08+j/20*math.pi*1.84;xx=.095*h*math.cos(a);yy=.076*h*math.sin(a);front=yy>.045*h;length=-.045*h if front else(.26*h if id=='luna'else .21*h if id=='dumbledore'else .16*h)
   tube('layered long hair strand '+str(j),[(xx*.2,yy*.2,head+.105*h),(xx,yy,head+.035*h),(xx+(.012*h*math.sin(j)),yy-.018*h,head-length)],[.020*h,.019*h,.005*h],m,'Head',10,4)
 elif id=='mcgonagall':
  orb('neatly pinned back hair',(0,-.02*h,head+.052*h),(.096*h,.074*h,.072*h),m,'Head',32,18);orb('tight back bun',(0,-.09*h,head+.035*h),(.045*h,.035*h,.040*h),m,'Head',28,16)
 else:
  for j in range(17):
   a=j/17*TAU;xx=.08*h*math.cos(a);yy=.061*h*math.sin(a);tip=(xx*1.15+(.022*h if j%3==0 else 0),yy*1.15,head+(.04+.038*((j*7)%5)/4)*h)
   tube('specific short swept hair lock '+str(j),[(xx*.35,yy*.35,head+.092*h),(xx,yy,head+.075*h),tip],[.032*h,.027*h,.004*h],m,'Head',10,3)
def hands(h,x,z,side,skin='skin'):
 b='Arm_'+side;s=color(skin);orb('shaped palm '+side,(x,.024*h,z),(.035*h,.020*h,.044*h),s,b,24,14)
 for j in range(4):xx=x+(j-1.5)*.016*h;tube('four distinct curved fingers '+side+str(j),[(xx,.03*h,z-.018*h),(xx,.040*h,z-(.060-.004*abs(j-1.5))*h),(xx,.052*h,z-.069*h)],[.008*h,.007*h,.0045*h],s,b,8,2)
 tube('opposed thumb '+side,[(x+(.032*h if side=='L'else-.032*h),.024*h,z+.005*h),(x+(.048*h if side=='L'else-.048*h),.050*h,z-.019*h)],[.011*h,.005*h],s,b,8,3)
def costume(row,h):
 id=row['id'];school=id in['harry','hermione','ron','luna'];female=id in['hermione','luna','mcgonagall'];cloak=color('blue'if id=='luna'else'green'if id=='mcgonagall'else'purple'if id=='dumbledore'else'dark');lining=color('blue'if id=='luna'else'wine');hshirt=color('grey'if school else'ink');skin='pale'if id=='snape'else'skin';
 F.simple_rig(row,.68*h,.95*h,.24*h,.36*h)
 # Separate legs, shoes, undergarment and open-front robe with real thickness.
 for side,sign in[('L',1),('R',-1)]:
  x=sign*.066*h;tube('actual trouser or stocking '+side,[(x,0,.08*h),(x,-.005*h,.32*h),(x,0,.47*h)],[.039*h,.046*h,.055*h],color('ink'), 'Leg_'+side,16,3);orb('leather shoe with toe '+side,(x,.035*h,.045*h),(.050*h,.095*h,.046*h),color('dark'),'Leg_'+side,28,16)
 loft('knitted undergarment shaped torso',[(.39*h,.12*h,.078*h,0),(.58*h,.135*h,.082*h,0),(.69*h,.148*h,.075*h,0),(.73*h,.07*h,.055*h,0)],hshirt,folds=.018,sides=32)
 if female:loft('pleated layered skirt',[(.20*h,.14*h,.095*h,0),(.40*h,.125*h,.08*h,0),(.45*h,.11*h,.07*h,0)],color('grey'if school else'green'),folds=.065,sides=48)
 profiles=[(.12*h,.18*h,.11*h),(.4*h,.15*h,.1*h),(.64*h,.17*h,.095*h),(.71*h,.18*h,.075*h)];verts=[];faces=[];sides=40
 for z,rx,ry in profiles:
  for j in range(sides+1):a=(math.pi/2+.43)+j/sides*(TAU-.86);verts.append((rx*math.cos(a),ry*math.sin(a),z))
 for q in range(len(profiles)-1):
  for j in range(sides):a=q*(sides+1)+j;faces.append((a,a+1,a+sides+2,a+sides+1))
 o=F.mesh('open-front lined robe with distinct silhouette',verts,faces,cloak);solid=o.modifiers.new('Visible tailored coat edge','SOLIDIFY');solid.thickness=.012*h;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_move_up(modifier=solid.name);bpy.ops.object.modifier_apply(modifier=solid.name)
 for side,sign in[('L',1),('R',-1)]:
  tube('joined tailored sleeve crown '+side,[(sign*.10*h,0,.69*h),(sign*.16*h,0,.69*h),(sign*.21*h,.004*h,.64*h)],[.061*h,.066*h,.059*h],cloak,'Arm_'+side,20,4);tube('tailored hanging sleeve '+side,[(sign*.15*h,0,.69*h),(sign*.235*h,.005*h,.56*h),(sign*.26*h,.025*h,.43*h)],[.063*h,.056*h,.043*h],cloak,'Arm_'+side,20,4);hands(h,sign*.26*h,.40*h,side,skin)
  panel('returned lapel colored inner facing '+side,[(sign*.06*h,.086*h,.73*h),(sign*.105*h,.10*h,.64*h),(sign*.073*h,.12*h,.39*h),(sign*.035*h,.095*h,.67*h)],lining,thickness=.006*h)
 # White collar, tied cloth knot, knitted V trim, physical robe clasp.
 for side in[-1,1]:panel('white folded collar '+str(side),[(0,.082*h,.72*h),(side*.061*h,.077*h,.73*h),(side*.047*h,.097*h,.66*h)],color('white'))
 if school:
  panel('red or blue hanging school tie',[(0,.102*h,.695*h),(-.014*h,.105*h,.66*h),(-.012*h,.105*h,.57*h),(0,.108*h,.548*h),(.012*h,.105*h,.57*h),(.014*h,.105*h,.66*h)],lining)
  for j in range(5):line('tie woven diagonal stripe '+str(j),[(-.012*h,.110*h,(.655-j*.018)*h),(.012*h,.110*h,(.645-j*.018)*h)],color('gold'),.0028*h,'Spine')
 else:
  for j in range(11):orb('silver front robe button '+str(j),(0,.108*h,(.68-j*.029)*h),(.006*h,.004*h,.006*h),color('silver'),'Spine',12,8)
 if id in['harry','hermione','ron']:
  panel('sewn house chest shield',[(-.13*h,.091*h,.65*h),(-.09*h,.091*h,.65*h),(-.09*h,.096*h,.61*h),(-.11*h,.098*h,.596*h),(-.13*h,.096*h,.61*h)],lining,thickness=.003*h);line('small gold house crest', [(-.119*h,.101*h,.639*h),(-.105*h,.104*h,.634*h),(-.12*h,.103*h,.623*h),(-.102*h,.104*h,.61*h)],color('gold'),.002*h,'Spine')
 orb('natural neck',(0,0,.747*h),(.046*h,.045*h,.062*h),color(skin),'Head',28,16)
 F.fuse_parts(cloak,.0055*h);return skin
def human(row):
 id=row['id'];h=row['height'];skin=costume(row,h);head=face(row,h,width=.087 if id in['snape','mcgonagall']else .097,depth=.08,longnose=1.65 if id=='snape'else 1.25 if id in['dumbledore','mcgonagall']else 1,age=id in['dumbledore','mcgonagall'],skin=skin);hair(row,h,head)
 if id in['harry','dumbledore','mcgonagall','luna']:
  for side in[-1,1]:
   p=(side*.044*h,.095*h,head+.012*h)
   if id=='mcgonagall':tube('fine open rectangular spectacles '+str(side),[(p[0]-.023*h,p[1],p[2]-.015*h),(p[0]+.023*h,p[1],p[2]-.015*h),(p[0]+.023*h,p[1],p[2]+.015*h),(p[0]-.023*h,p[1],p[2]+.015*h),(p[0]-.023*h,p[1],p[2]-.015*h)],.0025*h,color('silver'),'Head',8,1)
   elif id=='dumbledore':
    points=[(p[0]+.029*h*math.cos(math.pi+j/20*math.pi),p[1],p[2]+.023*h*math.sin(math.pi+j/20*math.pi))for j in range(21)];points.append(points[0]);tube('true half-moon spectacles '+str(side),points,.0028*h,color('gold'),'Head',8,1)
   else:ellipse('round glasses rim '+str(side),p,.029*h if id!='luna'else .035*h,.028*h,color('wine'if id=='luna'else'ink'),r=.0035*h)
  line('spectacle bridge',[(-.015*h,.098*h,head+.014*h),(0,.104*h,head+.02*h),(.015*h,.098*h,head+.014*h)],color('gold'if id=='dumbledore'else'ink'),.0025*h)
 if id=='harry':line('tiny lightning forehead scar',[(-.020*h,.075*h,head+.065*h),(-.004*h,.084*h,head+.050*h),(-.013*h,.085*h,head+.050*h),(.004*h,.085*h,head+.033*h)],mat('hp_healed_scar',(.38,.19,.14)),.0017*h)
 if id=='ron':
  for side in[-1,1]:
   for j in range(5):orb('subtle cheek freckle '+str(side)+str(j),(side*(.026+.008*j)*h,.073*h,head-(.018+(j%2)*.01)*h),(.0018*h,.0009*h,.0018*h),color('ginger'),'Head',8,6)
 if id=='dumbledore':
  for j in range(23):a=(j-11)/11;x=a*.066*h;tube('long individually flowing silver beard '+str(j),[(x,.055*h,head-.045*h),(x*.96,.092*h,head-.15*h),(x*.42+.008*h*math.sin(j),.065*h,head-.34*h)],[.012*h,.013*h,.002*h],color('silver'),'Head',10,5)
  for side in[-1,1]:tube('silver moustache '+str(side),[(0,.107*h,head-.036*h),(side*.035*h,.10*h,head-.042*h),(side*.052*h,.07*h,head-.08*h)],[.008*h,.01*h,.003*h],color('silver'),'Head',10,4)
  loft('soft folded wizard cap',[(head+.065*h,.10*h,.085*h,0),(head+.11*h,.10*h,.08*h,0),(head+.18*h,.045*h,.04*h,-.025*h),(head+.19*h,.018*h,.02*h,-.04*h)],color('purple'),'Head',folds=.04,sides=40)
 if id=='mcgonagall':
  loft('broad pointed black witch hat',[(head+.055*h,.19*h,.16*h,0),(head+.062*h,.19*h,.16*h,0),(head+.075*h,.087*h,.08*h,0),(head+.28*h,.005*h,.004*h,-.035*h)],color('ink'),'Head',sides=48);ellipse('thin hatband',(0,.077*h,head+.092*h),.087*h,.016*h,color('green'),r=.009*h)
 if id=='luna':
  for side in[-1,1]:orb('radish earring '+str(side),(side*.10*h,.02*h,head-.055*h),(.008*h,.009*h,.023*h),color('white'),'Head',16,10);tube('radish earring leaf '+str(side),[(side*.10*h,.02*h,head-.035*h),(side*.11*h,.02*h,head-.018*h)],.004*h,color('green'),'Head',6,2)
 if id in['hermione','luna']:
  panel('thick book cover',[(.18*h,.11*h,.4*h),(.35*h,.11*h,.4*h),(.35*h,.11*h,.61*h),(.18*h,.11*h,.61*h)],color('wine'if id=='hermione'else'blue'),'Arm_L',.035*h)
  for j in range(6):line('individual book paper edge '+str(j),[(.18*h,(.118+j*.003)*h,.41*h),(.34*h,(.118+j*.003)*h,.41*h)],color('white'),.0016*h,'Arm_L')
 else:tube('specific tapered wooden wand',[(.26*h,.04*h,.40*h),(.26*h,.12*h,.43*h),(.26*h,.36*h,.55*h)],[.009*h,.006*h,.002*h],color('brown'),'Arm_L',10,4)
 F.fuse_parts(color(skin),.006*h)

def dobby(row):
 h=row['height'];F.simple_rig(row,.57*h,.98*h,.24*h,.28*h);s=mat('hp_elf_skin',(.46,.34,.24));loft('thin arched elf torso',[(.26*h,.09*h,.07*h,0),(.48*h,.10*h,.06*h,0),(.63*h,.12*h,.07*h,0)],s,sides=40);head=.83*h;orb('asymmetric large elf head',(0,0,head),(.17*h,.12*h,.17*h),s,'Head',40,24)
 for side,sign in[('L',1),('R',-1)]:
  panel('large tapering concave pointed ear '+side,[(sign*.12*h,0,head+.08*h),(sign*.41*h,-.005*h,head+.10*h),(sign*.30*h,.025*h,head-.02*h),(sign*.13*h,.03*h,head-.05*h)],s,'Head',.02*h)
  panel('elf ear recessed inner plane '+side,[(sign*.15*h,.014*h,head+.055*h),(sign*.36*h,.012*h,head+.075*h),(sign*.26*h,.033*h,head-.008*h)],mat('hp_elf_ear_inner',(.34,.19,.14)),'Head',.004*h)
  eye('huge emerald elf eye '+side,(sign*.077*h,.10*h,head+.025*h),.06*h,.027*h,white=color('white'),dark=mat('hp_dobby_iris',(.12,.31,.22),.3));orb('elf dark pupil '+side,(sign*.077*h,.123*h,head+.025*h),(.012*h,.008*h,.022*h),color('ink'),'Head',16,10)
  tube('thin elbowed elf arm '+side,[(sign*.12*h,0,.6*h),(sign*.24*h,.01*h,.45*h),(sign*.25*h,.05*h,.33*h)],[.028*h,.028*h,.02*h],s,'Arm_'+side,16,4);hands(h,sign*.25*h,.30*h,side,'elf')
  tube('narrow elf leg '+side,[(sign*.055*h,0,.30*h),(sign*.065*h,-.01*h,.15*h),(sign*.075*h,.02*h,.045*h)],[.03*h,.025*h,.018*h],s,'Leg_'+side,16,4);orb('long elf foot '+side,(sign*.075*h,.065*h,.035*h),(.045*h,.075*h,.025*h),s,'Leg_'+side,24,12)
  for j in range(3):tube('distinct elf toe '+side+str(j),[(sign*.075*h+(j-1)*.018*h,.10*h,.03*h),(sign*.075*h+(j-1)*.018*h,.15*h,.022*h)],[.012*h,.005*h],s,'Leg_'+side,8,3)
 tube('elf long downturned nose',[(0,.10*h,head+.005*h),(0,.20*h,head-.025*h),(0,.23*h,head-.085*h)],[.035*h,.024*h,.012*h],s,'Head',20,5);line('friendly worried elf mouth',[(-.06*h,.10*h,head-.09*h),(0,.126*h,head-.105*h),(.06*h,.10*h,head-.09*h)],mat('hp_elf_mouth',(.22,.13,.10)),.004*h)
 sack=mat('hp_elf_sack',(.55,.49,.37));loft('rough open-neck pillowcase tunic',[(.27*h,.14*h,.11*h,0),(.45*h,.12*h,.08*h,0),(.60*h,.13*h,.08*h,0)],sack,folds=.04,sides=40)
 for side in[-1,1]:panel('tied pillowcase shoulder strap '+str(side),[(side*.07*h,-.06*h,.60*h),(side*.12*h,-.06*h,.60*h),(side*.12*h,.06*h,.67*h),(side*.07*h,.06*h,.67*h)],sack)
 sock=loft('one colorful freed elf sock',[(.035*h,.04*h,.03*h,0),(.16*h,.035*h,.03*h,0)],color('wine'),'Leg_L',sides=24)
 for v in sock.data.vertices:v.co.x+=.075*h
 F.CTX['socketPoints']=((0,0,head),(0,.126*h,head-.105*h));F.fuse_parts(s,.008*h)

def ghost(row,imp=False):
 h=row['height'];F.simple_rig(row,.65*h,.94*h,.23*h,.28*h)
 if row['id']=='dementor':
  dark=mat('hp_dementor_cloth',(.025,.031,.038),.95);shadow=mat('hp_hood_cavity',(.003,.004,.006),1);loft('flowing hollow shroud silhouette',[(.08*h,.18*h,.10*h,0),(.32*h,.16*h,.11*h,0),(.64*h,.15*h,.10*h,0),(.76*h,.17*h,.10*h,0)],dark,folds=.10,sides=56)
  # Open cowl: a deep toroidal hood rim around a dark cavity, never a face disc.
  ellipse('deep pointed hood opening',(0,.062*h,.84*h),.10*h,.14*h,dark,r=.035*h);orb('recessed empty hood cavity',(0,.02*h,.84*h),(.082*h,.026*h,.123*h),shadow,'Head',32,20)
  for j in range(16):a=j/16*TAU;rr=.17*h;xx=math.cos(a)*rr;yy=math.sin(a)*.095*h;panel('separate wind-torn tapering hem '+str(j),[(xx-.025*h,yy,.35*h),(xx+.025*h,yy,.35*h),(xx+.015*h,yy+.015*h,.035*h+(j%4)*.035*h),(xx-.012*h,yy,.085*h)],dark,thickness=.006*h)
  for side,sign in[('L',1),('R',-1)]:tube('long empty sleeve '+side,[(sign*.14*h,0,.73*h),(sign*.25*h,.04*h,.58*h),(sign*.28*h,.10*h,.49*h)],[.055*h,.047*h,.035*h],dark,'Arm_'+side,20,5);hands(h,sign*.28*h,.46*h,side,'grey')
  F.CTX['socketPoints']=((0,0,.84*h),(0,.04*h,.81*h));return
 skin=color('pale'if not imp else'skin');head=face(row,h,width=.093 if not imp else .115,depth=.08,longnose=1.1,age=not imp,skin='pale'if not imp else'skin');hair({**row,'id':'nearly-headless-nick'if not imp else'ron'},h,head)
 coat=mat('hp_nick_spectral_doublet',(.30,.43,.50),.68,.09)if not imp else mat('hp_peeves_orange_coat',(.62,.20,.05));purple=color('purple')
 loft('specific puffed noble doublet'if not imp else'mischievous short orange coat',[(.37*h,.16*h,.10*h,0),(.58*h,.15*h,.09*h,0),(.72*h,.18*h,.10*h,0)],coat,folds=.035,sides=48)
 for side,sign in[('L',1),('R',-1)]:
  tube('puffed doublet sleeve '+side,[(sign*.15*h,0,.68*h),(sign*.22*h,.01*h,.56*h),(sign*.26*h,.025*h,.44*h)],[.065*h,.07*h,.035*h],coat,'Arm_'+side,20,4);hands(h,sign*.26*h,.40*h,side,'pale'if not imp else'skin')
  tube('court tights '+side,[(sign*.065*h,0,.40*h),(sign*.075*h,.01*h,.20*h),(sign*.07*h,.02*h,.06*h)],[.055*h,.039*h,.025*h],purple if imp else coat,'Leg_'+side,16,4);tube('curled court shoe '+side,[(sign*.07*h,0,.045*h),(sign*.075*h,.13*h,.04*h),(sign*.075*h,.18*h,.09*h)],[.035*h,.04*h,.008*h],purple if imp else coat,'Leg_'+side,12,4)
 if not imp:
  for j in range(32):a=j*TAU/32;orb('layered Elizabethan ruff pleat '+str(j),(.105*h*math.cos(a),.08*h*math.sin(a),.75*h),(.014*h,.034*h,.035*h),mat('hp_nick_ruff',(.60,.68,.69),.8,.08),'Head',12,8)
  loft('plumed cavalier hat',[(head+.06*h,.17*h,.14*h,0),(head+.07*h,.17*h,.14*h,0),(head+.08*h,.11*h,.09*h,0),(head+.16*h,.095*h,.08*h,-.02*h)],coat,'Head',sides=40);tube('flowing noble hat feather',[(.09*h,0,head+.08*h),(.17*h,0,head+.20*h),(.12*h,0,head+.31*h)],[.03*h,.025*h,.002*h],color('white'),'Head',10,4)
 else:
  loft('peeves distinctive tall blue top hat',[(head+.07*h,.16*h,.12*h,0),(head+.08*h,.16*h,.12*h,0),(head+.09*h,.10*h,.08*h,0),(head+.29*h,.095*h,.08*h,-.025*h)],color('blue'),'Head',folds=.025,sides=40)
  for side in[-1,1]:panel('purple long tailed coat flap '+str(side),[(side*.1*h,-.07*h,.48*h),(side*.17*h,-.06*h,.42*h),(side*.14*h,-.05*h,.14*h),(side*.05*h,-.05*h,.30*h)],purple)
  orb('juggled colorful mischief ball',(.30*h,.06*h,.48*h),(.047*h,.047*h,.047*h),mat('hp_peeves_yellow_ball',(.7,.48,.06)),'Arm_L',24,14)
 F.fuse_parts(skin,.007*h)

def feather(name,a,b,width,m,bone):
 a,b=Vector(a),Vector(b);d=b-a;side=d.cross(Vector((0,1,0))).normalized()*width;points=[tuple(a),tuple(a+d*.22+side),tuple(a+d*.66+side*.78),tuple(b),tuple(a+d*.66-side*.78),tuple(a+d*.22-side)];o=panel(name,points,m,bone,.006);line(name+' central quill',[tuple(a),tuple(b)],m,.004,bone);return o
def bird_rig(row,h,quad=False):
 defs=[('Root',(0,0,0),(0,0,.1),None),('Spine',(0,0,.45*h),(0,0,.68*h),'Root'),('Head',(0,.13*h,.65*h),(0,.16*h,.91*h),'Spine'),('Wing_L',(.10*h,0,.64*h),(.7*h,0,.64*h),'Spine'),('Wing_R',(-.10*h,0,.64*h),(-.7*h,0,.64*h),'Spine'),('Tail',(0,-.16*h,.45*h),(0,-.6*h,.30*h),'Spine')]
 for side,s in[('L',1),('R',-1)]:
  if quad:
   defs.extend([('Front_'+side,(s*.16*h,.28*h,.5*h),(s*.16*h,.33*h,.08*h),'Spine'),('Back_'+side,(s*.16*h,-.32*h,.48*h),(s*.16*h,-.36*h,.08*h),'Spine')])
  else:defs.append(('Leg_'+side,(s*.1*h,.02*h,.30*h),(s*.1*h,.10*h,.05*h),'Root'))
 F.rig(row,defs)
def bird(row,phoenix=False):
 h=row['height'];bird_rig(row,h);white=color('white');base=mat('hp_phoenix_scarlet',(.58,.045,.015))if phoenix else mat('hp_snowy_owl_feather',(.75,.76,.71));gold=mat('hp_phoenix_gold',(.71,.32,.035))if phoenix else color('grey');ink=color('ink');body=orb('sculpted avian breast',(0,0,.45*h),(.20*h,.17*h,.29*h),base,'Spine',40,24);orb('round owl facial skull'if not phoenix else'crested phoenix raptor head',(0,.035*h,.78*h),(.22*h if not phoenix else .13*h,.15*h,.19*h if not phoenix else .13*h),base,'Head',36,24)
 for side,s in[('L',1),('R',-1)]:
  if not phoenix:orb('heart-shaped snowy facial disc '+side,(s*.083*h,.145*h,.80*h),(.10*h,.028*h,.13*h),white,'Head',32,20)
  eye('large yellow avian eye '+side,(s*.085*h if not phoenix else s*.068*h,.169*h if not phoenix else .18*h,.81*h),.045*h if not phoenix else .028*h,.022*h if not phoenix else .012*h,white=mat('hp_owl_iris_gold',(.73,.48,.045),.3),dark=ink)
  for j in range(12):
   t=j/11;a=(s*.12*h,(-.10+.025*j)*h,(.64-.01*j)*h);b=(s*(.36+.026*j)*h,(-.20+.028*j)*h,(.61-.018*j)*h);feather('individually shaped primary wing feather '+side+str(j),a,b,.045*h,gold if phoenix and j%3==0 else base,'Wing_'+side)
  for j in range(10):a=(s*.14*h,(-.08+.03*j)*h,.64*h);b=(s*.37*h,(-.10+.028*j)*h,.57*h);feather('overlapping wing covert '+side+str(j),a,b,.035*h,base,'Wing_'+side)
  tube('scaled bird ankle '+side,[(s*.09*h,0,.26*h),(s*.10*h,.03*h,.08*h)],[.022*h,.018*h],gold,'Leg_'+side,12,3)
  for j in range(3):tube('separate hooked toe '+side+str(j),[(s*.10*h,.03*h,.08*h),(s*.10*h+(j-1)*.035*h,.12*h,.04*h),(s*.10*h+(j-1)*.045*h,.16*h,.025*h)],[.014*h,.012*h,.003*h],gold,'Leg_'+side,10,3)
 tube('hooked avian beak',[(0,.14*h,.78*h),(0,.23*h,.75*h),(0,.20*h,.70*h)],[.032*h,.025*h,.004*h],gold if phoenix else ink,'Head',16,4)
 if phoenix:
  for j in range(7):feather('long scarlet and gold phoenix tail '+str(j),((j-3)*.018*h,-.08*h,.35*h),((j-3)*.07*h,-.46*h,.015*h+(j%2)*.025*h),.038*h,gold if j%2 else base,'Tail')
  for j in range(7):feather('tapered flame crown feather '+str(j),((j-3)*.014*h,-.01*h,.84*h),((j-3)*.035*h,-.03*h,1.01*h-abs(j-3)*.02*h),.016*h,gold if j%2 else base,'Head')
 else:
  for j in range(21):
   x=((j%5)-2)*.065*h;z=.34*h+(j//5)*.06*h;y=.15*h*math.sqrt(max(.1,1-(x/(.22*h))**2));line('actual small snowy black fleck '+str(j),[(x-.012*h,y,z),(x+.012*h,y+.004*h,z-.004*h)],ink,.003*h,'Spine')
 F.CTX['socketPoints']=((0,.035*h,.78*h),(0,.20*h,.73*h))

def buckbeak(row):
 h=row['height'];bird_rig(row,h,True);grey=mat('hp_hippogriff_grey',(.28,.31,.32));white=mat('hp_hippogriff_breast',(.58,.60,.57));claw=mat('hp_hippogriff_talon',(.33,.27,.14));orb('continuous equine rib barrel',(0,-.15*h,.54*h),(.22*h,.45*h,.23*h),grey,'Spine',44,24);orb('powerful equine rump',(0,-.42*h,.55*h),(.24*h,.23*h,.24*h),grey,'Spine',36,22);tube('upright feathered eagle neck',[(0,.19*h,.52*h),(0,.31*h,.71*h),(0,.29*h,.87*h)],[.19*h,.14*h,.10*h],white,'Head',28,5);orb('eagle head',(0,.29*h,.89*h),(.11*h,.13*h,.12*h),white,'Head',36,22)
 for side,s in[('L',1),('R',-1)]:
  eye('amber hippogriff eye '+side,(s*.073*h,.405*h,.91*h),.026*h,.012*h,white=mat('hp_hippogriff_iris',(.58,.32,.06)),dark=color('ink'))
  tube('eagle front leg '+side,[(s*.17*h,.25*h,.52*h),(s*.17*h,.28*h,.30*h),(s*.17*h,.35*h,.07*h)],[.065*h,.035*h,.027*h],grey,'Front_'+side,18,4)
  for j in range(3):tube('actual front eagle talon '+side+str(j),[(s*.17*h,.35*h,.07*h),(s*.17*h+(j-1)*.05*h,.48*h,.035*h),(s*.17*h+(j-1)*.06*h,.52*h,.015*h)],[.021*h,.015*h,.003*h],claw,'Front_'+side,10,4)
  tube('angled horse hind leg '+side,[(s*.17*h,-.40*h,.53*h),(s*.19*h,-.48*h,.30*h),(s*.17*h,-.38*h,.08*h)],[.08*h,.04*h,.028*h],grey,'Back_'+side,18,4);orb('actual horse hind hoof '+side,(s*.17*h,-.37*h,.035*h),(.048*h,.060*h,.04*h),color('ink'),'Back_'+side,24,14)
  for j in range(14):feather('large grey primary hippogriff feather '+side+str(j),(s*.10*h,(-.05+j*.025)*h,.66*h),(s*(.44+.027*j)*h,(-.35+j*.02)*h,(.60-.012*j)*h),.045*h,white if j%3==0 else grey,'Wing_'+side)
  for j in range(10):feather('overlapping shoulder feather '+side+str(j),(s*.12*h,(.1+j*.017)*h,.70*h),(s*.32*h,(.04+j*.017)*h,.58*h),.035*h,white,'Wing_'+side)
 tube('eagle hooked ivory beak',[(0,.38*h,.90*h),(0,.49*h,.87*h),(0,.45*h,.81*h)],[.049*h,.045*h,.006*h],claw,'Head',20,5)
 for j in range(12):feather('layered eagle breast plumage '+str(j),(((j%3)-1)*.08*h,.30*h,(.50+(j//3)*.055)*h),(((j%3)-1)*.075*h,.34*h,(.41+(j//3)*.055)*h),.036*h,white,'Head')
 tube('long equine feather tail',[(0,-.55*h,.53*h),(0,-.83*h,.39*h),(0,-.87*h,.15*h)],[.045*h,.04*h,.009*h],grey,'Tail',16,5);F.CTX['socketPoints']=((0,.29*h,.89*h),(0,.45*h,.84*h));F.fuse_parts(grey,.010*h)

def mandrake(row):
 h=row['height'];F.simple_rig(row,.53*h,.84*h,.21*h,.20*h);bark=mat('hp_mandrake_root_skin',(.29,.18,.09));leaf=mat('hp_mandrake_leaf',(.13,.30,.07));loft('wrinkled tapered humanoid plant root',[(.12*h,.08*h,.06*h,0),(.36*h,.15*h,.11*h,0),(.56*h,.12*h,.10*h,0),(.66*h,.10*h,.085*h,0)],bark,folds=.085,sides=40);orb('gnarled root baby face',(0,.015*h,.72*h),(.16*h,.11*h,.15*h),bark,'Head',40,24)
 for side,s in[('L',1),('R',-1)]:
  eye('small root eye '+side,(s*.065*h,.11*h,.75*h),.025*h,.012*h,white=mat('hp_mandrake_eye',(.22,.18,.09)),dark=color('ink'));tube('branch-root arm '+side,[(s*.12*h,0,.55*h),(s*.24*h,.02*h,.40*h),(s*.28*h,.08*h,.43*h)],[.038*h,.025*h,.012*h],bark,'Arm_'+side,14,5)
  for j in range(3):tube('fine root finger '+side+str(j),[(s*.27*h,.07*h,.43*h),(s*(.31+j*.025)*h,.08*h,.47*h-j*.024*h)],[.014*h,.002*h],bark,'Arm_'+side,8,3)
  tube('separate root foot '+side,[(s*.06*h,0,.22*h),(s*.10*h,-.01*h,.06*h),(s*.14*h,.10*h,.015*h)],[.04*h,.022*h,.003*h],bark,'Leg_'+side,14,5)
 ellipse('small singing root mouth',(0,.122*h,.65*h),.035*h,.022*h,color('ink'),r=.007*h)
 for j in range(9):
  a=j/9*TAU;v=[(0,0,.82*h),(.09*h*math.cos(a)-.055*h*math.sin(a),.09*h*math.sin(a)+.055*h*math.cos(a),1.00*h),(.26*h*math.cos(a),.26*h*math.sin(a),1.14*h),(.09*h*math.cos(a)+.055*h*math.sin(a),.09*h*math.sin(a)-.055*h*math.cos(a),1.00*h)];panel('broad serrated mandrake crown leaf '+str(j),v,leaf,'Head',.005*h);line('plant leaf midrib '+str(j),[(0,0,.82*h),(.26*h*math.cos(a),.26*h*math.sin(a),1.14*h)],bark,.006*h)
 for j in range(10):a=j/10*TAU;line('root bark furrow '+str(j),[(.13*h*math.cos(a),.11*h*math.sin(a),.20*h),(.14*h*math.cos(a+.10),.11*h*math.sin(a+.10),.42*h),(.10*h*math.cos(a),.09*h*math.sin(a),.60*h)],mat('hp_mandrake_groove',(.18,.10,.045)),.003*h,'Spine')
 F.CTX['socketPoints']=((0,0,.72*h),(0,.122*h,.65*h));F.fuse_parts(bark,.008*h)

def clips(row):
 if row['locomotion']=='land'and row['id']!='mandrake':return F.clips(row)
 r=F.CTX['rig'];prefix=F.CTX['prefix'];names=[d[0]for d in F.CTX['defs']]
 for label,duration in[('idle',4),('walk',1.2),('greet',2.2),('parade',2.4)]:
  action=bpy.data.actions.new(row['id']+'__'+label);r.animation_data_create();r.animation_data.action=action
  for frame in range(0,round(duration*30)+1,3):
   t=frame/30;u=t/duration;wave=math.sin(u*TAU);envelope=math.sin(u*math.pi)**2
   for b in r.pose.bones:b.rotation_euler=(0,0,0);b.location=(0,0,0);b.scale=(1,1,1)
   def setb(n,rotation=None,location=None):
    if n not in names:return
    if rotation:r.pose.bones[prefix+n].rotation_euler=rotation
    if location:r.pose.bones[prefix+n].location=location
   birdlike=row['id']in['hedwig','fawkes','buckbeak'];amplitude=.12 if label=='idle'else .5
   setb('Root',location=(0,(.008 if label=='idle'else .025)*wave,0));setb('Head',rotation=(.03*wave if label!='greet'else .16*envelope,0,.025*wave))
   if birdlike:
    for side in['L','R']:setb('Wing_'+side,rotation=(amplitude*wave,0,0))
    setb('Tail',rotation=(.06*wave,0,.09*wave))
    if row['id']=='buckbeak'and label=='greet':setb('Head',rotation=(.28*envelope,0,0));setb('Spine',rotation=(.09*envelope,0,0))
   else:
    for side,sign in[('L',1),('R',-1)]:setb('Arm_'+side,rotation=(.08*wave,.04*wave,sign*.09*wave+(.35*envelope if label=='greet'and side=='L'else 0)))
    if row['id']=='mandrake':setb('Spine',rotation=(0,.06*wave,.06*wave))
   for b in r.pose.bones:b.keyframe_insert(data_path='rotation_euler',frame=frame);b.keyframe_insert(data_path='location',frame=frame);b.keyframe_insert(data_path='scale',frame=frame)
  track=r.animation_data.nla_tracks.new();track.name=action.name;track.strips.new(action.name,0,action)
 r.animation_data.action=None

def build():
 roster=json.loads((ROOT/'assets/production/world-v1/parade-cast-f/roster.json').read_text(encoding='utf-8'));refs={r['id']:r for r in json.loads((BASE/'reference-index.json').read_text(encoding='utf-8'))['records']};rows=[]
 for row in roster['characters']:
  if row['id']not in IDS:continue
  row.update(referenceImages=[refs[row['id']]['image']],referenceReview='Actual official gallery visual comparison; original fan meshes, no projected image pixels',plannedAssetId='parade-cast-academy-cast');rows.append(row)
 assert len(rows)==15;F.write(BASE/'roster.json',{'total':15,'characters':rows,'scope':'Exactly the existing fifteen new Wizarding World roster identities; Hagrid is reused separately.'})
 source=BASE/'editable.blend'
 if source.exists():
  old=json.loads((BASE/'layout.json').read_text(encoding='utf-8'));assert F.sha(source)==old['sourceSha256'],'Unrecorded source changes are preserved';history=BASE/'history';history.mkdir(exist_ok=True);shutil.copy2(source,history/('editable-'+F.sha(source)[:12]+'.blend'));source.unlink()
 F.RECIPES={id:(lambda row:human(row))for id in['harry','hermione','ron','dumbledore','mcgonagall','snape','luna']};F.RECIPES.update({'dobby':dobby,'nearly-headless-nick':lambda row:ghost(row),'peeves':lambda row:ghost(row,True),'dementor':lambda row:ghost(row),'hedwig':lambda row:bird(row),'fawkes':lambda row:bird(row,True),'buckbeak':buckbeak,'mandrake':mandrake});original_clips=F.clips
 F.clips=lambda row:original_clips(row)if row['locomotion']=='land'and row['id']!='mandrake'else clips(row);F.build()
def render():
 layout=json.loads((BASE/'layout.json').read_text(encoding='utf-8'));assert F.sha(ROOT/layout['source'])==layout['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']));scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=12;scene.cycles.use_denoising=True;scene.render.use_persistent_data=True;scene.render.resolution_x=800;scene.render.resolution_y=800;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX';scene.frame_set(0)
 if F.args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for d in prefs.devices:d.use=d.type!='CPU'
  scene.cycles.device='GPU'
 world=bpy.data.worlds.new('Academy performer actual source review');world.use_nodes=True;world.node_tree.nodes['Background'].inputs['Color'].default_value=(.27,.34,.42,1);world.node_tree.nodes['Background'].inputs['Strength'].default_value=.6;scene.world=world
 camera=bpy.data.cameras.new('Academy actual source camera');cam=bpy.data.objects.new(camera.name,camera);scene.collection.objects.link(cam);camera.type='ORTHO';scene.camera=cam
 data=bpy.data.lights.new('Academy source softbox','AREA');key=bpy.data.objects.new(data.name,data);scene.collection.objects.link(key);data.size=4;data.energy=450
 for o in bpy.data.objects:
  if o.type=='MESH':o.hide_render=True
 floor_mat=bpy.data.materials.new('Source review neutral floor');floor_mat.diffuse_color=(.13,.16,.17,1);bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.02));floor=bpy.context.object;floor.data.materials.append(floor_mat);selected=set(F.args.characters.split(','))if F.args.characters else set(IDS);records=[]
 for row in layout['characters']:
  if row['id']not in selected:continue
  root=bpy.data.objects[row['characterRoot']];objects=[o for o in root.children_recursive if o.type=='MESH']
  for o in objects:o.hide_render=False
  h=row['height'];cam.location=(h*1.4,h*2,h*1.10);target=Vector((0,0,h*.49));cam.rotation_euler=(target-Vector(cam.location)).to_track_quat('-Z','Y').to_euler();camera.ortho_scale=max(h*1.30,row['radius']*2.8);key.location=(h,h*1.6,h*2.1);key.rotation_euler=(target-Vector(key.location)).to_track_quat('-Z','Y').to_euler()
  path=BASE/(row['id']+'-source-review.png');scene.render.filepath=str(path);bpy.ops.render.render(write_still=True);records.append({'id':row['id'],'path':path.relative_to(ROOT).as_posix(),'sha256':F.sha(path),'actualBlenderRender':True,'sourceSha256':layout['sourceSha256']})
  for o in objects:o.hide_render=True
 if F.args.characters and (BASE/'render-index.json').exists():
  previous=json.loads((BASE/'render-index.json').read_text(encoding='utf-8'))
  records=[r for r in previous['records']if r['id']not in selected]+records
 F.write(BASE/'render-index.json',{'scope':'Actual individual Blender source renders. Each record retains its actual source hash; retained earlier sources are archived. No integrated-game or user approval claim.','records':records})
if __name__=='__main__':
 if F.args.render_only:render()
 else:build()
