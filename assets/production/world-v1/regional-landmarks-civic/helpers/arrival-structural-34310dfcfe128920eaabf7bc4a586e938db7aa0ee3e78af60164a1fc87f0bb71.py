"""Independent Blender entrance architecture and pile-supported lakeside theatre.

Native metres X,N,H. The old gate, seasonal pack, masters and photo assets are
read-only inputs. This script never edits the game manifest or published build.
"""
from pathlib import Path
import argparse,bpy,bmesh,datetime,hashlib,json,math,shutil,sys
from mathutils import Matrix,Vector
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'))
from world_v1_region_kit import RegionKit,C,REFERENCE,BOX_FACES
from world_v1_common_support import runtime_textures
from world_v1_arrival_festival import prepare_materials,decorate_gate,decorate_forecourt,decorate_lake,lunar_globe
OUT=ROOT/'assets/production/world-v1/arrival-landmarks';RUN=ROOT/'assets/world-v1';TAU=math.tau
P=argparse.ArgumentParser();P.add_argument('--render-only',action='store_true');P.add_argument('--render',action='store_true');P.add_argument('--gpu',action='store_true');P.add_argument('--views',default='gate,gate-close,lake,lake-close');P.add_argument('--samples',type=int,default=16);args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
def sha(p):
 with Path(p).open('rb')as handle:return hashlib.file_digest(handle,'sha256').hexdigest()
def read(p):return json.loads(Path(p).read_text(encoding='utf-8'))
def write(p,data):Path(p).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
PLAN=read(OUT/'plan.json')
assert PLAN['terrain']['sha256']==sha(ROOT/PLAN['terrain']['file'])
assert PLAN['terrain']['rulesSha256']==sha(ROOT/'src/world-v1/terrain-rules.js')

class ArrivalKit(RegionKit):
 def __init__(self):
  bpy.ops.wm.read_factory_settings(use_empty=True)
  self.id='arrival-landmarks';self.out=OUT;self.origin=Vector();self.frames=[Matrix.Identity(4)];self.col=C.reset('WORLD_V1_ARRIVAL_ARCHITECTURE');self.active=self.col
  self.library=bpy.data.collections.new('EDITABLE_ARRIVAL_LIBRARY');bpy.context.scene.collection.children.link(self.library);self.library.hide_render=True
  self.objects=[];self.solids=[];self.surfaces=[];self.markers=[];self.lights=[];self.features=[];self.reused=[];self.paths=[];self.group='arrival-gate';self.mode='shared'
  # Reuse methods without RegionKit.__init__: that constructor writes regional
  # tinted texture files. This independent component never rewrites common.
  self.mat=C.make_materials(prefer_baked=True)
  for key,color in [('moonlight',(.32,.62,1)),('candlelight',(1,.45,.12))]:self.mat[key]=C.pbr('ARRIVAL_NIGHT_'+key,color,.38,emission=1.5)
  self.roots={}
  for mode in['shared','day','night']:
   o=bpy.data.objects.new('ARRIVAL_'+mode.upper()+'_ROOT',None);self.col.objects.link(o);o['arrivalMode']=mode;self.roots[mode]=o
 def mesh(self,*a,**kw):
  o=super().mesh(*a,**kw);o['arrivalGroup']=self.group;o['arrivalMode']=self.mode;o['runtime_camera_occluder']=bool(o.get('w1_occluder',True));return o
 def text(self,*a,**kw):
  o=super().text(*a,**kw);o['arrivalGroup']=self.group;o['arrivalMode']=self.mode;o['runtime_camera_occluder']=False;return o
 def disc(self,name,p,r,mat='wood_dark',steps=64):
  x,n,z=p;verts=[(x,n,z)]+[(x+r*math.sin(i/steps*TAU),n,z+r*math.cos(i/steps*TAU))for i in range(steps)]
  return self.mesh(name,verts,[(0,i+1,(i+1)%steps+1)for i in range(steps)],mat)
 def glow(self,name,p,color='candlelight',radius=.16):
  self.mode='night';self.disc(name,p,radius,color,24);self.mode='shared'
 def light(self,name,p,color='#f1c18c',candela=30,range=16):
  q=self.point(p);self.lights.append({'id':'arrival-'+name,'native':list(q),'game':[q.x,q.z,-q.y],'color':color,'candela':candela,'dayCandela':0,'range':range,'mode':'night','sourceObject':name})
  data=bpy.data.lights.new('ARRIVAL_REVIEW_'+name,'POINT');data.energy=candela*2;data.color=tuple(int(color[i:i+2],16)/255 for i in[1,3,5]);data.shadow_soft_size=.35
  o=bpy.data.objects.new(data.name,data);self.col.objects.link(o);o.location=q;o['arrivalNightLight']=True;o['nightEnergy']=data.energy
 def plaque(self,name,text,p,w=6,h=1.3,size=.55):
  x,n,z=p;self.box(name+' carved timber back',(x,n,z),(w,.16,h),'wood_dark',.08)
  for q in[-1,1]:self.box(name+' bronze returned edge',(x,n-.10,z+q*(h/2-.07)),(w-.12,.06,.075),'bronze',.02)
  self.text(name+' actual raised lettering',text,(x,n-.12,z-size*.35),size,'ivory')
 def rib(self,name,points,r=.12,mat='trim'):
  return self.tube(name,points,r,mat,10)

def arch_spandrel(k,name,p,width,height,depth,top,mat='stone',thickness=.7):
 x,n,z=p;k.arch(name+' load bearing arch',p,width,height,depth,'trim',thickness,28,True)
 r=width/2+thickness;spring=height*.56
 for i in range(28):
  a=i/28*math.pi;b=(i+1)/28*math.pi;xl=x-r*math.cos(a);xr=x-r*math.cos(b);hl=z+spring+(height-spring+thickness)*math.sin(a)**.8;hr=z+spring+(height-spring+thickness)*math.sin(b)**.8
  if min(hl,hr)>=z+top:continue
  # These are coplanar fill tessellation, not28 separate masonry joints.
  # Bevel only the visible arch voussoirs and real outer mouldings above.
  k.mesh(name+' physical curved spandrel '+str(i),[(xl,n-depth/2,hl),(xr,n-depth/2,hr),(xr,n+depth/2,hr),(xl,n+depth/2,hl),(xl,n-depth/2,z+top),(xr,n-depth/2,z+top),(xr,n+depth/2,z+top),(xl,n+depth/2,z+top)],BOX_FACES,mat,bevel=0,solid=True)

