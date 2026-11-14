"""G selective character reconstruction; the frozen F sources are read-only.

Keep the reference-specific F costume/prop recipes where sound, replace the
defective shared face/fringe/shoulder/hand constructions with new topology.
This is a source modelling iteration, never a statement of final likeness.
"""
from pathlib import Path
import bpy,importlib.util,json,math,sys,hashlib
import numpy as np
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('_g_mesh_util',ROOT/'tools/world-v1-build-parade-cast-f.py');A=importlib.util.module_from_spec(spec);spec.loader.exec_module(A)
BASE=ROOT/'assets/production/world-v1/parade-cast-f';OUT=ROOT/'assets/production/world-v1/cast-detail-g';TARGET=OUT/A.args.batch
A.TARGET=TARGET
NAMESPACE={'__file__':str(ROOT/'tools/world-v1-build-parade-ghibli-three-f.py'),'__name__':'_read_only_f_costume_recipes'}
exec((ROOT/'tools/world-v1-build-parade-ghibli-three-f.py').read_text(encoding='utf-8').split('A.RECIPES.update')[0],NAMESPACE)
NAMESPACE['A']=A;NAMESPACE['hair']=lambda *args:None
TAU=math.tau;FPS=30
SPECS={
 'chihiro':{'rx':.116,'rz':.147,'ry':.090,'eye':(.029,.020,.017),'iris':(.14,.095,.050),'hair':(.115,.068,.040),'cheek':.014,'nose':.018,'mouth':.022,'fringe':[(-.094,-.085,.071),(-.058,-.047,.065),(-.018,-.008,.078),(.020,.032,.070),(.060,.068,.080),(.092,.103,.091)],'detail':'Round child cheeks and small nose, tucked jagged fringe and short tied ponytail; correctly loose striped shirt, short seams and lace-up sneakers.'},
 'san':{'rx':.108,'rz':.150,'ry':.089,'eye':(.030,.015,.012),'iris':(.105,.075,.048),'hair':(.072,.065,.046),'cheek':.009,'nose':.025,'mouth':.024,'fringe':[(-.098,-.112,.052),(-.066,-.067,.083),(-.022,-.014,.104),(.027,.046,.083),(.075,.088,.070)],'detail':'Angular adolescent jaw and focused eyelids, short irregular forest hair, red cheek/forehead marks; real pelt fringe and ankle wraps replace plain shoes.'},
 'kiki':{'rx':.115,'rz':.149,'ry':.091,'eye':(.027,.020,.017),'iris':(.075,.058,.040),'hair':(.045,.029,.022),'cheek':.012,'nose':.018,'mouth':.025,'fringe':[(-.098,-.116,.054),(-.071,-.067,.089),(-.029,-.011,.107),(.018,.046,.086),(.067,.087,.067),(.100,.110,.078)],'detail':'Broad inquisitive child face, side-swept short hair and cloth bow rather than inflated balloons; loose witch dress, rolled short cuffs and stitched bag.'},
 'sophie':{'rx':.113,'rz':.164,'ry':.094,'eye':(.027,.015,.012),'iris':(.14,.11,.072),'hair':(.57,.60,.56),'cheek':.007,'nose':.035,'mouth':.025,'fringe':[(-.090,-.083,.086),(-.057,-.045,.106),(-.022,-.010,.120),(.025,.032,.114),(.068,.078,.096)],'detail':'Observed elderly silver-haired Sophie: longer nose, lower lids and age folds, swept short fringe/two braids, full gathered long sleeves and fitted yoke/collar.'},
}
SPECS['chihiro'].update(chin=.034,jaw=.083,eye=(.026,.017,.016))
SPECS['kiki'].update(chin=.035,jaw=.081,eye=(.026,.018,.016))
SPECS['san'].update(eye=(.030,.010,.008))
SPECS['sophie'].update(chin=.039,jaw=.084,eye=(.027,.012,.010))
SPECS['chihiro']['eye']=(.028,.013,.011)
SPECS.update({
 'lin':{'rx':.105,'rz':.157,'ry':.087,'eye':(.028,.012,.010),'iris':(.16,.095,.047),'hair':(.095,.045,.024),'cheek':.005,'nose':.027,'mouth':.025,'chin':.025,'jaw':.074,'fringe':[(-.10,-.106,-.08),(-.07,-.065,.075),(-.026,-.025,.12),(.032,.040,.105),(.080,.102,-.06)],'detail':'Narrow adult face and half-lidded eyes, genuinely swept long ponytail/side locks; coral working tunic, physical apron hems and barefoot toes retained.'},
 'ashitaka':{'rx':.105,'rz':.156,'ry':.092,'eye':(.028,.012,.010),'iris':(.14,.10,.068),'hair':(.045,.029,.022),'cheek':.006,'nose':.029,'mouth':.025,'chin':.024,'jaw':.072,'fringe':[(-.099,-.103,.045),(-.063,-.070,.080),(-.020,-.012,.092),(.026,.036,.068),(.075,.096,.051)],'detail':'Lean adolescent male jaw, focused eyelids and sculpted nose; sculpted swept hair/top knot, thick cobalt wrap seams, real boot shafts and bow/quiver details preserved.'},
 'howl':{'rx':.098,'rz':.163,'ry':.088,'eye':(.029,.012,.010),'iris':(.16,.39,.53),'hair':(.66,.53,.25),'cheek':.003,'nose':.030,'mouth':.026,'chin':.018,'jaw':.065,'fringe':[(-.090,-.104,-.035),(-.055,-.068,.045),(-.014,-.021,.102),(.026,.045,.060),(.067,.095,-.020)],'detail':'Long narrow youthful face/blue eyes and cheek planes, blonde layered chin-length hair; actual draped diamond cape, open collar and full gathered sleeves instead of toy short sleeves.'},
})

def remove(obj):
 if obj in A.PARTS:A.PARTS.remove(obj)
 bpy.data.objects.remove(obj,do_unlink=True)
def remove_matching(words):
 for obj in list(A.PARTS):
  if obj.parent==A.CTX['root']and any(w in obj.name for w in words):remove(obj)
def mat(name,color,rough=.7,kind='cloth'):
 material=A.material('G_'+name,color,rough);material['G_materialClass']=kind
 bs=material.node_tree.nodes.get('Principled BSDF');bs.inputs['Specular IOR Level'].default_value=.32 if kind in['skin','leather']else .18
 if kind=='skin':bs.inputs['Subsurface Weight'].default_value=.055;bs.inputs['Subsurface Radius'].default_value=(.8,.34,.18)
 if kind=='hair'and bs.inputs.get('Anisotropic'):bs.inputs['Anisotropic'].default_value=.3
 return material
def reset_image(image,size,rgba):
 if image.packed_file:image.unpack(method='REMOVE')
 image.scale(size,size);image.pixels.foreach_set(np.asarray(rgba,dtype=np.float32).ravel());image.save();image.pack()
def share_identical_images():
 cache={};shared=0
 for material in A.M.values():
  for node in material.node_tree.nodes:
   if node.type!='TEX_IMAGE':continue
   image=node.image;values=np.empty(len(image.pixels),dtype=np.float32);image.pixels.foreach_get(values);key=(tuple(image.size),image.colorspace_settings.name,hashlib.sha256(values.tobytes()).digest())
   if key in cache:node.image=cache[key];shared+=1
   else:cache[key]=image
 print('G_SHARED_IDENTICAL_PBR',shared,'unique',len(cache),flush=True)
