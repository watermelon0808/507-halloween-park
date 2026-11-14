"""Reference-specific G Kimetsu/JJK geometry revisions; F source stays frozen.

Reuse the original characteristic costume/prop artwork, replace shared flawed
head/arm/leg/hair-cross-section construction and author per-character gestures.
This is a source candidate, never a declaration of accepted original likeness.
"""
from pathlib import Path
import bpy,importlib.util,sys,math
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1]
def module(name,file):
 spec=importlib.util.spec_from_file_location(name,ROOT/'tools'/file);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
G=module('_g_anime_sculpt','world-v1-build-cast-detail-g-forest-human.py');A=G.A
D=module('_g_read_kimetsu_costumes','world-v1-build-parade-kimetsu-f.py');T=module('_g_read_kimetsu_extra','world-v1-build-parade-kimetsu-two-f.py');J=module('_g_read_jjk_costumes','world-v1-build-parade-jjk-f.py');D.A=T.A=J.A=A;T.D=J.D=D
ALL={**D.DESIGNS,**T.LOOKS,**J.LOOKS};TAU=math.tau
EYELIDS={'tanjiro':(.029,.012,.009),'nezuko':(.030,.015,.012),'zenitsu':(.028,.011,.009),'inosuke':(.032,.023,.018),'giyu':(.030,.008,.006),'rengoku':(.032,.013,.009),'shinobu':(.030,.012,.008),'muzan':(.030,.007,.006),'akaza':(.029,.012,.008),'douma':(.029,.012,.009),'kokushibo':(.028,.009,.007),'tamayo':(.028,.011,.009),'yushiro':(.028,.009,.007),'yuji':(.029,.011,.008),'megumi':(.030,.008,.006),'nobara':(.030,.011,.008),'gojo':(.031,.009,.007),'sukuna':(.031,.009,.006),'mahito':(.030,.010,.008),'yuta':(.029,.010,.007)}
for id,d in ALL.items():
 feminine=id in['nezuko','shinobu','tamayo','nobara'];angular=id in['muzan','giyu','kokushibo','megumi','gojo','sukuna'];long=id in['nezuko','rengoku','kokushibo','mahito']
 G.SPECS[id]={'rx':d['rx'],'rz':d['rz'],'ry':.086 if feminine else.091,'eye':EYELIDS[id],'iris':d['iris'],'hair':d['hair'],'cheek':.008 if feminine else.004,'nose':.022 if feminine else.032 if angular else.027,'mouth':.023 if feminine else.026,'chin':.023 if feminine else.020 if angular else.028,'jaw':d['rx']*(.66 if angular else.72),'skin':(.80,.63,.49)if id=='nezuko'else(.79,.66,.51)if id in['gojo','mahito']else(.74,.55,.40),'fringe':[(-.095,-.104,.035),(-.060,-.061,.074),(-.020,-.014,.092),(.025,.035,.076),(.072,.095,.040)],'detail':'G '+id+': individually proportioned continuous orbital/cheek/nose/jaw sculpture and almond eyelids; original identity costume, signature prop and non-gory markings retained; continuous elbow/knee/ankle cloth topology, articulated fingers, transported flattened tapered hair locks, actual garment thickness/folds/seams and identity-specific native greeting.'}
 # Long styles remain separate reference-specific flowing parts in F recipe.
 if long:G.SPECS[id]['fringe']=[(-.095,-.107,-.02),(-.065,-.070,.060),(-.020,-.025,.090),(.026,.040,.068),(.077,.103,-.005)]
G.SPECS['kokushibo'].update(eyebrows=False,fringe=[(-.105,-.110,.10),(-.065,-.071,.12),(-.020,-.018,.13),(.025,.038,.12),(.078,.104,.10)])

ORIGINAL_FACE=D.face;ORIGINAL_TUBE=A.tube;ORIGINAL_CLIPS=G.clips
def face(row,d,head,skin,ink,white,hairmat):
 G.build_face(row,head)
 return[(head-d['rz'],.04,.04,0),(head-d['rz']*.65,.075,.07,0),(head,d['rx'],.09,0),(head+d['rz']*.7,d['rx']*.8,.07,0),(head+d['rz'],.003,.003,0)]