def window_bay(k,name,p,width,height,opening=2.3,opening_height=4.2,sill=1.2,door=False):
 x,n,z=p;t=.6;side=(width-opening)/2
 for sign in[-1,1]:k.box(name+' masonry jamb',(x+sign*(opening/2+side/2),n,z+height/2),(side,t,height),'stone',.035,True)
 if sill:k.box(name+' below sill',(x,n,z+sill/2),(opening,t,sill),'stone',.025,True)
 arch_spandrel(k,name+' opening',(x,n,z+sill),opening,opening_height,t,height-sill,'stone',.18)
 if not door:
  first=len(k.objects)
  k.window(name+' recessed traceried window',(x,n-.34,z+sill),opening-.08,opening_height-.06,True)
  for original in k.objects[first:]:
   if 'recessed clear glass'not in original.name:continue
   data=original.data.copy();data.materials.clear();data.materials.append(k.mat['candlelight']);offset=k.frames[-1].to_3x3()@Vector((0,.10,0))
   for vertex in data.vertices:vertex.co+=offset
   night=bpy.data.objects.new(name+' night full arched interior lamp glazing',data);k.col.objects.link(night);night['arrivalGroup']=k.group;night['arrivalMode']='night';night['runtime_camera_occluder']=False;night['authoring']='Blender';k.objects.append(night)
   k.record_solid(name+' actual thin closed glass',[v.co for v in original.data.vertices])
  k.tube(name+' horizontal leaded transom',[(x-opening*.46,n-.42,z+sill+opening_height*.48),(x+opening*.46,n-.42,z+sill+opening_height*.48)],.035,'bronze',6)
  k.torus(name+' upper circular wrought rose tracery',(x,n-.42,z+sill+opening_height*.75),min(opening*.22,opening_height*.13),.035,'bronze',segments=32,sides=6)
 else:
  # Open leaves sit beside the hole rather than filling the traversable doorway.
  for sign in[-1,1]:
   with k.frame((x+sign*(opening/2+.12),n+.5,z),sign*math.radians(74)):
    k.box(name+' opened carved door leaf',(sign*.65,0,2.1),(1.3,.12,4.2),'wood',.04)
    for dz in[.55,2.0,3.45]:k.box(name+' door iron strap',(sign*.65,-.085,dz),(1.15,.045,.06),'iron',.015)

def roof_spire(k,name,p,r,h):
 x,n,z=p
 k.lathe(name+' deep eave and copper drip',(x,n,z),[(r-.35,-.35),(r+.28,-.35),(r+.38,-.12),(r+.26,.1),(r,.22)],'bronze',48)
 profile=[(r,.1),(r*.92,h*.12),(r*.77,h*.30),(r*.60,h*.49),(r*.39,h*.69),(r*.17,h*.86),(.08,h)]
 k.lathe(name+' curved slate roof',(x,n,z),profile,'slate',48)
 for j in range(11):
  t=(j+1)/12;rr=r*(1-t)**.83+.04;zz=h*t
  k.torus(name+' separate slate course '+str(j),(x,n,z+zz),rr,.045,'slate',axis='Z',segments=48,sides=5)
 for j in range(12):
  a=j/12*TAU;k.rib(name+' standing seam '+str(j),[(x+rr*math.cos(a),n+rr*math.sin(a),z+zz+.03)for rr,zz in profile],.035,'bronze')
 k.lathe(name+' finial',(x,n,z+h),[(.22,0),(.25,.12),(.11,.25),(.06,1.1),(0,1.55)],'bronze',16)

def gable_oculus(k,name,p,width,height,depth=.38,radius=1.0):
 x,n,z=p;cz=height*.53;corners=[Vector((-width/2,0)),Vector((width/2,0)),Vector((0,height))];centre=Vector((0,cz));angles={i/64*TAU for i in range(64)}
 for vertex in corners:
  delta=vertex-centre;angles.add(math.atan2(delta.x,delta.y)%TAU)
 def cross(a,b):return a.x*b.y-a.y*b.x
 def point(a):
  direction=Vector((math.sin(a),math.cos(a)));hits=[]
  for aa,bb in zip(corners,corners[1:]+corners[:1]):
   segment=bb-aa;den=cross(direction,segment)
   if abs(den)<1e-9:continue
   t=cross(aa-centre,segment)/den;u=cross(aa-centre,direction)/den
   if t>0 and -.00001<=u<=1.00001:hits.append(t)
  return centre+direction*min(hits),centre+direction*radius
 angles=sorted(angles)
 for i,a in enumerate(angles):
  b=angles[(i+1)%len(angles)];oa,ia=point(a);ob,ib=point(b);cross_section=[ia,ib,ob,oa];vertices=[(x+q.x,n+yy,z+q.y)for yy in[-depth/2,depth/2]for q in cross_section]
  k.mesh(name+' true circular aperture spandrel',vertices,BOX_FACES,'stone',bevel=0,solid=True)
 k.torus(name+' carved rose window surround',(x,n-depth/2-.06,z+cz),radius+.12,.13,'trim',segments=64,sides=8)
 k.disc(name+' inset rose glazing',(x,n,z+cz),radius-.03,'glass',64)
 for j in range(8):
  a=j/8*TAU;k.tube(name+' radial wrought tracery',[(x,n-.24,z+cz),(x+radius*.94*math.sin(a),n-.24,z+cz+radius*.94*math.cos(a))],.035,'bronze',6)
 k.mode='night';k.disc(name+' night rose interior',(x,n+.03,z+cz),radius-.07,'candlelight',64);k.mode='shared'