def upgrade_materials():
 for material in list(A.M.values()):
  bs=material.node_tree.nodes.get('Principled BSDF');kind=material.get('G_materialClass')or('hair'if'hair'in material.name else'cloth'if any(w in material.name for w in['cloth','shirt','linen','dress','tunic','short'])else'leather'if any(w in material.name for w in['leather','bag','shoe'])else'solid')
  rough={'hair':.74,'skin':.63,'cloth':.85,'leather':.49,'solid':.68}[kind];bs.inputs['Roughness'].default_value=rough
  size=1024 if kind in['hair','cloth','skin']else 512;u,v=np.meshgrid((np.arange(size)+.5)/size,(np.arange(size)+.5)/size)
  weave=np.sin(u*TAU*191)*np.sin(v*TAU*173);grain=.985+.009*weave+.005*np.cos(v*TAU*61)
  for node in material.node_tree.nodes:
   if node.type!='TEX_IMAGE':continue
   image=node.image
   if image.name.endswith('_roughness'):
    pixels=np.ones((size,size,4),np.float32);pixels[:,:,:3]=np.clip(rough+.026*weave,0,1)[:,:,None];reset_image(image,size,pixels)
   elif image.name.endswith('_normal'):
    depth=.035 if kind=='cloth'else .012;pixels=np.ones((size,size,4),np.float32);pixels[:,:,0]=.5+depth*np.cos(u*TAU*191);pixels[:,:,1]=.5+depth*np.sin(v*TAU*173);pixels[:,:,2]=1;reset_image(image,size,pixels)
  material['G_materialAudit']='Distinct roughness and original UV microstructure, not one universal glossy finish.'

def add_bones(defs):
 rig=A.CTX['rig'];bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for name,head,tail,parent in defs:
  b=rig.data.edit_bones.new(A.CTX['prefix']+name);b.head=head;b.tail=tail;b.parent=rig.data.edit_bones[A.CTX['prefix']+parent]
 bpy.ops.object.mode_set(mode='OBJECT');rig.select_set(False)
 for b in rig.pose.bones:b.rotation_mode='XYZ'
 A.CTX['defs'].extend(defs)
def blend_joint(obj,a,b,center,width=.035):
 obj.vertex_groups.clear();ga=obj.vertex_groups.new(name=A.CTX['prefix']+a);gb=obj.vertex_groups.new(name=A.CTX['prefix']+b)
 for v in obj.data.vertices:
  t=max(0,min(1,(center+width-v.co.z)/(width*2)));ga.add([v.index],1-t,'REPLACE');gb.add([v.index],t,'REPLACE')

def face_width(d,rel):
 if rel>.20:return d['rx']*math.sqrt(max(.00001,1-((rel-.18)/.82)**2))
 return float(np.interp(rel,[-1,-.72,-.30,.15,.62,.92,1],[d.get('chin',.022),d.get('jaw',.073),d['rx']*.98,d['rx'],d['rx']*.88,.052,.005]))
def facial_surface(d,head,x,z):
 rz=d['rz'];rel=(z-head)/rz;rx=face_width(d,rel);ry=float(np.interp(rel,[-1,-.72,-.3,.20,.72,1],[.042,.073,.088,d['ry'],.070,.008]))
 front=ry*max(.001,1-(x/max(.002,rx))**2)**.23
 cheek=d['cheek']*math.exp(-((abs(x)-.065)/.037)**2-((rel+.2)/.28)**2)
 orbit=-.006*math.exp(-((abs(x)-d.get('eyeX',.045))/.027)**2-((rel-d.get('eyeZ',.014)/d['rz'])/.20)**2)
 bridge=d['nose']*.48*math.exp(-(x/d.get('bridgeWidth',.013))**2-((rel-d.get('bridgeRel',-.03))/.31)**2)
 tip=d['nose']*math.exp(-(x/d.get('noseWidth',.015))**2-((rel-d.get('noseTipRel',-.32))/.09)**2)
 lip=.0035*math.exp(-(x/.022)**2-((rel+.58)/.08)**2)
 age=0
 if d is SPECS['sophie']:
  # Actual shallow creases in the face surface, not brown cables glued on it.
  for dz in[-.011,-.019]:
   center=head-.010+dz-.004*math.sin(max(0,min(1,(abs(x)-.029)/.025))*math.pi);age-=.0016*math.exp(-((z-center)/.0018)**2)*math.exp(-((abs(x)-.044)/.018)**4)
  u=max(0,min(1,(head-.035-z)/.065));crease=.016+.020*u;age-=.0020*math.exp(-((abs(x)-crease)/.0023)**2)*math.sin(math.pi*u)**.5
 return front+cheek+orbit+bridge+tip+lip+age