D.face=face
def hair_cap(row,d,head,profiles,material):G.build_hair(row,head)
D.hair_cap=hair_cap

def jjk_hair(row,d,head,profiles,material):
 # Roots follow the actual skull; they do not form the rejected floating
 # horizontal wreath of oversized triangles around the forehead.
 id=row['id'];G.build_hair(row,head);rx=G.SPECS[id]['rx'];rz=G.SPECS[id]['rz'];ry=G.SPECS[id]['ry']
 if id in['yuji','sukuna','megumi','gojo']:
  for j in range(37 if id=='megumi'else 31):
   phi=.20+(j%7)/6*.97;a=j*2.39996323;x=rx*math.sin(phi)*math.sin(a);y=ry*math.sin(phi)*math.cos(a);z=head+rz*math.cos(phi)
   lift=.055 if id=='megumi'else .075 if id=='gojo'else .024;spread=1.42 if id=='megumi'else 1.20 if id=='gojo'else 1.16
   G.lock('G rooted individually swept '+id+' spike '+str(j),[(x*.94,y*.94,z-.007),(x*1.05,y*1.05,z+.008),(x*spread,y*spread,z+lift*(.7+.3*math.sin(j*1.7)**2))],[.007,.018 if id=='megumi'else.014,.0004],[.005,.0055,.0004],material,'Head',28)
 elif id=='nobara':
  for sign in[-1,1]:
   for j in range(6):
    a=sign*(.95+j*.16);x=rx*math.sin(a);y=ry*math.cos(a);G.lock('G Nobara real rounded chin bob edge '+str(sign)+str(j),[(x*.72,y*.76,head+.09),(x*1.03,y*.98,head-.025),(x*.98,y,head-.135)],[.012,.020,.004],[.006,.007,.002],material,'Head',28)
  for j in range(6):
   x=.055-j*.017;G.lock('G Nobara asymmetric side-part fringe '+str(j),[(.052,.026,head+.128),(x+.006,.083,head+.086),(x-.025,.095,head+.040+j*.004)],[.004,.014,.0005],[.003,.004,.0005],material,'Head',28)
 elif id=='mahito':
  for sign in[-1,1]:
   for j in range(6):
    x=sign*(.073+j*.006);G.lock('G Mahito layered fine side fringe '+str(sign)+str(j),[(x*.85,-.01,head+.105),(x*1.03,.006,head-.07),(x*1.05,.015,head-.22)],[.007,.014,.002],[.005,.006,.001],material,'Head',30)
   G.lock('G Mahito bound long side tail '+str(sign),[(sign*.10,-.065,head-.01),(sign*.15,-.045,head-.18),(sign*.115,.055,head-.36),(sign*.11,.08,head-.46)],[.018,.038,.028,.001],[.014,.022,.018,.001],material,'Head',44)
   A.tube('G Mahito dark tied cloth hair band '+str(sign),[(sign*.083,.057,head-.34),(sign*.139,.057,head-.34)],.009,A.material('mahito_dark_hair_tie',(.025,.035,.045)),'Head',14,5)
 elif id=='yuta':
  for j in range(8):
   x=(j/7-.5)*.16;G.lock('G Yuta irregular thin forward fringe '+str(j),[(x*.72,.024,head+.12),(x,.086,head+.064),(x+.012,.094,head+.017+(j%3)*.015)],[.005,.013,.0004],[.004,.004,.0004],material,'Head',28)
J.hair=jjk_hair

G.SPECS['tanjiro']['fringe']=[(-.10,-.108,.08),(-.065,-.072,.128),(-.02,-.018,.136),(.025,.035,.132),(.078,.103,.09)]
G.SPECS['nezuko']['fringe']=[(-.10,-.112,.018),(-.07,-.078,.095),(-.025,-.018,.144),(.025,.030,.138),(.078,.108,.045)]