def tower(k,name,p,r=5.9,h=25,spire=12):
 x,n,z=p;sides=8;chord=2*r*math.tan(math.pi/sides);floor_h=h/3
 for j in range(sides):
  a=j/sides*TAU;px=x+r*math.sin(a);pn=n-r*math.cos(a)
  with k.frame((px,pn,z),a):
   for level in range(3):window_bay(k,name+' bay '+str(j)+' floor '+str(level),(0,0,level*floor_h),chord,floor_h,2.0,4.6,1.4)
   k.box(name+' engaged corner shaft',(-chord/2,0,h/2),(.5,.95,h),'trim',.08,True)
 for zz in[.35,floor_h,2*floor_h,h-.4]:
  k.lathe(name+' octagonal moulded stringcourse',(x,n,z+zz),[(r*1.035,0),(r*1.08,.12),(r*1.08,.3),(r*1.015,.48)],'trim',8)
 for j in range(8):
  a=j/8*TAU;k.lathe(name+' corner pinnacle '+str(j),(x+(r+.28)*math.sin(a),n-(r+.28)*math.cos(a),z+h-.1),[(.22,0),(.22,.4),(.13,.65),(0,1.8)],'trim',8)
 roof_spire(k,name+' roof',(x,n,z+h),r+1.0,spire)

def clock(k,p,r=2.5):
 x,n,z=p;k.disc('Gate real inset clock face',p,r,'wood_dark');k.torus('Gate clock outer cast bronze moulding',p,r+.13,.16,'bronze',segments=64,sides=10);k.torus('Gate clock inner beaded frame',(x,n-.04,z),r-.18,.04,'trim',segments=64,sides=6)
 for i in range(60):
  a=i/60*TAU;ra=r*(.80 if i%5==0 else .88);rb=r*.94;k.tube('Gate clock calibrated minute mark',[(x+ra*math.sin(a),n-.08,z+ra*math.cos(a)),(x+rb*math.sin(a),n-.08,z+rb*math.cos(a))],.025 if i%5 else .05,'ivory',6)
 for a,l,w in[(-math.pi/3,r*.54,.08),(math.pi/3,r*.76,.055)]:k.rib('Gate clock forged hand',[(x,n-.12,z),(x+l*math.sin(a),n-.12,z+l*math.cos(a))],w,'bronze')
 k.glow('Night clock centre',(x,n-.19,z),'candlelight',.14)
 k.mode='night';k.torus('Night clock fine illuminated dial',(x,n-.05,z),r+.29,.035,'candlelight',segments=64,sides=6);k.mode='shared'

def gate(k):
 k.group='arrival-gate';z=4;n=-18
 arch_spandrel(k,'Grand gate fourteen metre public passage',(0,n,z),14,12,14,21,'stone_dark',.75)
 # Open 14m main passage: no platform, central sculpture or whole-gate AABB.
 for side in[-1,1]:
  x=side*11.8
  for front in[-1,1]:
   face_n=n+front*7
   with k.frame((x,face_n,z),0 if front==-1 else math.pi):
    for level in range(2):window_bay(k,'Gate actual hollow side gallery',(0,0,level*10.5),8.4,10.5,3.1,5.4,2.0)
   for zz in[1.0,8.2,17.8,20.8]:k.box('Gate facade projecting stone cornice',(x,face_n,z+zz),(8.6,.45,.28),'trim',.04)
  for wall_side in[-1,1]:k.box('Gate side gallery real return wall',(x+wall_side*4.2,n,z+10.5),(.6,14,21),'stone',.04,True)
  tower(k,'West gate tower'if side<0 else'East gate tower',(side*22,n,z),5.7,25.0,13.7)
  # Buttress webs, real rear/front profiles and roof struts tie the portal to towers.
  for front in[-1,1]:
   pts=[(side*7.6,n+front*7.0,z+20.8),(side*12.4,n+front*5.2,z+22.0),(side*17.9,n+front*3.4,z+23.2)]
   k.rib('Gate flying buttress upper rib',pts,.26,'trim');k.rib('Gate flying buttress lower rib',[(x,y,h-1.4)for x,y,h in pts],.16,'stone')
   for a,b in zip(pts,pts[1:]):
    delta=Vector(b)-Vector(a);sideways=Vector((-delta.y,delta.x,0)).normalized()*.20
    vertices=[list(Vector(p)+sideways*sign+Vector((0,0,dh)))for dh in[-1.4,0]for p,sign in[(a,-1),(b,-1),(b,1),(a,1)]]
    k.mesh('Gate flying buttress continuous load-bearing stone web',vertices,BOX_FACES,'stone',bevel=.025,solid=True)
  for front in[-1,1]:k.column('Gate engaged entrance fluted column',(side*8.7,n+front*7.55,z),11.8,.52)
 for yy in[-6,-2,2,6]:
  k.tube('Portal actual ribbed vault',[(7.06*math.sin(a/28*math.pi-math.pi/2),n+yy,z+6.72+5.3*math.sin(a/28*math.pi)**.8)for a in range(29)],.12,'bronze',8)
 for front in[-1,1]:
  face=n+front*7.28
  for zz in[13.9,20.9,22.0]:k.box('Gate bridge continuous carved cornice',(0,face,z+zz),(28,.62,.28),'trim',.045)
  for x in range(-12,13,2):k.lathe('Gate bridge parapet pinnacle',(x,face,z+22.15),[(.20,0),(.24,.18),(.12,.38),(0,1.0)],'trim',8)
 k.roof('Central gate great gable',(0,n,z+22.0),28.6,14.9,5.0)
 for side in[-1,1]:gable_oculus(k,'Gate actual masonry gable and rose',(0,n+side*7.25,z+22),28.6,5.0,.45,1.3)
 clock(k,(0,n-7.7,z+17.2),2.5)
 k.plaque('Grand gate park name','ECLIPSE PARK',(0,n-7.8,z+12.9),13.1,1.35,.8)
 for side in[-1,1]:
  for yy in[-5,5]:
   x=side*7.42;k.box('Portal brass bracket',(x,n+yy,z+5.1),(.14,.6,.4),'bronze',.04)
   k.glow('Portal warm lamp',(x-side*.12,n+yy-.31,z+5.05),'candlelight',.2)
  k.light('portal-'+str(side),(side*6.5,n,z+6),candela=28,range=14)
  k.light('gate-low-architectural-wash-'+str(side),(side*16,-32,7.1),color='#a4bfff',candela=200,range=32)
  k.lathe('Gate physical low uplight housing',(side*16,-32,4.1),[(.42,0),(.42,.15),(.32,.25),(.32,.42)],'bronze',24)
 k.marker('grand-arrival-spawn',tuple(PLAN['gate']['spawn']['native']),'arrival',3)
 k.marker('grand-gate-photo',(0,-48,4),'photo',4)
 k.paths.append({'id':'grand-gate-main-passage','nativePoints':[PLAN['gate']['spawn']['native'],[0,-18,4.015],[0,0,4.015]],'clearWidth':14,'clearHeight':12})