def build_face(row,head):
 d=SPECS[row['id']];skin=mat(row['id']+'_face',d.get('skin',(.75,.55,.39)if row['id']=='san'else(.80,.63,.46)),.6,'skin');shadow=mat(row['id']+'_skin_creases',(.35,.20,.14),.8,'skin');lip=mat(row['id']+'_natural_lip',(.43,.24,.20),.68,'skin');ink=mat(row['id']+'_eyelash',(.055,.036,.026),.5,'hair');white=mat('warm_eye_white',(.82,.84,.76),.3,'solid');iris=mat(row['id']+'_iris',d['iris'],.32,'solid');pupil=mat('pupil',(.012,.019,.018),.29,'solid')
 verts=[];faces=[];uv=[];rows=80;sides=96
 for i in range(rows+1):
  rel=-.999+1.998*i/rows;z=head+d['rz']*rel;rx=face_width(d,rel);ry=float(np.interp(rel,[-1,-.72,-.3,.20,.72,1],[.042,.073,.088,d['ry'],.070,.008]))
  for j in range(sides):
   a=j/sides*TAU;x=rx*math.sin(a);y=facial_surface(d,head,x,z)if math.cos(a)>=0 else-ry*abs(math.cos(a))**.65-.005
   verts.append((x,y,z));uv.append((j/sides,i/rows))
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(range(sides-1,-1,-1)),tuple(rows*sides+j for j in range(sides))]);A.mesh('G sculpted cheeks orbital recess nose bridge nostrils and chin',verts,faces,skin,'Head',uv)
 for sign,side in[(1,'L'),(-1,'R')]:
  # Almond patches follow the face's actual surface instead of protruding spheres.
  cx=sign*d.get('eyeX',.044);cz=head+d.get('eyeZ',.014);w,top,bottom=d['eye'];v=[];f=[];uvs=[];steps=48;rings=8
  for i in range(rings+1):
   radius=i/rings
   for j in range(steps):
    a=j/steps*TAU;xx=cx+w*math.cos(a)*radius;zz=cz+(top if math.sin(a)>0 else bottom)*math.sin(a)*radius+sign*(xx-cx)*(.10 if row['id']=='san'else.025)
    yy=facial_surface(d,head,xx,zz)+.0025+.004*(1-radius**2);v.append((xx,yy,zz));uvs.append((j/steps,radius))
  for i in range(rings):
   for j in range(steps):a=i*steps+j;b=i*steps+(j+1)%steps;f.append((a,b,b+steps,a+steps))
  A.mesh('G inset almond sclera '+side,v,f,white,'Head',uvs)
  py=facial_surface(d,head,cx,cz)+.0075;ir=.0115 if row['id']in['chihiro','kiki']else .0105
  iris_obj=A.orb('G layered colored iris '+side,(cx,py,cz),(ir,.0018,ir*1.18),iris,'Head',36,20);pupil_obj=A.orb('G pupil '+side,(cx,py+.0018,cz),(.0063,.001,ir*.83),pupil,'Head',28,18)
  for obj in[iris_obj,pupil_obj]:
   for vertex in obj.data.vertices:
    dx=vertex.co.x-cx;bound=math.sqrt(max(0,1-(dx/w)**2));slant=sign*dx*(.10 if row['id']=='san'else .025);vertex.co.z=max(cz-bottom*bound+slant,min(cz+top*bound+slant,vertex.co.z))
  A.orb('G eye catchlight '+side,(cx-.0035,py+.0027,cz+.004),(.0020,.0007,.0025),white,'Head',18,10)
  for upper in[True,False]:
   points=[]
   for j in range(25):
    a=(j/24*math.pi)if upper else(math.pi+j/24*math.pi);x=cx+w*math.cos(a);z=cz+(top if upper else bottom)*math.sin(a)+sign*(x-cx)*(.10 if row['id']=='san'else.025);points.append((x,facial_surface(d,head,x,z)+.004,z))
   A.tube('G actual '+('upper lid fold 'if upper else'lower lid rim ')+side,points,.0020 if upper else.0015,skin,'Head',10,2)
   if upper:A.tube('G tapered upper lash '+side,[(x,y+.0016,z-.0004)for x,y,z in points],.0016,ink,'Head',8,2)
  brow=[]
  for j in range(8):u=j/7;x=cx+(u-.5)*.058;z=cz+d.get('browGap',.029 if row['id']=='san'else .035 if row['id']=='sophie'else .041)+math.sin(u*math.pi)*(.003 if row['id']=='san'else .006)+sign*(x-cx)*(.12 if row['id']=='san'else-.02);brow.append((x,facial_surface(d,head,x,z)+.003,z))
  if d.get('eyebrows',True):A.tube('G individual curved eyebrow '+side,brow,[.001,.002,.003,.0033,.0033,.0028,.0018,.0005],ink,'Head',10,2)
  # A recessed concha and rolled helix produce a real ear rather than a bead.
  ex=sign*(d['rx']+.006);ez=head-.011;A.orb('G ear pinna '+side,(ex,-.002,ez),(.023,.014,.043),skin,'Head',32,22)
  earpoints=[(ex+sign*.012*math.cos(a),.011,ez+.031*math.sin(a))for a in np.linspace(-1.1,4.5,25)];A.tube('G rolled ear helix '+side,earpoints,.0030,skin,'Head',12,2);A.orb('G recessed ear concha '+side,(ex,.011,ez-.004),(.007,.001,.013),shadow,'Head',20,14)
  # Small asymmetric nostril recesses sit underneath the integrated nose tip.
  nx=sign*d.get('nostrilX',.007);nz=head+d['rz']*d.get('nostrilRel',-.35);A.orb('G nostril '+side,(nx,facial_surface(d,head,nx,nz)+.001,nz),(.0030,.0008,.0017),shadow,'Head',20,10)
 mouth=[]
 for j in range(25):u=j/24;x=(u-.5)*d['mouth']*2;z=head+d['rz']*d.get('mouthRel',-.59)-(.0025 if row['id']in['kiki','chihiro']else .0007)*math.sin(u*math.pi);mouth.append((x,facial_surface(d,head,x,z)+.0018,z))
 A.tube('G sculpted closed lip seam',mouth,.0014,lip,'Head',10,2)
 A.tube('G lower lip volume',[(x,y-.0005,z-.002)for x,y,z in mouth[3:-3]],.0018,skin,'Head',10,2)
 if False and row['id']=='sophie':
  for sign in[-1,1]:
   for dz,length in[(-.011,.025),(-.019,.028)]:
    pts=[]
    for j in range(12):u=j/11;x=sign*(.029+length*u);z=head-.010+dz-.004*math.sin(u*math.pi);pts.append((x,facial_surface(d,head,x,z)+.0013,z))
    A.tube('G old Sophie under-eye fold '+str(sign)+str(dz),pts,.001,shadow,'Head',8,2)
   pts=[]
   for j in range(12):u=j/11;x=sign*(.016+.020*u);z=head-.035-.065*u;pts.append((x,facial_surface(d,head,x,z)+.001,z))
   A.tube('G Sophie nasolabial age fold '+str(sign),pts,.0012,shadow,'Head',8,2)
 return skin

def lock(name,points,widths,depths,material,bone='Head',segments=24):
 pts=[Vector(p)for p in points];verts=[];faces=[];uv=[];sides=12
 def evaluate(q):
  at=min(len(pts)-2,int(q*(len(pts)-1)));u=q*(len(pts)-1)-at;a,b,c,d=[pts[k]for k in[max(0,at-1),at,at+1,min(len(pts)-1,at+2)]];return .5*(2*b+(-a+c)*u+(2*a-5*b+4*c-d)*u*u+(-a+3*b-3*c+d)*u*u*u)
 for i in range(segments+1):
  q=i/segments;p=evaluate(q);axis=(evaluate(min(1,q+.001))-evaluate(max(0,q-.001))).normalized();side=(Vector((1,0,0))-axis*axis.x).normalized();normal=axis.cross(side).normalized();w=float(np.interp(q,np.linspace(0,1,len(widths)),widths));th=float(np.interp(q,np.linspace(0,1,len(depths)),depths))
  for j in range(sides):ang=j/sides*TAU;verts.append(tuple(p+side*(w*math.cos(ang))+normal*(th*math.sin(ang))));uv.append((j/sides,q))
 for i in range(segments):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(range(sides-1,-1,-1)),tuple(segments*sides+j for j in range(sides))]);return A.mesh(name,verts,faces,material,bone,uv)