def kimetsu_hair(row,d,head,profiles,material):
 id=row['id'];G.build_hair(row,head);rx=G.SPECS[id]['rx'];rz=G.SPECS[id]['rz'];ry=G.SPECS[id]['ry']
 if id in['tanjiro','rengoku']:
  red=A.material('rengoku_red_hair_tips',(.66,.07,.025))if id=='rengoku'else material
  for j in range(44 if id=='rengoku'else 36):
   phi=.18+(j%8)/7*1.20;a=j*2.39996323;x=rx*math.sin(phi)*math.sin(a);y=ry*math.sin(phi)*math.cos(a);z=head+rz*math.cos(phi)
   spread=1.46 if id=='rengoku'else 1.25;lift=(.032+.020*math.sin(j)**2)if id=='rengoku'else .020
   points=[(x*.92,y*.92,z-.005),(x*1.08,y*1.05,z+.012),(x*spread,y*1.32,z+lift)];G.lock('G actual rooted flame sweep '+str(j),points,[.008,.017,.0005],[.005,.006,.0005],material,'Head',28)
   if id=='rengoku':G.lock('G red flame edge grows from same lock '+str(j),[points[1],tuple(Vector(points[1]).lerp(Vector(points[2]),.55)),points[2]],[.011,.008,.0004],[.004,.003,.0004],red,'Head',20)
  if id=='rengoku':
   for sign in[-1,1]:
    for j in range(9):
     x=sign*(.078+j*.006);pts=[(x*.77,-.016,head+.09),(x*1.15,-.007,head-.02),(x*1.18,.009,head-.12-j*.011),(x*.96,.022,head-.18-j*.010)];G.lock('G tapered lower flame side mane '+str(sign)+str(j),pts,[.007,.018,.014,.0005],[.004,.008,.006,.0005],material,'Head',36);G.lock('G lower mane same flowing red end '+str(sign)+str(j),pts[1:],[.004,.011,.0004],[.003,.005,.0004],red,'Head',26)
 elif id=='nezuko':
  orange=A.material('nezuko_orange_hair_ends',(.57,.20,.07));pink=A.material('nezuko_pink_hair_ribbon',(.65,.29,.37))
  for j in range(22):
   a=1.0+j/21*(TAU-2.0);x=rx*math.sin(a);y=ry*math.cos(a);points=[(x*.8,y*.8,head+.10),(x*1.18,y*1.12,head-.07),(x*1.52+.014*math.sin(j),min(.02,y-.014),head-.28),(x*1.40-.012*math.sin(j),min(.01,y-.04),head-.48),(x*1.45,y-.05,head-.65-(j%3)*.015)];G.lock('G Nezuko continuous scalp-rooted wave '+str(j),points,[.004,.022,.025,.019,.001],[.003,.009,.009,.007,.001],material,'Head',56);G.lock('G Nezuko copper lower flowing gradient '+str(j),points[-3:],[.003,.014,.0007],[.002,.005,.0007],orange,'Head',28)
  for sign in[-1,1]:A.orb('G Nezuko folded pink temple ribbon '+str(sign),(.105+sign*.017,.047,head+.060),(.022,.004,.013),pink,'Head',28,16)
 elif id=='zenitsu':
  orange=A.material('zenitsu_orange_hair_tips',(.65,.20,.035))
  for j in range(22):
   a=j/22*TAU;x=rx*math.sin(a);y=ry*math.cos(a);front=y>.025;endz=head+(.047 if front else-.075);pts=[(x*.62,y*.62,head+.12),(x*.96,y*.98,head+.059),(x*1.05,y*1.09,endz)];G.lock('G Zenitsu rooted blunt bowl segment '+str(j),pts,[.006,.016,.014],[.004,.006,.004],material,'Head',30);G.lock('G Zenitsu same bowl copper hem '+str(j),[tuple(Vector(pts[1]).lerp(Vector(pts[2]),.70)),pts[2]],[.014,.012],[.004,.003],orange,'Head',12)
 elif id in['giyu','shinobu']:
  tip=A.material('shinobu_violet_hair_tips',(.22,.10,.33))if id=='shinobu'else material
  for sign in[-1,1]:
   for j in range(5):
    x=sign*(.075+j*.007);pts=[(x*.85,.013,head+.11),(x*1.03,.065,head+.035),(x*.94,.082,head-.063-(j%3)*.018)];G.lock('G actual long temple fringe '+str(sign)+str(j),pts,[.005,.016,.0005],[.003,.005,.0005],material,'Head',28)
    if id=='shinobu':G.lock('G violet same-lock tip '+str(sign)+str(j),pts[-2:],[.007,.0004],[.003,.0004],tip,'Head',18)
  for j in range(7):G.lock('G actual weighted tied back hair '+str(j),[((j-3)*.009,-.08,head+.04),((j-3)*.012,-.145,head+.01),((j-3)*.014,-.15,head-.18)],[.006,.016,.0005],[.005,.010,.0005],material,'Head',34)
  if id=='shinobu':
   violet=A.material('shinobu_butterfly_purple',(.35,.24,.47));mint=A.material('shinobu_butterfly_mint',(.39,.58,.45))
   for sign in[-1,1]:
    pts=[(0,-.115,head+.10),(sign*.115,-.115,head+.20),(sign*.12,-.115,head+.13),(sign*.06,-.115,head+.055)];A.panel('G actual butterfly hair ornament '+str(sign),pts,mint,'Head',.004);A.tube('G violet butterfly edge '+str(sign),pts,.003,violet,'Head',12,6)