def planter(k,p,size=(6,3),name='Forecourt planter'):
 x,n,z=p;w,d=size;k.box(name+' low stone plinth',(x,n,z+.22),(w,d,.44),'stone_dark',.08,True);k.box(name+' soil bed',(x,n,z+.46),(w-.38,d-.38,.09),'soil',.02)
 for sign in[-1,1]:k.box(name+' returned rim',(x+sign*(w-.14)/2,n,z+.46),(.2,d,.18),'trim',.04)
 for sign in[-1,1]:k.box(name+' returned rim',(x,n+sign*(d-.14)/2,z+.46),(w,.2,.18),'trim',.04)
 for j in range(5):
  px=x+(j-2)*w/6
  k.lathe(name+' topiary trunk',(px,n,z+.5),[(.07,0),(.05,.9)],'bark',8)
  for h,r in[(.55,.6),(1.0,.5),(1.4,.29)]:k.lathe(name+' clipped evergreen tier',(px,n,z+h),[(0,0),(r,.08),(r*.75,.35),(.03,.65)],'leaf_green',12)

def forecourt(k):
 k.group='arrival-forecourt';k.deck('Outer forecourt authored paving',(0,-43,4.015),85,61,'paving',.16)
 # Inlaid bands guide the visitor; all raised pieces stay outside the 14m axis.
 for x in[-8,8]:k.box('Forecourt inlaid bronze route border',(x,-42,4.025),(.10,60,.018),'bronze',.005)
 for sign in[-1,1]:
  for yy in[-57,-42]:planter(k,(sign*24,yy,4),(10,4),'Arrival evergreen island')
  for yy in[-66,-52,-37,-10]:
   x=sign*41;k.column('Low forecourt enclosure pier',(x,yy,4),1.25,.42)
  for aa,bb in[(-66,-52),(-52,-37),(-37,-10)]:
   x=sign*41;k.tube('Forecourt low bronze balustrade',[(x,aa,5.0),(x,bb,5.0)],.065,'bronze',8)
   for yy in range(aa+1,bb,2):k.tube('Forecourt enclosure slender picket',[(x,yy,4.12),(x,yy,5.05)],.035,'iron',6)
  k.light('arrival-court-'+str(sign),(sign*11,-48,7.0),candela=25,range=18)

def wardrobe(k):
 k.group='arrival-wardrobe'
 with k.frame((-44,-30,4)):
  k.deck('Wardrobe public interior floor',(0,0,.025),18,14,'paving',.22)
  k.deck('Wardrobe entrance porch',(1,-8.4,.025),21,3.1,'paving',.22)
  k.box('Wardrobe back structural wall',(0,7,3.6),(18,.7,7.2),'stone',.05,True)
  for side in[-1,1]:k.box('Wardrobe side structural wall',(side*9,0,3.6),(.7,14,7.2),'stone',.05,True)
  # Door at native X=-39, with two real recessed display windows on its left.
  window_bay(k,'Atelier open public door',(5,-7,0),7.8,7.2,3.2,5.5,0,True)
  for x in[-6.3,-1.6]:window_bay(k,'Atelier costume display',(x,-7,0),4.7,7.2,3.0,4.1,1.0)
  for front in[-1,1]:
   for h in[.45,6.6,7.25]:k.box('Atelier masonry fascia',(0,front*7.4,h),(19.2,.4,.26),'trim',.04)
  k.roof('Atelier deep slate gable',(0,0,7.3),20.2,15.3,4.4)
  for side in[-1,1]:gable_oculus(k,'Atelier real gable rose opening',(0,side*7.2,7.3),20.2,4.4,.38,.9)
  k.box('Atelier narrow structural mullion between display and door',(.93,-7,3.6),(.4,.7,7.2),'trim',.04,True)
  k.plaque('Wardrobe name','COSTUME ATELIER',(-1,-7.7,6.1),12.2,.9,.50)
  k.plaque('Wardrobe honest future-use notice','PREVIEW - OPENING SOON',(5,-8.0,2.0),4.1,.8,.23)
  for x in[-6,-2]:
   k.box('Wardrobe display oak riser',(x,-4,.24),(2.7,2,.48),'wood',.08)
   k.lathe('Wardrobe costume stand',(x,-4,.48),[(.5,0),(.5,.12),(.07,.18),(.07,1.9)],'bronze',16)
   # Physical draped capes, not placeholder characters or a claimed changing UI.
   verts=[];faces=[]
   for h,r in[(2.45,.45),(2.1,.7),(.7,1.12)]:
    for j in range(19):a=math.pi*.18+j/18*math.pi*1.64;rr=r*(1+.06*math.cos(j/18*math.pi*12));verts.append((x+rr*math.sin(a),-4+rr*math.cos(a),h))
   for i in range(2):
    for j in range(18):a=i*19+j;faces.append((a,a+1,a+20,a+19))
   o=k.mesh('Atelier actual draped masquerade cape',verts,faces,'cloth',True);mod=o.modifiers.new('Tangible hem thickness','SOLIDIFY');mod.thickness=.018
  for x in[-6,-2,2,6]:
   k.box('Wardrobe carved wall alcove backing',(x,6.48,3.2),(3.2,.15,4.8),'wood_dark',.05)
   k.arch('Wardrobe alcove arch',(x,6.3,.7),2.7,5,.18,'trim',.14,20,False)
  for x in[-5,5]:k.light('atelier-'+str(x),(x,-5,5.1),candela=22,range=12)
 k.marker('wardrobe-npc',(-36,-40,4),'npc',2.4)
 k.marker('wardrobe-door',(-39,-38.2,4.025),'entrance',2)
 k.paths.append({'id':'wardrobe-public-door','nativePoints':[[-39,-42,4.025],[-39,-37,4.025],[-39,-31,4.025]],'clearWidth':3.2,'clearHeight':5.5})