def build_hair(row,head):
 d=SPECS[row['id']];hair=mat(row['id']+'_hair_volume',d['hair'],.52,'hair');shine=mat(row['id']+'_fine_hair_grooves',tuple(v*.86 for v in d['hair']),.56,'hair');verts=[];faces=[];uv=[];sides=96;rows=40
 # The fringe is part of one continuous swept volume. Separate short thick
 # tubes produced the rejected candy-like row in G01/G02.
 hairline=[(-d['rx']-.01,-.07)]
 for i,(_,tx,dz)in enumerate(d['fringe']):
  if i:hairline.append(((d['fringe'][i-1][1]+tx)/2,max(d['fringe'][i-1][2],dz)+.020))
  hairline.append((tx,dz))
 hairline.append((d['rx']+.01,-.07));hairline.sort()
 for i in range(rows+1):
  for j in range(sides):
   a=j/sides*TAU;front=max(0,math.cos(a));xx=d['rx']*math.sin(a);edge=float(np.interp(xx,[p[0]for p in hairline],[p[1]for p in hairline]));end=math.acos(max(-.95,min(.95,edge/(d['rz']+.010))))if front>.10 else .77*math.pi;phi=.0001+(end-.0001)*i/rows
   z=head+(d['rz']+.016)*math.cos(phi);rel=(z-head)/d['rz'];cap=math.sqrt(max(.000001,1-((z-head)/(d['rz']+.016))**2))
   if rel>.20:rx=(d['rx']+.015)*cap;ry=(d['ry']+.019)*cap
   else:rx=face_width(d,rel)+.013;ry=float(np.interp(rel,[-1,-.72,-.3,.20,.72,1],[.042,.073,.088,d['ry'],.070,.008]))+.014
   sweep=.0018*math.sin(a*13+phi*1.6)*math.sin(phi)**.5;x=(rx+sweep)*math.sin(a);y=math.copysign((ry+sweep)*abs(math.cos(a))**.65,math.cos(a))-.004;verts.append((x,y,z));uv.append((j/sides,i/rows))
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 scalp=A.mesh('G continuous scalp and swept jagged fringe topology',verts,faces,hair,'Head',uv);solid=scalp.modifiers.new('G actual fine hairline thickness','SOLIDIFY');solid.thickness=.0022;solid.offset=-1;bpy.context.view_layer.objects.active=scalp;bpy.ops.object.modifier_move_up(modifier=solid.name);bpy.ops.object.modifier_apply(modifier=solid.name)
 for j in range(0,sides,4):
  points=[]
  for i in range(8,rows):p=Vector(verts[i*sides+j]);p.y+=.001 if p.y>0 else-.001;points.append(tuple(p))
  A.tube('G fine swept surface hair groove '+str(j),points,.00045,shine,'Head',6,1)
 if row['id']in['chihiro','lin']:
  defs=[('Hair',(0,-.09,head+.06),(0,-.18,head-.04),'Head'),('HairTip',(0,-.18,head-.04),(0,-.19,head-.16),'Hair')];add_bones(defs)
  for j in range(7):
   x=(j-3)*.012;length=.17 if row['id']=='chihiro'else .36;lock('G individually tied ponytail separate lock '+str(j),[(x,-.105,head+.06),(x*.8,-.18,head+.015),(x+.012,-.21,head-length*.65),(x-.01,-.17,head-length)],[.012,.022,.018,.001],[.009,.016,.012,.001],hair,'HairTip'if j%2 else'Hair')
  red=mat('chihiro_hair_elastic',(.46,.10,.085),.85);A.tube('G real short ponytail tie',[(.041*math.cos(a),-.125,head+.045+.033*math.sin(a))for a in np.linspace(0,TAU,41)],.007,red,'Head',12,2)
 elif row['id']=='sophie':
  for sign,side in[(1,'L'),(-1,'R')]:
   for j in range(3):
    points=[]
    for k in range(14):u=k/13;points.append((sign*.076+math.sin(u*TAU*2+j*TAU/3)*.012,-.085+math.cos(u*TAU*2+j*TAU/3)*.012,head-.030-u*.205))
    A.tube('G physically interwoven silver braid '+side+str(j),points,[.012]*(len(points)-1)+[.003],hair,'Head',12,3)
 elif row['id']=='howl':
  for sign,side in[(1,'L'),(-1,'R')]:
   for j in range(4):
    x=sign*(.085+j*.008);lock('G long curved golden side layer '+side+str(j),[(x*.80,-.035,head+.105),(x+sign*.014,-.025,head-.015),(x+sign*.012,.005,head-.16),(x-sign*.010,.024,head-.23-j*.004)],[.001,.020,.018,.001],[.001,.009,.007,.001],hair)
 elif row['id']=='ashitaka':
  lock('G actual tied short topknot',[(0,-.03,head+.15),(.008,-.04,head+.20),(.03,-.08,head+.19)],[.015,.025,.001],[.013,.019,.001],hair)
 return hair

def hands(row,shoulder,breadth):
 skin=mat(row['id']+'_anatomy',SPECS[row['id']].get('skin',(.75,.55,.39)if row['id']=='san'else(.80,.63,.46)),.6,'skin');nail=mat(row['id']+'_nails',(.67,.49,.37),.5,'skin');h=row['height'];defs=[];records=[]
 for sign,side in[(1,'L'),(-1,'R')]:
  x=sign*breadth*row.get('_wristFactor',1.38);wz=shoulder-h*.28;wrist=Vector((x,.035,wz));palm=wrist+Vector((0,.013,-.035));defs.append(('Hand_'+side,tuple(wrist),tuple(palm+Vector((0,0,-.035))),'Fore_'+side))
  for finger in range(4):
   base=palm+Vector(((finger-1.5)*.014,.005,-.031));length=[.046,.055,.052,.042][finger];a=base+Vector((0,.006,-length*.47));b=base+Vector((0,.014,-length*.80));tip=base+Vector((0,.018,-length));name='Finger_'+side+'_'+str(finger)
   defs.extend([(name,tuple(base),tuple(a),'Hand_'+side),(name+'_tip',tuple(a),tuple(tip),name)]);records.append((name,base,a,b,tip,length))
  base=palm+Vector((sign*.026,0,.008));a=base+Vector((sign*.019,.009,-.015));tip=base+Vector((sign*.026,.017,-.031));name='Thumb_'+side;defs.extend([(name,tuple(base),tuple(a),'Hand_'+side),(name+'_tip',tuple(a),tuple(tip),name)]);records.append((name,base,a,a.lerp(tip,.65),tip,.045))
 add_bones(defs)
 for sign,side in[(1,'L'),(-1,'R')]:
  x=sign*breadth*row.get('_wristFactor',1.38);wz=shoulder-h*.28
  A.tube('G tapered continuous wrist '+side,[(x,.035,wz+.025),(x,.046,wz-.019)],[.024,.026],skin,'Hand_'+side,28,8);A.orb('G flattened palm with thenar '+side,(x,.050,wz-.038),(.031,.021,.040),skin,'Hand_'+side,36,24)
 for name,base,a,b,tip,length in records:
  obj=A.tube('G articulated '+name,[tuple(base),tuple(a),tuple(b),tuple(tip)],[.0085,.0078,.0068,.0045],skin,name,14,7);obj.vertex_groups.clear();g1=obj.vertex_groups.new(name=A.CTX['prefix']+name);g2=obj.vertex_groups.new(name=A.CTX['prefix']+name+'_tip')
  for v in obj.data.vertices:t=max(0,min(1,(base.z-v.co.z)/max(.01,length)*1.45-.2));g1.add([v.index],1-t,'REPLACE');g2.add([v.index],t,'REPLACE')
  A.orb('G actual short nail '+name,tuple(tip+Vector((0,.004,.005))),(.004,.001,.006),nail,name+'_tip',16,12)