D.hair=kimetsu_hair
def tube(name,points,radii,material,bone='Spine',sides=16,steps=3):
 if any(k in name.lower()for k in['hair lock','hair strand','hair edge','specific tapered hair','golden straight hair','long independently flowing black hair','golden flame crown','flame crown tip','specific wavy black temple','actual short rose spiked','side swept elegant dark hair','neat temple strand','pale green tapered','spiky front locks','individual tapered spike','swept auburn fringe','chin length bob strand','uneven short dark lock']):
  if isinstance(radii,(int,float)):radii=[radii]*len(points)
  return G.lock('G flattened reference hair volume '+name,points,[r*.90 for r in radii],[r*.30 for r in radii],material,bone,max(24,steps*(len(points)-1)))
 return ORIGINAL_TUBE(name,points,radii,material,bone,sides,steps)
A.tube=tube
def coat(row,kind,shoulder,hips,breadth,material):
 low=hips-.17 if kind not in['flames','black']else hips-.34;v=[];f=[];uv=[];rows=64;sides=96
 for i in range(rows+1):
  t=i/rows;z=low+(shoulder+.005-low)*t;rx=breadth*(1.48-.20*t-.46*t**6);ry=.19-.09*t+.015*math.sin(t*math.pi)
  for j in range(sides+1):
   a=math.pi/2+.34+j/sides*(TAU-.68);fold=(.006*math.sin(a*9+z*2)+.003*math.cos(a*15-z*5))*math.sin(t*math.pi)**.5;x=(rx+fold)*math.cos(a);y=(ry+fold)*math.sin(a)-.005;v.append((x,y,z+.003*math.sin(a*7)*(1-t)));uv.append((j/sides,(z-low)/.84))
 for i in range(rows):
  for j in range(sides):a=i*(sides+1)+j;f.append((a,a+1,a+sides+2,a+sides+1))
 def weights(p):
  t=max(0,min(1,(shoulder-.16-p[2])/max(.1,shoulder-.16-low)));return{'Chest':1-t,'Coat_L'if p[0]>=0 else'Coat_R':t}
 obj=A.mesh('G newly draped open '+kind+' haori',v,f,material,'Chest',uv,weights);s=obj.modifiers.new('G authored textile thickness','SOLIDIFY');s.thickness=.005;s.offset=0;bpy.context.view_layer.objects.active=obj;bpy.ops.object.modifier_move_up(modifier=s.name);bpy.ops.object.modifier_apply(modifier=s.name)
 for sign,side in[(1,'L'),(-1,'R')]:
  # Physical front binding follows the same draped edge, with no floating card.
  j=0 if sign<0 else sides;ps=[v[i*(sides+1)+j]for i in range(rows+1)];A.tube('G folded haori front edge '+side,ps,.0018,material,'Chest',8,1)
  if kind!='flames':
   # A haori has its own patterned wide sleeves over the corps uniform. They
   # cannot disappear when the generic inner arm topology is reconstructed.
   sm=A.material('giyu_solid_burgundy_half',(.27,.05,.10))if kind=='split'and sign<0 else material;elbow=(sign*breadth*1.38,.01,shoulder-row['height']*.15)
   sleeve=A.tube('G actual wide outer '+kind+' haori sleeve '+side,[(sign*breadth*.65,0,shoulder-.075),(sign*breadth*1.02,0,shoulder-.087),elbow],[.055,.086,.082],sm,'Arm_'+side,48,18)
   for loop in sleeve.data.loops:
    p=sleeve.data.vertices[loop.vertex_index].co;coord=sleeve.data.uv_layers.active.data[loop.index].uv;coord.x=(.52+coord.x*.45)if kind=='split'and sign>0 else coord.x*.40;coord.y=(p.z-low)/.84
 return low