def ramp(k,name,start,end,width):
 x,n,z=start;xx,nn,zz=end;dx,dn=xx-x,nn-n;length=math.hypot(dx,dn);across=Vector((-dn/length*width/2,dx/length*width/2,0));a=Vector(start);b=Vector(end)
 top=[a-across,a+across,b+across,b-across];bottom=[v-Vector((0,0,.24))for v in top]
 k.mesh(name,[list(v)for v in bottom+top],BOX_FACES,'paving',bevel=.018)
 k.surfaces.append({'id':name,'kind':'walkable-polygon','nativeVertices':[list(v)for v in top],'gameVertices':[[v.x,v.z,-v.y]for v in top],'grade':abs(zz-z)/length})
 for side in[-1,1]:
  pts=[]
  for i in range(13):
   p=a.lerp(b,i/12)+across*side;k.tube(name+' supporting rail post',[p,p+Vector((0,0,1.05))],.045,'bronze',8);pts.append(p+Vector((0,0,1.05)))
  k.tube(name+' continuous handrail',pts,.065,'bronze',8)
  # A narrow barrier at the real sides, not an AABB over the sloping path.
  for p,q in zip(pts,pts[1:]):k.record_solid(name+' side rail',[v+Vector((sx*.06,sy*.06,h))for v in[p,q]for sx in[-1,1]for sy in[-1,1]for h in[-1.0,.05]])

def arc_strip(k,name,c,outer,inner,height,thickness=.35,steps=48,mat='paving'):
 x,n=c
 for i in range(steps):
  a=i/steps*math.pi;b=(i+1)/steps*math.pi
  top=[(x+inner[0]*math.cos(a),n+inner[1]*math.sin(a),height),(x+outer[0]*math.cos(a),n+outer[1]*math.sin(a),height),(x+outer[0]*math.cos(b),n+outer[1]*math.sin(b),height),(x+inner[0]*math.cos(b),n+inner[1]*math.sin(b),height)]
  k.mesh(name+' authored curved stone bay '+str(i),[(x,n,z-thickness)for x,n,z in top]+top,BOX_FACES,mat,bevel=.015)
  k.surfaces.append({'id':name+'-'+str(i),'kind':'walkable-polygon','nativeVertices':[list(v)for v in top],'gameVertices':[[v[0],v[2],-v[1]]for v in top]})