def cloth_details(row,shoulder,breadth,hips):
 id=row['id'];h=row['height'];thread=mat(id+'_seam_thread',(.19,.27,.19)if id=='chihiro'else(.055,.063,.095)if id in['kiki','san']else(.12,.22,.26),.89);cloth=None
 for obj in A.PARTS:
  if obj.parent!=A.CTX['root']:continue
  if any(k in obj.name for k in['actual dress','exact working top','weighted upper leg','actual red shorts','wrap tunic','loose open white shirt']):
   # A real garment gets local folds around its hem/waist, not a uniformly
   # noisy high-poly surface. Preserve the original identity-specific UV art.
   for v in obj.data.vertices:
    z=v.co.z;a=math.atan2(v.co.y,v.co.x);hem=h*.30 if id=='kiki'else h*.10 if id=='sophie'else hips-.09;fade=math.exp(-((z-hem-.09)/.10)**2)+.45*math.exp(-((z-hips)/.07)**2);dr=.0035*fade*math.sin(a*13+z*7);v.co.x+=dr*math.cos(a);v.co.y+=dr*math.sin(a)
   if any(k in obj.name for k in['actual dress','exact working top','wrap tunic','loose open white shirt']):cloth=obj
 if cloth:
  material=cloth.data.materials[0]
  solid=cloth.modifiers.new('G actual folded fabric thickness','SOLIDIFY');solid.thickness=.0028;solid.offset=0;bpy.context.view_layer.objects.active=cloth;bpy.ops.object.modifier_move_up(modifier=solid.name);bpy.ops.object.modifier_apply(modifier=solid.name)
  # Front/back side seams and double stitching occupy the cloth surface.
  low=h*.30 if id=='kiki'else h*.10 if id=='sophie'else h*.35 if id=='san'else hips+.01
  for side in[-1,1]:
   points=[(side*h*.137,0,low+.006),(side*h*.12,0,hips-.025),(side*h*.10,0,hips+.12),(side*breadth,0,shoulder-.06)]
   A.tube('G tailored garment side seam '+str(side),points,.0018,thread,'Spine',8,10)
  for sign,side in[(1,'L'),(-1,'R')]:
   elbow=(sign*breadth*1.30,.01,shoulder-h*.15);wrist=(sign*breadth*1.38,.035,shoulder-h*.28)
   if id in['sophie','howl']:
    # A sleeve cap must start inside the torso armhole. The former wide,
    # nearly horizontal starting ring left a literal pointed shoulder peak.
    obj=A.tube('G continuous rounded armhole gathered full length sleeve '+side,[(sign*breadth*.56,0,shoulder-.075),(sign*breadth*.93,0,shoulder-.085),(sign*breadth*1.13,.01,shoulder-.145),elbow,(sign*breadth*1.34,.02,wrist[2]+.045),wrist],[.033,.062,.068,.054,.050,.031],material,'Arm_'+side,40,12);blend_joint(obj,'Arm_'+side,'Fore_'+side,elbow[2],.045)
    A.tube('G Sophie turned wrist cuff '+side,[(wrist[0],wrist[1],wrist[2]+.018),wrist],[.035,.033],material,'Fore_'+side,36,5)
   elif id!='san':
    end=(sign*breadth*1.23,.008,shoulder-h*.115)
    obj=A.tube('G soft continuous short sleeve '+side,[(sign*breadth*.57,0,shoulder-.070),(sign*breadth*.93,0,shoulder-.080),(sign*breadth*1.10,0,shoulder-.105),end],[.035,.055,.056,.055],material,'Arm_'+side,36,12)
    A.tube('G turned short sleeve hem '+side,[(end[0],end[1],end[2]+.006),(end[0],end[1],end[2]-.006)],[.057,.055],material,'Arm_'+side,36,4)
   # Bare anatomical arm remains under the sleeve; original ball shoulders
   # are removed. Both sides have a continuous elbow blend, never a gap.
   skin=mat(id+'_anatomy',(.75,.55,.39)if id=='san'else(.80,.63,.46),.6,'skin')
   # The bare layer begins inside the sleeve below its armhole; a full high
   # shoulder cap was visibly protruding above the short cloth in G04.
   bare_points=[(sign*breadth*1.10,.005,shoulder-h*.10),(sign*breadth*1.20,.008,shoulder-h*.13),elbow,wrist];bare_radii=[.036,.035,.032,.023]
   if id=='san':
    # Sleeveless San needs an actual deltoid connecting into the vest, not
    # the deliberately shortened hidden skin layer used under a shirt.
    bare_points=[(sign*breadth*.70,0,shoulder-.035),(sign*breadth*1.02,0,shoulder-.060),elbow,wrist];bare_radii=[.039,.044,.032,.023]
   arm=A.tube('G elbow-weighted anatomical arm '+side,bare_points,bare_radii,skin,'Arm_'+side,36,12);blend_joint(arm,'Arm_'+side,'Fore_'+side,elbow[2],.035)
 if id=='kiki':
  red=mat('kiki_woven_red_bow',(.48,.075,.065),.81);knot=(0,-.006,h+.020)
  for sign in[-1,1]:
   v=[];f=[]
   for i in range(17):
    u=i/16;x=sign*(.016+.16*u);width=.016+.065*math.sin(math.pi*u)**.7
    for j in range(9):q=j/8-.5;v.append((x,-.003+.014*math.cos(q*math.pi*2)*math.sin(math.pi*u),h+.02+q*width*2+.014*math.sin(u*math.pi)))
   for i in range(16):
    for j in range(8):a=i*9+j;f.append((a,a+1,a+10,a+9))
   obj=A.mesh('G real folded cloth bow loop '+str(sign),v,f,red,'Head');s=obj.modifiers.new('G bow fabric hem thickness','SOLIDIFY');s.thickness=.004;bpy.context.view_layer.objects.active=obj;bpy.ops.object.modifier_move_up(modifier=s.name);bpy.ops.object.modifier_apply(modifier=s.name)
  A.orb('G tied fabric bow knot',knot,(.025,.024,.030),red,'Head',28,18)
 elif id=='san':
  fur=mat('san_wolf_pelt_fur',(.70,.67,.54),.94);paint=mat('san_mineral_red_markings',(.43,.055,.046),.86);d=SPECS[id];head=h-.15
  def conformal(name,points):
   verts=[];faces=[];sub=16
   for tri in[(points[0],points[i],points[i+1])for i in range(1,len(points)-1)]:
    index={}
    for i in range(sub+1):
     for j in range(sub+1-i):
      u=i/sub;v=j/sub;x=tri[0][0]*(1-u-v)+tri[1][0]*u+tri[2][0]*v;z=tri[0][1]*(1-u-v)+tri[1][1]*u+tri[2][1]*v;index[i,j]=len(verts);verts.append((x,facial_surface(d,head,x,z)+.0018,z))
    for i in range(sub):
     for j in range(sub-i):
      faces.append((index[i,j],index[i+1,j],index[i,j+1]))
      if i+j<sub-1:faces.append((index[i+1,j],index[i+1,j+1],index[i,j+1]))
   A.mesh(name,verts,faces,paint,'Head')
  for sign in[-1,1]:
   points=[(sign*.058,head-.005),(sign*.083,head-.026),(sign*.074,head-.074),(sign*.046,head-.040)];conformal('G dense surface-following red cheek marking '+str(sign),points)
  conformal('G red forehead triangle',[(-.022,head+.071),(.022,head+.071),(0,head+.044)])
  for j in range(30):
   x=(j/29-.5)*.39;A.tube('G individual hanging wolf pelt edge '+str(j),[(x,-.17,hips-.06),(x+.004*math.sin(j),-.18,hips-.105),(x,-.17,hips-.14-(j%3)*.009)],[.014,.015,.001],fur,'Coat_L'if x>0 else'Coat_R',12,5)
 elif id=='sophie':
  color=mat('sophie_yoke_piping',(.13,.22,.25),.87);points=[(-.13,.087,shoulder-.12),(-.07,.111,shoulder-.14),(0,.121,shoulder-.15),(.07,.111,shoulder-.14),(.13,.087,shoulder-.12)];A.tube('G Sophie curved stitched chest yoke',points,.003,color,'Chest',12,8)
  A.loft('G Sophie real standing linen collar',[(shoulder-.007,.049,.045,0),(shoulder+.027,.047,.044,0)],color,'Head',sides=48)
 elif id=='howl':
  old=[o for o in A.PARTS if o.parent==A.CTX['root']and'full diamond cape panel'in o.name];cape=old[0].data.materials[0]
  for o in old:remove(o)
  for sign,side in[(1,'L'),(-1,'R')]:
   verts=[];faces=[];uv=[];cols=32;rows=48
   for i in range(rows+1):
    v=i/rows;width=.18+.16*math.sin(v*math.pi*.7)
    for j in range(cols+1):
     u=j/cols;x=sign*(.025+u*width);y=-.105-.10*v-.015*u*u+.011*math.sin(u*math.pi*6+v*2)*math.sin(v*math.pi);z=shoulder+.025-v*(shoulder-hips+.18)-.012*math.sin(u*math.pi);verts.append((x,y,z));uv.append((u*.5+(0 if sign>0 else.5),v))
   for i in range(rows):
    for j in range(cols):a=i*(cols+1)+j;faces.append((a,a+1,a+cols+2,a+cols+1))
   obj=A.mesh('G draped folded thick diamond cape '+side,verts,faces,cape,'Coat_'+side,uv);solid=obj.modifiers.new('G real cape cloth thickness','SOLIDIFY');solid.thickness=.006;bpy.context.view_layer.objects.active=obj;bpy.ops.object.modifier_move_up(modifier=solid.name);bpy.ops.object.modifier_apply(modifier=solid.name)
  ivory=mat('howl_collar_linen',(.78,.76,.64),.87)
  for sign in[-1,1]:A.panel('G folded open white shirt collar '+str(sign),[(sign*.020,.073,shoulder+.022),(sign*.075,.111,shoulder-.004),(sign*.050,.132,shoulder-.115),(sign*.013,.114,shoulder-.047)],ivory,'Chest',.003)
 return cloth.data.materials[0]if cloth else None