D.coat=coat
D.hand=lambda *args:None

def signature_faces(row,head,shoulder,breadth):
 id=row['id'];spec=G.SPECS[id]
 if id=='akaza':
  G.remove_matching(['actual curved blue facial band','arm geometric band']);blue=A.M['akaza_cobalt_geometric_markings']
  for sign in[-1,1]:
   for j in range(3):
    x=sign*(.033+j*.023);path=[Vector((x,head+.12)),Vector((x*.91,head+.055)),Vector((x*1.12,head-.015)),Vector((x*.70,head-.080))];v=[];f=[]
    def evaluate(q):
     at=min(2,int(q*3));u=q*3-at;a,b,c,d=[path[k]for k in[max(0,at-1),at,at+1,min(3,at+2)]];return .5*(2*b+(-a+c)*u+(2*a-5*b+4*c-d)*u*u+(-a+3*b-3*c+d)*u*u*u)
    for k in range(65):
     q=k/64;p=evaluate(q);tangent=(evaluate(min(1,q+.001))-evaluate(max(0,q-.001))).normalized();normal=Vector((-tangent.y,tangent.x))
     for direction in[-1,1]:point=p+normal*(direction*.0045);v.append((point.x,G.facial_surface(spec,head,point.x,point.y)+.0018,point.y))
    for k in range(64):a=k*2;f.append((a,a+1,a+3,a+2))
    A.mesh('G conformal painted facial blue band '+str(sign)+str(j),v,f,blue,'Head')
  for arm in list(A.PARTS):
   if arm.parent!=A.CTX['root']or'G connected shoulder elbow wrist sleeve'not in arm.name:continue
   selected=[]
   for poly in arm.data.polygons:
    z=sum(arm.data.vertices[k].co.z for k in poly.vertices)/len(poly.vertices)
    if any(abs(z-(shoulder-.035-row['height']*.15*t))<.008 for t in[.25,.47,.69]):selected.append(tuple(poly.vertices))
   coords=[tuple(v.co+v.normal*.0013)for v in arm.data.vertices];paint=A.mesh('G actual arm-following blue pigment '+arm.name,coords,selected,blue,'Arm_L');paint.vertex_groups.clear()
   groups={group.name:paint.vertex_groups.new(name=group.name)for group in arm.vertex_groups}
   for vertex in arm.data.vertices:
    for weight in vertex.groups:groups[arm.vertex_groups[weight.group].name].add([vertex.index],weight.weight,'REPLACE')
 if id=='kokushibo':
  # Three real eye rows stay exposed above the revised face surface and below
  # the deliberately high hairline. The ordinary two-eye brows are disabled.
  G.remove_matching(['one of six actual','six eye narrow pupil']);white=A.M['kimetsu_two_ivory'];gold=A.M['kimetsu_two_gold'];ink=A.M['kimetsu_two_ink']
  for sign in[-1,1]:
   for level in[-1,1]:
    cx=sign*.060;cz=head+level*.060;v=[];f=[];steps=48;rings=8
    for i in range(rings+1):
     radius=i/rings
     for j in range(steps):a=j/steps*TAU;x=cx+.030*math.cos(a)*radius;z=cz+(.013 if math.sin(a)>0 else .010)*math.sin(a)*radius;v.append((x,G.facial_surface(spec,head,x,z)+.0025+.003*(1-radius*radius),z))
    for i in range(rings):
     for j in range(steps):a=i*steps+j;b=i*steps+(j+1)%steps;f.append((a,b,b+steps,a+steps))
    A.mesh('G true extra almond eye '+str(sign)+str(level),v,f,white,'Head');y=G.facial_surface(spec,head,cx,cz)+.0075;A.orb('G visible extra gold iris '+str(sign)+str(level),(cx,y,cz),(.010,.0015,.011),gold,'Head',40,24);A.orb('G visible extra narrow pupil '+str(sign)+str(level),(cx,y+.0018,cz),(.0035,.0008,.008),ink,'Head',32,20)