def lake(k):
 k.group='arrival-lake';cx=-25;front=233.5;floor=6
 # The lake remains actual water beneath the open theatre. No retaining box.
 arc_strip(k,'Lake public semicircular ambulatory',(cx,front),(28,18),(23,14.5),floor)
 for level in range(2):arc_strip(k,'Lake curved spectator tier '+str(level),(cx,front),(22.5-level*1.5,14.1-level*1.0),(21.0-level*1.5,13.1-level*1.0),floor+.35*(level+1),.24,48,'stone')
 for pile in PLAN['lake']['piles']:
  x,n,_=pile['native'];base=pile['bottom'];h=pile['top']-base
  k.lathe('Lake actual terrain-founded slender pile',(x,n,base),[(.70,0),(.70,.4),(.48,.65),(.48,h-.35),(.72,h-.16),(.72,h)],'stone_dark',16,True)
  k.torus('Lake pile corrosion collar',(x,n,5.35),.54,.07,'bronze',axis='Z',segments=24,sides=6)
 for definition in PLAN['lake']['ramps']:ramp(k,'Lake accessible side ramp '+str(definition['start'][0]),definition['start'],definition['end'],definition['width'])
 # End landings receive both approaches without moving the existing sofa.
 for side in[-1,1]:
  k.deck('Lake side ramp landing',(cx+side*24,234.0,floor),6,4.6,'paving',.35)
  # These short graded links reach the upper stepped seating without jumping.
  ramp(k,'Lake seating graded link '+str(side),(cx+side*24,234.5,6),(cx+side*20,239.5,6.7),2.0)
 positions=[]
 for i in range(9):
  a=math.radians(8+i*20.5);p=Vector((cx+25.4*math.cos(a),front+16.4*math.sin(a),floor));positions.append(p)
  k.column('Lake colonnade fluted bearing column '+str(i),p,8.0,.44)
  k.lathe('Lake column integral pedestal',(p.x,p.y,floor),[(.7,0),(.7,.2),(.52,.36),(.52,.7)],'stone',16,True)
 for i,(p,q)in enumerate(zip(positions,positions[1:])):
  mid=(p+q)/2;delta=q-p;angle=math.atan2(delta.y,delta.x);length=math.hypot(delta.x,delta.y)
  with k.frame(mid,angle):k.arch('Lake open arcaded gallery '+str(i),(0,0,0),length-1.0,7.55,.6,'trim',.28,20,True)
 # Curved standing-seam canopy, not a repeated castle silhouette.
 for i in range(48):
  a=i/48*math.pi;b=(i+1)/48*math.pi
  for radii,heights in[([(29.0,18.8),(25.4,16.4)],[13.85,15.25]),([(25.4,16.4),(22.4,13.9)],[15.25,13.85])]:
   (rx,rn),(sx,sn)=radii;h0,h1=heights;verts=[(cx+rx*math.cos(a),front+rn*math.sin(a),h0),(cx+sx*math.cos(a),front+sn*math.sin(a),h1),(cx+sx*math.cos(b),front+sn*math.sin(b),h1),(cx+rx*math.cos(b),front+rn*math.sin(b),h0)]
   k.mesh('Lake curved canopy slate panel',[(x,n,z-.20)for x,n,z in verts]+verts,BOX_FACES,'slate',bevel=.015)
  if i%2==0:k.rib('Lake canopy standing seam',[(cx+r*math.cos(a),front+rn*math.sin(a),h+.05)for r,rn,h in[(29,18.8,13.85),(25.4,16.4,15.25),(22.4,13.9,13.85)]],.04,'bronze')
 for radius,nradius,h in[(29.1,18.9,13.8),(22.3,13.8,13.8),(25.4,16.4,15.35)]:k.tube('Lake continuous curved crown cornice',[(cx+radius*math.cos(i/64*math.pi),front+nradius*math.sin(i/64*math.pi),h)for i in range(65)],.17,'bronze',8)
 # The astronomical crown is structurally carried by the rear arcade frame.
 arch_spandrel(k,'Lake lunar proscenium load-bearing arch',(cx,248,6),16,9.8,1.2,10.2,'stone_dark',.55)
 k.box('Lake astrolabe structural crosshead',(cx,248,16.35),(21,1.7,.6),'trim',.06,True)
 for side in[-1,1]:
  k.column('Lake crown coupled outer pilaster',(cx+side*9.1,248,6),10.4,.55)
  k.rib('Lake crown braced structural scroll',[(cx+side*10.3,248,16.6),(cx+side*10.0,248,19.0),(cx+side*8.6,248,22.1)],.2,'bronze')
 centre=(cx,247.7,25.5)
 for r,t,mat in[(9.25,.22,'bronze'),(8.65,.12,'trim'),(8.25,.08,'bronze')]:k.torus('Lake great celestial crown architectural rim',centre,r,t,mat,segments=96,sides=10)
 for i in range(72):
  a=i/72*TAU;r0=8.67 if i%6 else 8.35;r1=9.22
  k.tube('Lake crown engraved ephemeris division',[(cx+r0*math.sin(a),247.44,25.5+r0*math.cos(a)),(cx+r1*math.sin(a),247.44,25.5+r1*math.cos(a))],.035 if i%6 else .07,'bronze',6)
 for i in range(12):
  a=i/12*TAU;px=cx+7.55*math.sin(a);h=25.5+7.55*math.cos(a);k.disc('Lake crown moon phase enamel medallion',(px,247.65,h),.42,'stone_dark',32);k.torus('Lake crown phase medal rim',(px,247.6,h),.45,.045,'bronze',segments=32,sides=6)
  # Each changing lunar phase is physically split into light/dark enamel sectors.
  v=[(px,247.57,h)]+[(px+.36*math.sin(j/24*TAU),247.57,h+.36*math.cos(j/24*TAU))for j in range(25)]
  lit_segments=min(24,max(1,round((1+math.cos(i/12*TAU))*12)))
  k.mesh('Lake crown actual enamel lunar phase',v,[(0,j+1,j+2)for j in range(lit_segments)],'ivory')
  k.rib('Lake crown physically mounted phase medal',[(cx+7.95*math.sin(a),247.65,25.5+7.95*math.cos(a)),(cx+8.3*math.sin(a),247.65,25.5+8.3*math.cos(a))],.035,'bronze')
  k.mode='night';k.torus('Lake night mounted moon-phase medal rim',(px,247.53,h),.42,.025,'moonlight',segments=32,sides=6);k.mode='shared'
 # A tangible globe is carried by the armillary cradle, not a blank black disc.
 lunar_globe(k,(cx,247.7,25.5),3.0)
 k.torus('Lake astrolabe centre armillary',(cx,247.5,25.5),3.15,.10,'bronze',segments=64,sides=8)
 for side in[-1,1]:k.rib('Lake astrolabe visible suspension',[(cx+side*3.2,247.55,25.5),(cx+side*4.6,247.6,22.2),(cx+side*7.8,248,16.6)],.09,'bronze')
 k.mode='night';k.torus('Lake night delicate moon crown inlay',(cx,247.48,25.5),9.05,.035,'moonlight',segments=96,sides=6);k.mode='shared'
 k.plaque('Lake theatre name','LUNAR OBSERVATORY',(cx,246.95,16.7),11.4,1.0,.54)
 # Slender perimeter railing follows the real deck, leaving both ramp entries open.
 for i in range(49):
  a=i/48*math.pi;p=(cx+27.6*math.cos(a),front+17.7*math.sin(a),floor)
  k.tube('Lake outside gallery baluster',[p,(p[0],p[1],7.05)],.035,'bronze',6)
 k.tube('Lake curved continuous handrail',[(cx+27.6*math.cos(i/64*math.pi),front+17.7*math.sin(i/64*math.pi),7.05)for i in range(65)],.065,'bronze',8)
 for side in[-1,1]:
  angle=math.radians(49 if side>0 else 131);px=cx+25.4*math.cos(angle);pn=front+16.4*math.sin(angle)
  k.light('lake-arcade-'+str(side),(px,pn-.42,12.5),color='#b2d5ff',candela=45,range=17)
  k.light('lake-rear-architectural-wash-'+str(side),(cx+side*11,247,6.55),color='#a6c9ff',candela=120,range=23)
  k.lathe('Lake physical low uplight housing',(cx+side*11,247,6),[(.28,0),(.28,.12),(.20,.24)],'bronze',20)
  k.box('Lake wall lantern fixed bracket',(px,pn-.24,12.5),(.15,.5,.18),'bronze',.025)
  k.box('Lake tangible column lantern body',(px,pn-.48,12.5),(.42,.20,.62),'bronze',.04)
  k.glow('Lake night column lantern lens',(px,pn-.59,12.5),'moonlight',.13)
 k.marker('lake-observatory-arrival',(-48,215,4),'arrival',2)
 k.marker('lake-observatory-view',(cx,249.2,6),'viewpoint',2)
 k.paths.append({'id':'lake-central-water-clearance','nativePoints':[[cx,230,0],[cx,253,0]],'clearWidth':14,'clearHeight':5.65,'kind':'water-under-architecture'})