def footwear(row):
 id=row['id'];h=row['height'];remove_matching(['specific rounded footwear']);sole=mat(id+'_footwear_sole',(.095,.074,.049),.87);upper=mat(id+'_footwear_upper',(.62,.36,.075)if id=='chihiro'else(.41,.068,.047)if id=='kiki'else(.22,.115,.060),.49,'leather');white=mat(id+'_footwear_canvas',(.78,.76,.63),.88);thread=mat(id+'_footwear_stitch',(.46,.39,.26),.9)
 for sign,side in[(1,'L'),(-1,'R')]:
  x=sign*h*.052
  profiles=[(.025,.041,.079,.047),(.052,.042,.082,.048),(.075,.032,.062,.033),(.105,.024,.028,.008)]
  if id=='ashitaka':profiles.extend([(.21,.034,.032,0),(.33,.037,.034,0)])
  if id=='lin':
   skin=mat('lin_bare_foot',(.76,.57,.40),.68,'skin');A.orb('G anatomical bare foot '+side,(x,.040,.050),(.040,.084,.038),skin,'Shin_'+side,36,24)
   for j in range(5):A.orb('G barefoot individual toe '+side+str(j),(x+(j-2)*.014,.116,.034),(.008,.017,.013),skin,'Shin_'+side,20,14)
   continue
  for name,profiles,material in[('G shaped footwear sole',[(.012,.036,.069,.040),(.025,.042,.081,.047)],sole),('G anatomical shoe or boot upper',profiles,upper)]:
   o=A.loft(name+' '+side,profiles,material,'Shin_'+side,sides=48)
   for v in o.data.vertices:v.co.x+=x
  if id=='chihiro':
   A.orb('G sneaker canvas tongue '+side,(x,.044,.083),(.024,.043,.009),white,'Shin_'+side,32,18)
   for i in range(4):yy=.018+i*.017;A.tube('G sneaker real crossed lace '+side+str(i),[(x-.021,yy,.083),(x+.020,yy+.012,.083)],.0019,white,'Shin_'+side,8,4)
  else:
   A.tube('G shoe welt stitching '+side,[(x+.040*math.cos(a),.044+.078*math.sin(a),.031)for a in np.linspace(0,TAU,49)],.0013,thread,'Shin_'+side,8,2)
  if id=='san':
   fur=mat('san_ankle_pelt',(.68,.64,.51),.95);A.loft('G real fur ankle wrap '+side,[(.09,.044,.043,0),(.13,.047,.043,0),(.20,.043,.039,0)],fur,'Shin_'+side,sides=40)
   o=A.PARTS[-1]
   for v in o.data.vertices:v.co.x+=x

def legs_and_shorts(row,hips):
 id=row['id'];h=row['height'];knee=h*.27;skin=A.M[id+'_skin'];trousers=A.M['deep_navy_cloth']if id in['howl','sophie','lin']else skin
 remove_matching(['weighted upper leg','weighted lower leg','bare thigh below red short','actual red short thigh','actual red shorts'])
 for sign,side in[(1,'L'),(-1,'R')]:
  x=sign*h*.052
  # Cross sections follow ankle, calf belly, patella, lower thigh, and hip.
  # Neither straight cones nor a seam between separately capped knee pieces.
  profiles=[(.085,.022,.025,.010),(.14,.022,.026,.005),(.23,.030,.031,-.003),(knee-.055,.034,.034,.002),(knee,.031,.034,.014),(knee+.055,.035,.038,.009),((knee+hips)/2,.044,.049,.001),(hips-.045,.052,.057,0),(hips+.005,.048,.056,0)]
  leg_material=A.M['cloth_cream']if id=='ashitaka'else trousers
  obj=A.loft('G continuous thigh patella calf ankle '+side,profiles,leg_material,'Leg_'+side,sides=56)
  for v in obj.data.vertices:
   v.co.x+=x
   # Small integrated knee prominence, not a spherical knee object.
   z=v.co.z;v.co.y+=.003*math.exp(-((z-knee)/.025)**2)*max(0,v.co.y/.04)
  if id=='lin':
   obj.data.materials.append(skin)
   for poly in obj.data.polygons:
    if sum(obj.data.vertices[i].co.z for i in poly.vertices)/len(poly.vertices)<knee:poly.material_index=1
  blend_joint(obj,'Leg_'+side,'Shin_'+side,knee,.055)
  if id=='chihiro':
   red=A.M['rust_red_cloth'];low=hips-.155
   shorts=A.loft('G independently open short trouser leg '+side,[(low,.058,.072,.004),(low+.017,.060,.074,.002),(hips-.065,.064,.070,0),(hips+.025,.067,.062,0)],red,'Leg_'+side,folds=.012,sides=56)
   for v in shorts.data.vertices:v.co.x+=x
   # Real rolled hem and pocket slit follow each leg, preserving the gap.
   thread=A.M['rust_red_cloth']
   A.tube('G short leg turned hem '+side,[(x+.058*math.cos(a),.004+.072*math.sin(a),low+.005)for a in np.linspace(0,TAU,65)],.0023,thread,'Leg_'+side,8,2)
   A.tube('G short trouser angled pocket '+side,[(x+sign*.047,.058,hips+.008),(x+sign*.044,.069,hips-.026),(x+sign*.031,.075,hips-.050)],.0014,thread,'Leg_'+side,8,6)
 if id=='chihiro':
  red=A.M['rust_red_cloth'];A.loft('G upper pelvis waistband joining two actual trouser legs',[(hips-.038,h*.103,.064,0),(hips+.030,h*.100,.064,0)],red,'Hips',sides=64)
  stitch=mat('chihiro_short_seam',(.33,.045,.038),.9)
  A.tube('G actual front short crotch seam',[(0,.082,hips+.018),(0,.083,hips-.025),(0,.077,hips-.061)],.0014,stitch,'Hips',8,8)
  for sign,side in[(1,'L'),(-1,'R')]:A.tube('G actual separated inner short seam '+side,[(0,.067,hips-.060),(sign*.015,.050,hips-.10),(sign*(h*.052-.055),.025,hips-.155)],.0012,stitch,'Leg_'+side,8,8)
  A.fuse_parts(red,.0025)