def bare_torso(row,shoulder,hips,breadth,skin):
 # Muscles are changes in one skin surface, not six detached abdomen beads.
 G.remove_matching(['sculpted muscular bare torso','defined pectoral muscle','defined abdominal muscle'])
 h=row['height'];v=[];f=[];uv=[];rows=112;sides=112
 for i in range(rows+1):
  u=i/rows;z=hips-.025+u*(shoulder+.023-hips+.025);rx=float(G.np.interp(u,[0,.22,.56,.78,.91,1],[.115,.119,breadth*.88,breadth*.94,breadth*.80,.053]));ry=float(G.np.interp(u,[0,.25,.60,.83,1],[.076,.080,.098,.087,.047]))
  for j in range(sides):
   a=j/sides*TAU;x=rx*math.sin(a);y=ry*math.cos(a);front=max(0,math.cos(a));pec=.011*math.exp(-((abs(x)-.075)/.055)**2-((z-(shoulder-.13))/.065)**2);absfield=0
   for k in range(3):absfield+=.0036*math.exp(-((abs(x)-.040)/.035)**2-((z-(hips+.105+k*.066))/.026)**2)
   sternum=-.0028*math.exp(-(x/.009)**2)*math.exp(-((z-(shoulder-.17))/.13)**2);y+=(pec+absfield+sternum)*front**3;v.append((x,y,z));uv.append((j/sides,u))
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
 f.extend([tuple(range(sides-1,-1,-1)),tuple(rows*sides+j for j in range(sides))])
 A.mesh('G continuous anatomically sculpted pectoral sternum abdomen and obliques',v,f,skin,'Spine',uv,lambda p:{'Chest':max(0,min(1,(p[2]-hips-.10)/max(.1,shoulder-hips-.20))),'Spine':1-max(0,min(1,(p[2]-hips-.10)/max(.1,shoulder-hips-.20)))})