def build():
 OUT.mkdir(parents=True,exist_ok=True);staging=OUT/'staging';staging.mkdir(exist_ok=True)
 frozen_paths=['assets/production/world-v1/master/world-v1-lighting-r4.blend','assets/production/world-v1/regions/common/editable.blend','assets/production/world-v1/seasonal/editable.blend','assets/world-v1/user-photo-sofa.glb','assets/world-v1/user-photo-figure.glb']
 frozen_paths.append('assets/production/world-v1/festival/editable.blend')
 frozen={file:sha(ROOT/file)for file in frozen_paths};k=ArrivalKit();prepare_materials(k);records=[]
 for id,fn in[('gate',gate),('forecourt',forecourt),('wardrobe',wardrobe),('lake',lake)]:
  first=len(k.objects);fn(k)
  if id=='gate':decorate_gate(k)
  elif id=='forecourt':decorate_forecourt(k)
  elif id=='lake':decorate_lake(k)
  bpy.context.view_layer.update();objects=k.objects[first:];points=[o.matrix_world@Vector(v)for o in objects for v in o.bound_box]
  records.append({'id':id,'sourceObjects':len(objects),'nativeBounds':{axis+end:func(p[i]for p in points)for i,axis in enumerate(['X','N','H'])for end,func in[('Min',min),('Max',max)]},'status':'Blender authored draft; visual and runtime acceptance pending'});print('ARRIVAL_AUTHORED',id,len(objects),flush=True)
 bpy.context.view_layer.update()
 for o in k.objects:
  matrix=o.matrix_world.copy();o.parent=k.roots[o['arrivalMode']];o.matrix_parent_inverse=Matrix.Identity(4);o.matrix_world=matrix
 for image in bpy.data.images:
  if image.source=='FILE':image.pack()
 source=OUT/'editable.blend'
 if source.exists():
  old=sha(source);previous=OUT/'report.json'
  if not previous.exists()or read(previous).get('sourceSha256')!=old:raise RuntimeError('Preserve manually edited source before rebuilding')
  history=OUT/'history';history.mkdir(exist_ok=True);archive=history/(old+'-editable.blend')
  if not archive.exists():shutil.copy2(source,archive)
  previous_report=read(previous)
  if previous_report.get('rendered'):
   capture_archive=history/old;capture_archive.mkdir(exist_ok=True)
   if not(capture_archive/'report.json').exists():shutil.copy2(previous,capture_archive/'report.json')
   for row in previous_report['rendered']:
    capture=ROOT/row['path'];assert capture.is_relative_to(OUT)and sha(capture)==row['sha256'];saved=capture_archive/capture.name
    if not saved.exists():shutil.copy2(capture,saved)
 bpy.ops.wm.save_as_mainfile(filepath=str(source));source_sha=sha(source)
 texture_report=runtime_textures(k.objects,OUT/'runtime-textures');deps=bpy.context.evaluated_depsgraph_get();buckets={}
 for o in k.objects:
  data=bpy.data.meshes.new_from_object(o.evaluated_get(deps),depsgraph=deps);data.transform(o.matrix_world);centre=sum((v.co for v in data.vertices),Vector())/max(1,len(data.vertices))
  for slot,material in enumerate(data.materials):
   if not material or not any(face.material_index==slot for face in data.polygons):continue
   part=data
   if len(data.materials)>1:
    bm=bmesh.new();bm.from_mesh(data);bmesh.ops.delete(bm,geom=[face for face in bm.faces if face.material_index!=slot],context='FACES');part=bpy.data.meshes.new('Material partition of authored multimat prop');bm.to_mesh(part);bm.free();part.materials.append(material)
    for face in part.polygons:face.material_index=0
   key=(o['arrivalGroup'],o['arrivalMode'],material.name,math.floor(centre.x/32),math.floor(centre.y/32),o.get('runtime_camera_occluder',True));buckets.setdefault(key,[]).append(part)
 collection=bpy.data.collections.new('RUNTIME_ARRIVAL_BATCHES');bpy.context.scene.collection.children.link(collection);selection=list(k.roots.values());triangles=0
 for idx,(key,parts)in enumerate(buckets.items()):
  bm=bmesh.new();data=bpy.data.meshes.new('Arrival spatial material batch')
  for part in parts:bm.from_mesh(part)
  bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(bpy.data.materials[key[2]])
  for polygon in data.polygons:polygon.material_index=0
  data.calc_loop_triangles();triangles+=len(data.loop_triangles);o=bpy.data.objects.new('ARRIVAL_'+key[0]+'_'+key[1]+'_'+str(idx),data);collection.objects.link(o);o.parent=k.roots[key[1]];o['arrivalGroup']=key[0];o['arrivalMode']=key[1];o['runtime_camera_occluder']=key[5];o['authoring']='Blender';o['visual_approval']='under-review';selection.append(o)
 bpy.ops.object.select_all(action='DESELECT')
 for o in selection:o.select_set(True)
 target=staging/'arrival-landmarks.glb';bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False,export_cameras=False,export_lights=False)
 layout={'schemaVersion':1,'id':'arrival-landmarks','status':'authored-exported draft; root integration and visual approval pending','userApproved':False,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'runtime':'assets/world-v1/arrival-landmarks.glb','runtimeSha256':sha(target),'coordinates':'Absolute X,N,H authored in Blender; glTF export converts to X,H,-N once','sharedNodes':[k.roots['shared'].name],'nightNodes':[k.roots['night'].name],'dayNodes':[k.roots['day'].name],'landmarks':records,'colliders':k.solids,'walkSurfaces':k.surfaces,'lightMarkers':k.lights,'markers':k.markers,'authoredPaths':k.paths,'arrival':PLAN['gate']['spawn'],'wardrobe':PLAN['wardrobe'],'lake':PLAN['lake'],'sharedTerrainSha256':PLAN['terrain']['sha256'],'sharedSurfaceRulesSha256':PLAN['terrain']['rulesSha256'],'sourceCredits':PLAN['sourceCredits']}
 write(OUT/'layout.json',layout);write(staging/'layout.json',layout)
 assert all(sha(ROOT/file)==value for file,value in frozen.items()),'An old source or original photo asset changed'
 report={'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'source':layout['source'],'sourceSha256':source_sha,'stagedRuntime':target.relative_to(ROOT).as_posix(),'runtimeSha256':layout['runtimeSha256'],'runtimeBytes':target.stat().st_size,'sourceMeshObjects':len(k.objects),'runtimeBatches':len(buckets),'runtimeTriangles':triangles,'colliders':len(k.solids),'walkSurfaces':len(k.surfaces),'lightMarkers':len(k.lights),'landmarks':records,'textures':texture_report,'frozenSources':frozen,'frozenSourcesUnchanged':True,'rendered':[],'runtimeIntegrated':False,'visualApproval':False,'sourceMetadataPreserved':True,'limitations':['Independent architecture component; seven regional landmark buildings remain separate work.','All original photo models and destinations preserved.','Runtime placement, camera and collision checks follow root integration; Blender renders are not game screenshots.']}
 write(OUT/'report.json',report);print('ARRIVAL_EXPORT_READY',json.dumps({'source':source_sha,'runtime':layout['runtimeSha256'],'bytes':report['runtimeBytes'],'batches':len(buckets),'triangles':triangles,'stagingOnly':True}),flush=True)

def render():
 source=OUT/'editable.blend';report=read(OUT/'report.json');assert sha(source)==report['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(source));scene=bpy.context.scene
 # Append only the existing context; never save/export it
 # into the independent arrival component or claim it is a whole-game capture.
 with bpy.data.libraries.load(str(ROOT/'assets/production/world-v1/terrain/editable-visual-v2.blend'),link=False)as(src,dst):dst.collections=[n for n in src.collections if n.startswith('WORLD_V1_TERRAIN_')]
 for col in dst.collections:scene.collection.children.link(col)
 context_files=['assets/world-v1/regions/common.glb','assets/world-v1/rides/ferris.glb','assets/world-v1/rides/carousel.glb','assets/world-v1/regions/sky.glb']
 for file in context_files:bpy.ops.import_scene.gltf(filepath=str(ROOT/file))
 context_hashes={file:sha(ROOT/file)for file in context_files};context_hashes['assets/production/world-v1/terrain/editable-visual-v2.blend']=sha(ROOT/'assets/production/world-v1/terrain/editable-visual-v2.blend')
 scene.render.engine='CYCLES';scene.cycles.samples=args.samples;scene.cycles.use_denoising=True;scene.render.resolution_x=1280;scene.render.resolution_y=720;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG'
 if args.gpu:
  preferences=bpy.context.preferences.addons['cycles'].preferences;preferences.compute_device_type='OPTIX';preferences.get_devices()
  for device in preferences.devices:device.use=device.type!='CPU'
  scene.cycles.device='GPU'
 scene.world=bpy.data.worlds.new('Arrival architectural review sky');scene.world.use_nodes=True;background=scene.world.node_tree.nodes.get('Background');scene.view_settings.view_transform='AgX'
 data=bpy.data.lights.new('Arrival review sunlight','SUN');sun=bpy.data.objects.new(data.name,data);scene.collection.objects.link(sun);sun.rotation_euler=(.45,-.4,-.5);data.angle=.07
 data=bpy.data.cameras.new('Arrival architectural review camera');camera=bpy.data.objects.new(data.name,data);scene.collection.objects.link(camera);scene.camera=camera;data.clip_end=2000
 fill_data=bpy.data.lights.new('Arrival review moon fill','AREA');fill=bpy.data.objects.new(fill_data.name,fill_data);scene.collection.objects.link(fill);fill_data.size=35;fill_data.color=(.42,.60,1)
 views={'gate':((8,-112,18),(0,-25,16),28),'gate-close':((-13,-41,8),(-3,-18,13.3),30),'wardrobe':((-28,-58,11),(-44,-30,8),38),'lake':((-25,191,9),(-25,242,19),28),'lake-close':((-59,222,10),(-38,245,12),35)}
 selected=args.views.split(',');report['rendered']=[row for row in report.get('rendered',[])if row['view']not in selected]
 for view in selected:
  p,target,lens=views[view];camera.location=p;camera.rotation_euler=(Vector(target)-camera.location).to_track_quat('-Z','Y').to_euler();data.lens=lens;fill.location=(p[0]+12,p[1]+5,p[2]+18);fill.rotation_euler=(Vector(target)-fill.location).to_track_quat('-Z','Y').to_euler()
  for mode in['day','night']:
   night=mode=='night'
   for o in bpy.data.objects:
    if o.get('arrivalMode')in['day','night']:o.hide_render=o['arrivalMode']!=mode
    if o.type=='LIGHT'and o.get('arrivalNightLight'):o.data.energy=o['nightEnergy']if night else 0
   background.inputs['Color'].default_value=(.025,.04,.09,1)if night else(.38,.48,.62,1);background.inputs['Strength'].default_value=.32 if night else .65;sun.data.energy=.18 if night else 2.2;sun.data.color=(.44,.58,1)if night else(1,.84,.68);fill_data.energy=850 if night else 0
   destination=OUT/(view+'-'+mode+'.png');scene.render.filepath=str(destination);bpy.ops.render.render(write_still=True);report['rendered'].append({'view':view,'mode':mode,'path':destination.relative_to(ROOT).as_posix(),'sha256':sha(destination),'width':1280,'height':720,'actualBlenderRender':True,'captureSourceSha256':report['sourceSha256'],'context':'Existing common, Ferris/carousel, distant sky and authored terrain temporarily imported for context only; not a full-world game screenshot','contextSources':context_hashes});write(OUT/'report.json',report)
 print('ARRIVAL_RENDERED',len(report['rendered']),flush=True)

if not args.render_only:build()
if args.render or args.render_only:render()