def human(row):
 id=row['id'];h=row['height'];old=id=='sophie';headHeight=.28 if id=='chihiro'else.29 if old else.30;head=h-headHeight*.52;shoulder=h-headHeight-.06;hips=h*.51;breadth=h*(.105 if id=='chihiro'else.11)
 fuse=A.fuse_parts;A.fuse_parts=lambda material,*args:next((obj for obj in A.PARTS if obj.parent==A.CTX['root']and obj.data.materials[0]==material),None)
 try:NAMESPACE['human'](row)
 finally:A.fuse_parts=fuse
 remove_matching(['shaped cheek jaw and crown','flat almond eye','dark brown iris','round dark pupil','eye white catchlight','upper fine eyelid','individual eyebrow','actual ear','ear cartilage','small actual nose','quiet friendly mouth','relaxed palm','continuous real wrist','separate finger','separate thumb','specific upper sleeve','continuous tailored sleeve crown','continuous lower sleeve or bare forearm','large red bow loop','bow actual knot','real red cheek marking','fine old eye crease'])
 # Existing costume identity props stay; new detailed skin and hair replace
 # the deficient F constructions, not just a subdivision modifier.
 build_face(row,head);build_hair(row,head);hands(row,shoulder,breadth);cloth=cloth_details(row,shoulder,breadth,hips);legs_and_shorts(row,hips);footwear(row)
 if cloth:
  fused=A.fuse_parts(cloth,.0035)
  if fused and id=='chihiro':
   low=hips+.01
   for loop in fused.data.loops:p=fused.data.vertices[loop.vertex_index].co;fused.data.uv_layers.active.data[loop.index].uv=(math.atan2(p.y,p.x)/TAU,(p.z-low)/max(.01,shoulder+.01-low))
 if id+'_skin'in A.M:
  fused=A.fuse_parts(A.M[id+'_skin'],.0035)
  if fused:
   groups={name:fused.vertex_groups.get(A.CTX['prefix']+name)or fused.vertex_groups.new(name=A.CTX['prefix']+name)for name in['Leg_L','Shin_L','Leg_R','Shin_R']}
   for v in fused.data.vertices:
    if abs(v.co.z-h*.27)<.04:
     side='L'if v.co.x>0 else'R';t=max(0,min(1,(h*.27+.035-v.co.z)/.07))
     for old in list(v.groups):fused.vertex_groups[old.group].remove([v.index])
     groups['Leg_'+side].add([v.index],1-t,'REPLACE');groups['Shin_'+side].add([v.index],t,'REPLACE')
 A.fuse_parts(A.M['G_'+id+'_anatomy'],.0030)
 A.CTX['socketPoints']=((0,.005,head),(0,facial_surface(SPECS[id],head,0,head-SPECS[id]['rz']*.59)+.002,head-SPECS[id]['rz']*.59));A.CTX['root']['G_specificRevision']=SPECS[id]['detail']

def clips(row):
 rig=A.CTX['rig'];prefix=A.CTX['prefix'];names=[d[0]for d in A.CTX['defs']]
 for label,duration in[('idle',4.8),('walk',1.6),('greet',3.2),('parade',3.2)]:
  act=bpy.data.actions.new(row['id']+'__'+label);rig.animation_data_create();rig.animation_data.action=act
  for frame in range(0,round(duration*FPS)+1,2):
   u=frame/FPS/duration;phase=u*TAU;env=math.sin(u*math.pi)**2
   for b in rig.pose.bones:b.rotation_euler=(0,0,0);b.location=(0,0,0);b.scale=(1,1,1)
   def pose(n,rot=None,loc=None):
    if n not in names:return
    b=rig.pose.bones[prefix+n]
    if rot is not None:b.rotation_euler=rot
    if loc is not None:b.location=loc
   pose('Chest',(.006*math.sin(phase),0,.005*math.sin(phase)));pose('Head',(.012*math.sin(phase),.014*math.sin(phase),.008*math.sin(phase)));pose('Hair',(.04*math.sin(phase-.5),0,.035*math.sin(phase)));pose('HairTip',(.055*math.sin(phase-1),0,.04*math.sin(phase-.6)))
   if label in['walk','parade']:
    for side,sign in[('L',1),('R',-1)]:
     wave=math.sin(phase)*sign;pose('Leg_'+side,(.31*wave,0,0));pose('Shin_'+side,(max(0,-wave)*.48,0,0));pose('Arm_'+side,(-.15*wave,0,sign*.018));pose('Fore_'+side,(-.10-.05*max(0,wave),0,0));pose('Coat_'+side,(.035*math.sin(phase+.5*sign),0,.035*math.sin(phase)))
    pose('Hips',loc=(0,0,.011*(1-math.cos(phase*2))));pose('Spine',(.020*math.sin(phase),0,.015*math.sin(phase)))
   if label=='greet':
    if row['id']=='chihiro':pose('Head',(.13*env,0,.05*env));pose('Spine',(.045*env,0,0));pose('Arm_R',(.12*env,0,-.30*env));pose('Fore_R',(-.55*env,0,0))
    elif row['id']=='san':pose('Head',(.025*env,0,.10*math.sin(phase)*env));pose('Arm_R',(-.12*env,0,-.18*env));pose('Fore_R',(-.50*env,0,0));pose('Chest',(0,.05*env,0))
    elif row['id']=='kiki':pose('Head',(.055*env,0,.05*env));pose('Arm_L',(.12*env,.08*env,.57*env));pose('Fore_L',(-.90*env,0,0));pose('Hand_L',(.10*env,0,.10*math.sin(phase*2)*env))
    else:pose('Head',(.075*env,0,.02*env));pose('Spine',(.035*env,0,0));pose('Arm_L',(.10*env,0,.30*env));pose('Fore_L',(-.58*env,0,0))
   for n in names:
    if n.startswith(('Finger_','Thumb_')):pose(n,((.10 if label!='greet'else .18+.10*env)*(1 if n.endswith('_tip')else .6),0,0))
   for b in rig.pose.bones:b.keyframe_insert(data_path='rotation_euler',frame=frame);b.keyframe_insert(data_path='location',frame=frame);b.keyframe_insert(data_path='scale',frame=frame)
  track=rig.animation_data.nla_tracks.new();track.name=act.name;track.strips.new(act.name,0,act)
 rig.animation_data.action=None