def model(row):
 id=row['id'];d=ALL[id];h=row['height'];head=h-d['rz']*(.96 if id in J.LOOKS else .95 if id in T.LOOKS else.94);shoulder=h-.30;hips=h*.51;knee=h*.265;breadth=h*(.115 if id=='inosuke'else .112 if id=='akaza'else .101 if id in T.LOOKS else .097 if id in['nobara','yuta']else.102 if id in J.LOOKS else.10);wf=1.45 if id in J.LOOKS else 1.48
 old=A.fuse_parts;A.fuse_parts=lambda material,*args:next((o for o in A.PARTS if o.parent==A.CTX['root']and o.data.materials[0]==material),None)
 try:(J.model if id in J.LOOKS else T.model if id in T.LOOKS else D.model)(row)
 finally:A.fuse_parts=old
 A.M[id+'_skin']['G_materialClass']='skin'
 G.remove_matching(['real relaxed palm','separate fingertip','separate opposable thumb','anatomical closed shoulder','tapered upper arm sleeve','weighted forearm or cuff','closed tailored shoulder','real upper sleeve or bare arm','real weighted forearm','loose upper trouser with knee','lower trouser tucked into wraps','actual upper legs or trouser','overlapped articulated lower leg','continuous actual shoulder','upper arm actual tailored sleeve','weighted wrist sleeve','actual upper trouser profile','actual lower trouser profile'])
 if id=='gojo':G.remove_matching(['real side brass uniform button'])
 G.hands({**row,'_wristFactor':wf},shoulder,breadth)
 skin=A.M['G_'+id+'_anatomy'];uniform=A.M['jjk_charcoal']if id in J.LOOKS and id in['gojo','mahito']else A.M['jjk_warm_white']if id in['yuta','sukuna']else A.M['jjk_dark_indigo_uniform']if id in J.LOOKS else A.M['tamayo_actual_flower_kimono']if id=='tamayo'else A.M['kokushibo_actual_hex_kimono']if id=='kokushibo'else A.M['kimetsu_two_navy']if id=='yushiro'else A.M['kimetsu_two_rich_red']if id=='douma'else A.M['kimetsu_two_ink']if id in T.LOOKS else A.M['kimetsu_corps_near_black'];uniform=A.M.get('nezuko_hemp_pattern',uniform)if id=='nezuko'else uniform
 if id=='inosuke':bare_torso(row,shoulder,hips,breadth,skin)
 for sign,side in[(1,'L'),(-1,'R')]:
  elbow=Vector((sign*breadth*(1.35 if id in J.LOOKS else 1.38),.01,shoulder-h*.15));wrist=Vector((sign*breadth*wf,.03,shoulder-h*.28));bare=id in['inosuke','akaza']or id=='mahito'and sign>0;material=skin if bare else uniform
  kimono=id in['tamayo','kokushibo','yushiro'];obj=A.tube('G connected shoulder elbow wrist sleeve '+side,[(sign*breadth*.55,0,shoulder-.07),(sign*breadth*.95,0,shoulder-.08),tuple(elbow),(wrist.x,.022,wrist.z+.05),tuple(wrist)],[.035,.081 if kimono else .061 if not bare else.047,.065 if kimono else .042,.043 if kimono else .031,.029 if kimono else .026],material,'Arm_'+side,40,12);G.blend_joint(obj,'Arm_'+side,'Fore_'+side,elbow.z,.055)
  if id not in['nezuko','sukuna']:
   x=sign*h*.052;mat=A.M['jjk_warm_brown_leather']if id=='nobara'else A.M['jjk_charcoal']if id in J.LOOKS else A.M['douma_white_pleated_hakama']if id=='douma'else A.M['kimetsu_two_ivory']if id in['muzan','akaza']else A.M['kimetsu_two_ink']if id in T.LOOKS else A.M['kimetsu_corps_near_black'];width=.033 if id=='nobara'else .079 if id=='douma'else.059
   profiles=[(.105,.028,.031,0),(.18,.032,.034,-.002),(.29,.037,.039,-.004),(knee-.055,.039,.042,.002),(knee,.037,.041,.010),(knee+.055,.041,.047,.005),((knee+hips)/2,width,width*1.09,0),(hips-.035,width*.92,width*1.08,0),(hips+.015,width*.88,width*1.02,0)]
   if id in D.DESIGNS and id!='nezuko':profiles=[(.105,.030,.033,0),(.29,.043,.047,0),(.34,.049,.052,.002),(knee-.028,.071,.077,.010),(knee+.045,.085,.091,.006),((knee+hips)/2,.094,.099,0),(hips-.025,.083,.094,0),(hips+.015,.076,.090,0)]
   leg=A.loft('G continuous articulated trouser patella calf '+side,profiles,mat,'Leg_'+side,sides=64,folds=.025 if id in D.DESIGNS and id!='nezuko'else .008 if id!='nobara'else 0)
   for p in leg.data.vertices:p.co.x+=x
   G.blend_joint(leg,'Leg_'+side,'Shin_'+side,knee,.055)
 # Facial marks need the actual new curved surface; keep their own original
 # outline/color while projecting vertices, never substitute a new label.
 if id!='inosuke':
  for obj in A.PARTS:
   if obj.parent!=A.CTX['root']:continue
   if any(k in obj.name.lower()for k in['birthmark','face seam','face thread','cheek markings','under eye black marking','chin black','forehead','face stripe','blue line','six real','additional eye']):
    for p in obj.data.vertices:
     if abs(p.co.x)<d['rx']*1.02 and abs(p.co.z-head)<d['rz']and p.co.y>0:p.co.y=G.facial_surface(G.SPECS[id],head,p.co.x,p.co.z)+.0025
 signature_faces(row,head,shoulder,breadth)
 # Actual plain uniform surfaces can be welded without destroying identity
 # pattern UVs. All remeshed vertices keep nearest original bone influences.
 A.fuse_parts(skin,.0035)
 if id in['akaza','inosuke']:A.fuse_parts(A.M[id+'_skin'],.0035)
 if id not in['nezuko','sukuna','nobara']:
  # Voxel-welding a cloth blindfold/face stitches into the coat erased those
  # defining thin objects entirely. Keep head-attached and seam meshes out
  # of the garment volume operation while retaining their actual skinning.
  keep=[o for o in A.PARTS if o.parent==A.CTX['root']and(o.vertex_groups.get(A.CTX['prefix']+'Head')or any(w in o.name.lower()for w in['thread','seam','lace','marking']))]
  A.PARTS[:]=[o for o in A.PARTS if o not in keep]
  A.fuse_parts(uniform,.004);A.PARTS.extend(keep)
 if id in J.LOOKS:
  G.remove_matching(['real shaped shoe sole','specific character shoe upper','real ankle boot collar'])
  ink=A.M['jjk_charcoal'];upper=A.M['jjk_yuji_red']if id=='yuji'else A.M['jjk_warm_brown_leather']if id in['megumi','nobara']else A.M['jjk_warm_white']if id in['yuta','mahito']else ink
  for sign,side in[(1,'L'),(-1,'R')]:
   xx=sign*h*.052;ankle=.115 if id in['nobara','sukuna','mahito']else .22 if id=='yuji'else .18
   for name,prof,mat in [('G JJK anatomical welted sole',[(.014,.037,.089,.028),(.031,.043,.101,.032)],ink),('G JJK continuous toe instep and boot ankle',[(.029,.042,.100,.032),(.057,.043,.099,.031),(.083,.038,.083,.025),(.11,.031,.041,.004),(ankle,.032,.030,0)],upper)]:
    boot=A.loft(name+' '+side,prof,mat,'Shin_'+side,sides=56)
    for p in boot.data.vertices:p.co.x+=xx
 if id=='inosuke':
  fur=A.M['inosuke_grey_brown_boar_fur']
  for j in range(70):
   a=j/70*TAU;x=.187*math.cos(a);z=head+.185*math.sin(a);A.tube('G natural pointed boar cheek bristle '+str(j),[(x,.047,z),(x*1.10,.054,z+.006),(x*1.19,.055,z+.017)],[.009,.006,.0004],fur,'Head',8,4)
 A.CTX['socketPoints']=((0,.005,head),(0,.27 if id=='inosuke'else G.facial_surface(G.SPECS[id],head,0,head-d['rz']*.59)+.003,head-d['rz']*.59))
G.human=model

def clips(row):
 ORIGINAL_CLIPS(row);rig=A.CTX['rig'];prefix=A.CTX['prefix'];action=bpy.data.actions[row['id']+'__greet'];rig.animation_data.action=action;id=row['id']
 for frame in range(0,97,2):
  u=frame/96;e=math.sin(math.pi*u)**2;phase=u*TAU
  pose={'tanjiro':('Head',(.18,0,0)),'nezuko':('Fore_L',(-1.0,0,0)),'zenitsu':('Head',(.08,.13,0)),'inosuke':('Chest',(-.08,0,0)),'giyu':('Head',(.085,0,0)),'rengoku':('Arm_L',(.07,0,.70)),'shinobu':('Head',(.07,0,.13)),'muzan':('Fore_R',(-1.3,0,0)),'akaza':('Arm_R',(-.10,0,-.4)),'douma':('Fore_L',(-.75,0,.30)),'kokushibo':('Head',(.12,0,0)),'tamayo':('Fore_L',(-.6,0,0)),'yushiro':('Head',(.03,.14,0)),'yuji':('Arm_L',(.05,0,.80)),'megumi':('Fore_R',(-.5,0,0)),'nobara':('Fore_L',(-.3,0,0)),'gojo':('Fore_L',(-1.0,0,0)),'sukuna':('Head',(-.025,0,.07)),'mahito':('Head',(.025,.03,.20)),'yuta':('Fore_L',(-.65,0,0))}[id]
  bone=rig.pose.bones.get(prefix+pose[0])
  if bone:bone.rotation_euler=tuple(v*e for v in pose[1]);bone.keyframe_insert('rotation_euler',frame=frame,group=bone.name)
  if id=='gojo':
   for j in range(4):
    for tip in[False,True]:
     bone=rig.pose.bones.get(prefix+'Finger_L_'+str(j)+('_tip'if tip else''))
     if bone:bone.rotation_euler.x=(.04 if j<2 else 1.05)*e;bone.keyframe_insert('rotation_euler',frame=frame,group=bone.name)
 rig.animation_data.action=None
G.clips=clips
if __name__=='__main__':
 if A.args.render_only:G.render()
 else:G.build()