def build():
 ids=A.args.characters.split(',')if A.args.characters else list(SPECS);rows=[r for r in json.loads((BASE/'roster.json').read_text(encoding='utf-8'))['characters']if r['id']in ids]
 if set(ids)-set(SPECS):raise RuntimeError('Only individually specified G recipes may be built, never a generic fallback')
 TARGET.mkdir(parents=True,exist_ok=True);(TARGET/'textures').mkdir(exist_ok=True);source=TARGET/'editable.blend'
 if source.exists():raise RuntimeError('Retain existing G source; choose a new --batch revision')
 bpy.ops.wm.read_factory_settings(use_empty=True);roots=[];meta=[]
 for row in rows:
  human(row);clips(row);root=A.CTX['root'];roots.append(root);root['source']=row['source'];root['visualAcceptance']='G multi-angle review pending; not user approved'
  for kind,point in zip(['HEAD','MOUTH'],A.CTX['socketPoints']):o=A.empty(root.name+'_'+kind+'_SOCKET');o.parent=A.CTX['rig'];o.parent_type='BONE';o.parent_bone=A.CTX['prefix']+'Head';bpy.context.view_layer.update();o.matrix_world=Matrix.Translation(point)
  pts=[o.matrix_world@v.co for o in A.PARTS if o.parent==root for v in o.data.vertices];lo=[min(p[i]for p in pts)for i in range(3)];hi=[max(p[i]for p in pts)for i in range(3)]
  meta.append({**{k:row[k]for k in['id','name','source','region','locomotion','matchingFeatures','referenceImages','characterRoot','rig','clips']},'height':hi[2]-lo[2],'radius':max(abs(lo[0]),abs(hi[0])),'headSocket':root.name+'_HEAD_SOCKET','mouthSocket':root.name+'_MOUTH_SOCKET','forwardAxis':'-Z','upAxis':'Y','boundsNative':{'min':lo,'max':hi},'actualSourceModeled':True,'visualReviewed':False,'userApproved':False,'specificRevision':SPECS[row['id']]['detail'],'remaining':['Actual front/back/side/face views pending','Original-film likeness and hand performance need visual comparison; topology work alone is not art approval']});print('G_CHARACTER_RECONSTRUCTED',row['id'],flush=True)
 upgrade_materials();share_identical_images();bpy.context.scene.frame_set(0);bpy.context.scene.render.fps=FPS;bpy.ops.wm.save_as_mainfile(filepath=str(source));A.merge_runtime(roots);stage=TARGET/'staging';stage.mkdir(exist_ok=True);glb=stage/'characters.glb';bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_cameras=False,export_lights=False)
 layout={'schemaVersion':1,'id':'parade-cast-g-'+A.args.batch,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':A.sha(source),'runtime':glb.relative_to(ROOT).as_posix(),'runtimeSha256':A.sha(glb),'upAxis':'Y','forwardAxis':'-Z','characters':meta,'runtimeIntegrated':False,'userApproved':False,'reviewStatus':'G selective topology, costume and rig revision; actual multi-angle source review pending','sourceCredits':['Original fan meshes/UV/PBR/native performances; existing reference-specific costume/prop recipes retained where sound. No downloaded character mesh or image projection. F sources untouched.']};A.write(TARGET/'layout.json',layout);A.write(stage/'layout.json',layout);print('G_BATCH_EXPORTED',layout['id'],glb.stat().st_size,flush=True)

def render():
 layout=json.loads((TARGET/'layout.json').read_text(encoding='utf-8'));assert A.sha(ROOT/layout['source'])==layout['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']));scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=24;scene.cycles.use_denoising=True;scene.render.resolution_x=1080;scene.render.resolution_y=1200;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX'
 if A.args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for d in prefs.devices:d.use=d.type!='CPU'
  scene.cycles.device='GPU'
 world=bpy.data.worlds.new('G neutral source comparison');world.use_nodes=True;world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.26,.32,.37,1);world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.6;scene.world=world
 camera=bpy.data.cameras.new('G source audit camera');cam=bpy.data.objects.new(camera.name,camera);scene.collection.objects.link(cam);camera.type='ORTHO';scene.camera=cam
 for name,power,pos,size in[('key',420,(2,3,4),3),('fill',280,(-2,1,2),3),('rim',490,(1,-3,3),2.5)]:
  light=bpy.data.lights.new('G '+name,'AREA');obj=bpy.data.objects.new(light.name,light);scene.collection.objects.link(obj);light.energy=power;light.size=size;obj.location=pos;obj.rotation_euler=(Vector((0,0,1))-obj.location).to_track_quat('-Z','Y').to_euler()
 for o in bpy.data.objects:
  if o.type=='MESH':o.hide_render=True
 floor_mat=bpy.data.materials.new('G source floor');floor_mat.diffuse_color=(.14,.17,.18,1);bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.02));bpy.context.object.data.materials.append(floor_mat);records=[]
 for row in layout['characters']:
  if A.args.characters and row['id']not in A.args.characters.split(','):continue
  root=bpy.data.objects[row['characterRoot']];rig=bpy.data.objects[row['rig']]
  for t in rig.animation_data.nla_tracks:t.mute=True
  rig.animation_data.action=bpy.data.actions[row['clips']['idle']];scene.frame_set(0)
  for o in root.children_recursive:
   if o.type=='MESH':o.hide_render=False
  h=row['height'];head=bpy.data.objects[row['headSocket']].matrix_world.translation
  for view,position,scale,target in[('front',(0,h*3,h*.85),h*1.17,Vector((0,0,h*.51))),('back',(0,-h*3,h*.85),h*1.17,Vector((0,0,h*.51))),('side',(h*3,0,h*.85),h*1.17,Vector((0,0,h*.51))),('face',(.42,h*1.8,head.z+.05),.48,head)]:
   cam.location=position;cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();camera.ortho_scale=scale;path=TARGET/(row['id']+'-'+view+'.png');scene.render.filepath=str(path);bpy.ops.render.render(write_still=True);records.append({'id':row['id'],'view':view,'path':path.relative_to(ROOT).as_posix(),'sha256':A.sha(path),'sourceSha256':layout['sourceSha256'],'actualBlenderRender':True})
  for o in root.children_recursive:
   if o.type=='MESH':o.hide_render=True
 A.write(TARGET/'render-index.json',{'scope':'Actual source modelling audit views, not integrated game/user approval','records':records})

if __name__=='__main__':
 if A.args.render_only:render()
 else:build()
