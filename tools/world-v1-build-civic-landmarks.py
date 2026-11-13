"""Three independent civic landmarks, native X,N,H; staged exports only.

The original regional scenes, materials, terrain and running snapshots are
read-only. Never call RegionKit.__init__ or its runtime-writing finish().
"""
from pathlib import Path
import argparse,ast,bpy,bmesh,datetime,hashlib,json,math,shutil,sys
from mathutils import Matrix,Vector
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'))
from world_v1_region_kit import RegionKit,C,REFERENCE,BOX_FACES
from world_v1_common_support import runtime_textures
OUT=ROOT/'assets/production/world-v1/regional-landmarks-civic';TAU=math.tau
P=argparse.ArgumentParser();P.add_argument('--ids',default='ocean,academy,ancient');P.add_argument('--render-only',action='store_true');P.add_argument('--render',action='store_true');P.add_argument('--gpu',action='store_true');P.add_argument('--samples',type=int,default=16);args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
read=lambda p:json.loads(Path(p).read_text(encoding='utf-8'))
def sha(p):
 with Path(p).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def write(p,data):Path(p).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
PLAN=read(OUT/'plan.json')
# Reuse the inspected structural helpers without importing the arrival script's
# CLI/build side effects. The exact helper file is recorded with each source.
HELPER=ROOT/'tools/world-v1-build-arrival-landmarks.py'
helper_text=HELPER.read_text(encoding='utf-8');HELPER_SOURCE_SHA=hashlib.sha256(helper_text.encode()).hexdigest()
# Coplanar spandrel subdivisions are not separate masonry joints.
helper_text=helper_text.replace('BOX_FACES,mat,bevel=.015,solid=True)','BOX_FACES,mat,bevel=0,solid=True)')
helper_text=helper_text.replace("BOX_FACES,'stone',bevel=.015,solid=True)","BOX_FACES,'stone',bevel=0,solid=True)")
HELPER_SHA=hashlib.sha256(helper_text.encode()).hexdigest()
helper_archive=OUT/'helpers'/('arrival-structural-'+HELPER_SHA+'.py');helper_archive.parent.mkdir(exist_ok=True)
if not helper_archive.exists():helper_archive.write_text(helper_text,encoding='utf-8')
tree=ast.parse(helper_text)
helper_names={'arch_spandrel','window_bay','roof_spire','gable_oculus','tower','clock'}
exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name in helper_names],type_ignores=[]),str(HELPER),'exec'))

class CivicKit(RegionKit):
 def __init__(self,site):
  bpy.ops.wm.read_factory_settings(use_empty=True)
  self.id=site['id'];self.site=site;self.out=OUT/self.id;self.out.mkdir(parents=True,exist_ok=True)
  self.origin=Vector(site['originNative']);self.frames=[Matrix.Rotation(site['yaw'],4,'Z')]
  self.col=C.reset('CIVIC_'+self.id.upper()+'_EDITABLE');self.active=self.col
  self.library=bpy.data.collections.new('CIVIC_'+self.id.upper()+'_LIBRARY');bpy.context.scene.collection.children.link(self.library);self.library.hide_render=True
  self.objects=[];self.solids=[];self.surfaces=[];self.markers=[];self.lights=[];self.features=[];self.reused=[];self.paths=[];self.mode='shared';self.group='civic-'+self.id
  self.mat=C.make_materials(prefer_baked=True)
  self.mat['redwood']=self.tint('civic-redwood','wood',(.70,.24,.18));self.mat['teal_metal']=self.tint('civic-patina','bronze',(.24,.52,.48))
  self.mat['shell']=self.tint('civic-nacre','stone',(.67,.83,.78));self.mat['blue_stone']=self.tint('civic-blue-stone','stone',(.64,.72,.88))
  self.mat['paper']=C.pbr('CIVIC_fibrous_paper',(.70,.55,.31),.82)
  for key,color in [('candlelight',(1,.42,.10)),('moonlight',(.30,.56,1)),('sealight',(.17,.76,.66))]:self.mat[key]=C.pbr('CIVIC_NIGHT_'+self.id+'_'+key,color,.45,emission=1.8)
  self.roots={}
  for mode in ['shared','night']:
   o=bpy.data.objects.new('CIVIC_'+self.id.upper()+'_'+mode.upper()+'_ROOT',None);self.col.objects.link(o);o['civicMode']=mode;self.roots[mode]=o
 def mesh(self,*a,**kw):
  o=super().mesh(*a,**kw);o['civicMode']=self.mode;o['landmarkRegion']=self.id;o['runtime_camera_occluder']=bool(o.get('w1_occluder',True));return o
 def text(self,*a,**kw):
  o=super().text(*a,**kw);o['civicMode']=self.mode;o['landmarkRegion']=self.id;o['runtime_camera_occluder']=False;return o
 def rib(self,name,points,r=.12,mat='trim'):return self.tube(name,points,r,mat,10,any(x in name.lower()for x in ['bridge joined baluster','bridge curved handrail','canal open stone arch']))
 def disc(self,name,p,r,mat='wood_dark',steps=64):
  x,n,z=p;v=[(x,n,z)]+[(x+r*math.sin(i/steps*TAU),n,z+r*math.cos(i/steps*TAU))for i in range(steps)]
  return self.mesh(name,v,[(0,i+1,(i+1)%steps+1)for i in range(steps)],mat)
 def glow(self,name,p,color='candlelight',radius=.14):
  self.mode='night';self.disc(name,p,radius,color,24);self.mode='shared'
 def light(self,name,p,color='#efba7b',power=45,day=0,range=18):
  q=self.point(p);self.lights.append({'id':'civic-'+self.id+'-'+name,'native':list(q),'game':[q.x,q.z,-q.y],'color':color,'candela':power,'dayCandela':day,'range':range,'mode':'shared'if day else'night'})
  d=bpy.data.lights.new('CIVIC_REVIEW_'+name,'POINT');d.energy=power*4;d.color=tuple(int(color[i:i+2],16)/255 for i in[1,3,5]);d.shadow_soft_size=.55
  o=bpy.data.objects.new(d.name,d);self.col.objects.link(o);o.location=q;o['civicNightLight']=True;o['nightEnergy']=d.energy;o['dayEnergy']=day*4
 def plaque(self,name,text,p,w=7,h=1.2,size=.55):
  x,n,z=p;self.box(name+' physical back',p,(w,.18,h),'wood_dark',.05)
  for sign in[-1,1]:self.box(name+' bronze edging',(x,n-.12,z+sign*(h/2-.07)),(w-.10,.045,.065),'bronze',.01)
  self.text(name+' raised lettering',text,(x,n-.14,z-size*.35),size,'ivory')
 def footing(self,name,p,w,d,top=.06):
  if self.id=='ocean':thickness=.22
  else:
   depths=[]
   for x in[-w/2,0,w/2]:
    for n in[-d/2,0,d/2]:
     q=self.point((p[0]+x,p[1]+n,p[2]+top));h=self.ground_height(q.x-self.origin.x,q.y-self.origin.y)
     if h is not None:depths.append(q.z-self.origin.z-h+.25)
   thickness=max([.25]+depths)
  o=self.deck(name,(p[0],p[1],p[2]+top),w,d,'paving',thickness)
  self.record_solid(name+' grounded bearing volume',[v.co for v in o.data.vertices]);return o
 def lantern(self,name,p,mat='paper'):
  x,n,z=p;self.lathe(name+' turned ribbed body',p,[(.13,0),(.40,.13),(.50,.5),(.40,.88),(.13,1)],mat,24)
  for a in range(12):
   t=a/12*TAU;self.rib(name+' bamboo rib',[(x+.14*math.cos(t),n+.14*math.sin(t),z),(x+.50*math.cos(t),n+.50*math.sin(t),z+.5),(x+.14*math.cos(t),n+.14*math.sin(t),z+1)],.014,'wood_dark')
  for dz in[0,1]:self.lathe(name+' brass collar',(x,n,z+dz),[(.15,-.04),(.17,0),(.15,.07)],'bronze',16)
  self.rib(name+' suspension',[(x,n,z+1),(x,n,z+1.65)],.025,'iron')
  self.mode='night';self.lathe(name+' nighttime paper glow',(x,n,z+.12),[(.12,0),(.34,.35),(.12,.75)],'candlelight',20);self.mode='shared'
 def balcony(self,name,p,width,depth,mat='bronze'):
  x,n,z=p;self.deck(name+' slab',p,width,depth,'stone_dark',.25)
  for i in range(round(width/.55)+1):
   xx=x-width/2+width*i/round(width/.55);self.rib(name+' close-spaced baluster',[(xx,n-depth/2,z),(xx,n-depth/2,z+1.05)],.035,mat)
  self.rib(name+' continuous returned handrail',[(x-width/2,n+depth/2,z+1.05),(x-width/2,n-depth/2,z+1.05),(x+width/2,n-depth/2,z+1.05),(x+width/2,n+depth/2,z+1.05)],.07,mat)
 def market(self,name,p,marine=False):
  with self.frame(p):
   self.box(name+' carved counter',(0,0,1.0),(4.5,1.0,.22),'stone_dark'if marine else'wood',.07,True)
   for side in[-1,1]:self.box(name+' counter support',(side*1.9,0,.5),(.22,.85,1),'trim'if marine else'redwood',.03,True)
   for i in range(6):
    x=-1.7+i*.68
    if marine:
     self.lathe(name+' exhibition vessel',(x,0,1.15),[(.12,0),(.24,.2),(.19,.48),(.10,.65)],'bronze',16)
     self.lathe(name+' pearl',(x,0,1.82),[(0,0),(.14,.06),(.18,.18),(.14,.3),(0,.36)],'ivory',16)
    elif self.id=='academy':
     for pile in range(4):self.box(name+' tangible stacked admission ticket',(x,-.05+pile*.018,1.16+pile*.025),(.38,.49,.022),'ivory',.006)
     self.disc(name+' stamped admission seal',(x,-.31,1.22),.085,'bronze',16)
    else:
     self.lathe(name+' rolled paper scroll',(x,0,1.13),[(.12,0),(.12,.58)],'paper',20)
     for zz in[1.10,1.72]:self.lathe(name+' scroll real turned end-cap',(x,0,zz),[(.15,0),(.15,.06)],'wood_dark',16)
     self.rib(name+' scroll tied red cord',[(x-.13,-.02,1.40),(x+.13,-.02,1.40)],.025,'redwood')
   self.plaque(name+' shop sign','PEARL ATELIER'if marine else'TICKETS  /  LUGGAGE'if self.id=='academy'else'MOON PAPER SHOP',(0,.28,3.5),5.0,.9,.38)
 def visitor_board(self,name,p,title):
  """A physical park-directory object, with region-specific framing."""
  frame='teal_metal'if self.id=='ocean'else'redwood'if self.id=='ancient'else'iron'
  with self.frame(p):
   for x in[-1.6,1.6]:self.column(name+' joined directory support',(x,0,0),3.6,.12,frame)
   self.box(name+' thick directory cabinet',(0,0,2.15),(3.5,.22,2.3),'wood_dark',.06,True)
   self.box(name+' readable parchment inset',(0,-.14,2.15),(3.18,.035,1.95),'ivory',.018)
   self.text(name+' raised heading',title,(0,-.18,2.77),.25,frame)
   self.text(name+' lower directions','SHOPS  /  PHOTO  /  EXPLORE',(0,-.18,1.42),.14,frame)
   # Tangible visitor map motifs: shell court, rail junction or canal bridge.
   if self.id=='ocean':
    self.rib(name+' shell court map curve',[(-1.1+2.2*i/20,-.19,1.98+.43*math.sin(i/20*math.pi))for i in range(21)],.025,frame)
    for x in[-.8,-.4,0,.4,.8]:self.rib(name+' shell gallery map',[(x,-.19,1.88),(x,-.19,2.21)],.02,frame)
   elif self.id=='academy':
    for z in[1.86,2.14]:self.rib(name+' rail directory line',[(-1.25,-.19,z),(1.25,-.19,z)],.025,frame)
    for x in[-1,-.5,0,.5,1]:self.rib(name+' rail map sleeper',[(x,-.19,1.78),(x,-.19,2.22)],.02,frame)
   else:
    for x in[-.8,.8]:self.rib(name+' canal map',[(x,-.19,1.75),(x,-.19,2.38)],.035,frame)
    self.rib(name+' arch bridge directory',[(-1.12,-.19,2),(0,-.19,2.30),(1.12,-.19,2)],.035,frame)
 def visitor_bench(self,name,p,mat='wood'):
  with self.frame(p):
   for x in[-1.15,1.15]:self.box(name+' grounded foot',(x,0,.32),(.24,.68,.64),'stone_dark',.035,True)
   for n in[-.23,0,.23]:self.box(name+' separate seat plank',(0,n,.67),(2.8,.21,.13),mat,.025,True)
   for x in[-1.18,1.18]:self.rib(name+' joined back support',[(x,.28,.4),(x,.36,1.5)],.055,'bronze')
   for z in[1,1.26,1.5]:self.box(name+' horizontal back plank',(0,.36,z),(2.8,.13,.18),mat,.025)

def segment_path(k,name,world_points,width=6):
 """Real supported deck polygons; no invisible teleport between forecourts."""
 old=(k.origin,k.frames);k.origin=Vector();k.frames=[Matrix.Identity(4)]
 for seg,(a,b)in enumerate(zip(world_points,world_points[1:])):
  a,b=Vector(a),Vector(b);delta=b-a;horizontal=math.hypot(delta.x,delta.y);count=max(1,math.ceil(horizontal/3));side=Vector((-delta.y,delta.x,0)).normalized()*width/2
  for i in range(count):
   p=a.lerp(b,i/count);q=a.lerp(b,(i+1)/count);top=[p-side,p+side,q+side,q-side];v=top+[t-Vector((0,0,.22))for t in top]
   k.mesh(name+' supported paving segment',v,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],'paving',bevel=.015)
   k.surfaces.append({'id':name+' walk '+str(seg)+'-'+str(i),'kind':'walkable-polygon','nativeVertices':[list(v)for v in top],'gameVertices':[[v.x,v.z,-v.y]for v in top]})
   # Grounded retaining sides rather than a hovering ribbon over terrain.
   for sign in[-1,1]:
    edge=[p+side*sign,q+side*sign];bottom=[]
    for t in edge:
     h=RegionKit.ground_height(k,t.x,t.y);bottom.append(Vector((t.x,t.y,min(t.z-.22,h if h is not None else t.z-.5))))
    k.mesh(name+' actual retaining edge',edge+bottom,[(0,1,3,2)],'stone_dark')
  if seg%2==0:
   mid=(a+b)/2
   direction=side.normalized()
   for sign in[-1,1]:
    post=mid+side*sign;lamp=post+direction*sign*.55
    k.lathe(name+' grounded lantern post',post,[(.20,0),(.22,.18),(.10,.38),(.075,4.05)],'iron',12,True)
    k.rib(name+' attached lantern crook',[(post.x,post.y,post.z+4.05),(lamp.x,lamp.y,lamp.z+4.05)],.055,'iron')
    k.lantern(name+' guide lantern',(lamp.x,lamp.y,lamp.z+2.4))
 k.paths.append({'id':name,'nativePoints':world_points,'clearWidth':width,'kind':'authored accessible walkway','maximumGrade':max(abs(b[2]-a[2])/max(.001,math.hypot(b[0]-a[0],b[1]-a[1]))for a,b in zip(world_points,world_points[1:]))})
 k.origin,k.frames=old

def ocean(k):
 k.footing('Ocean palace bearing forecourt',(0,-16,0),34,12)
 k.footing('Ocean shell hall foundation',(0,0,0),40,24)
 # A real semi-open apse, with separate curved bays and a tall central portal.
 for j in range(18):
  a=j/18*math.pi;b=(j+1)/18*math.pi;r=15
  v=[(rad*math.cos(t),3+rad*.48*math.sin(t),z)for z in[.06,10.5]for rad,t in[(r,a),(r,b),(r+.85,b),(r+.85,a)]]
  k.mesh('Ocean curved erosion-stone apse bay',v,BOX_FACES,'shell',bevel=.035,solid=True)
 for sign in[-1,1]:
  for n in[-9,-3,3,9]:
   k.column('Ocean fluted load-bearing arcade',(sign*16.8,n,.06),11.5,.72,'shell')
   for flute in range(12):
    a=flute/12*TAU;k.rib('Ocean genuine column flute',[(sign*16.8+.56*math.cos(a),n+.56*math.sin(a),.8),(sign*16.8+.48*math.cos(a),n+.48*math.sin(a),10.6)],.032,'teal_metal')
  with k.frame((sign*16.8,0,.06),math.pi/2):
   for x in[-7,-1,5]:arch_spandrel(k,'Ocean side gallery',(x,0,0),4.5,7.8,1.1,10.7,'shell',.42)
  k.market('Ocean pearl visitor window',(sign*11.7,4,.06),True)
  k.lathe('Ocean forecourt lantern load-bearing post',(sign*13.65,-15,.06),[(.22,0),(.22,.18),(.10,.4),(.075,4.0)],'teal_metal',12,True)
  k.rib('Ocean forecourt lantern attached bracket',[(sign*13.65,-15,4.05),(sign*13,-15,4.05)],.06,'teal_metal')
  k.lantern('Ocean enclosed pearl streetlight',(sign*13,-15,2.4),'glass')
  k.light('ocean-entry-'+str(sign),(sign*10,-12,6),'#70cfc5',35)
 arch_spandrel(k,'Ocean grand north portal',(0,-12,.06),9,13.2,1.2,15,'shell',.65)
 for sign in[-1,1]:
  with k.frame((sign*5,-11.6,.06),sign*1.25):
   k.box('Ocean opened cast-bronze ceremonial leaf',(sign*1.7,0,3.9),(3.4,.20,7.8),'teal_metal',.08)
   for h in[1.2,3.9,6.6]:k.box('Ocean open door inset rib',(sign*1.7,-.15,h),(3.1,.12,.12),'bronze',.025)
 # Segmented shell vault: strong ribs, broad concave panels and a fan crown.
 for n in[-8,-3,2,7]:
  points=[(17*math.cos(i/32*math.pi),n,10.8+8.5*math.sin(i/32*math.pi))for i in range(33)]
  k.rib('Ocean half-shell spanning vault rib',points,.22,'shell')
  for j in range(16):
   aa=j/16*math.pi;bb=(j+1)/16*math.pi
   v=[(17*math.cos(a),nn,10.8+8.3*math.sin(a))for nn in[n,n+3.6]for a in[aa,bb]]
   k.mesh('Ocean nacre curved roof panel',[v[0],v[1],v[3],v[2]],[(0,1,2,3)],'shell',True)
 for i in range(19):
  a=-math.pi/2+math.pi*i/18;tip=(16*math.sin(a),-5,15+9*math.cos(a));base=(0,-5,15)
  k.rib('Ocean crown structural fan spoke',[base,(tip[0]*.64,-5.25,16+4.8*math.cos(a)),tip],.14,'teal_metal')
  if i<18:
   b=-math.pi/2+math.pi*(i+1)/18;k.mesh('Ocean scalloped crown stone web',[base,tip,(16*math.sin(b),-5,15+9*math.cos(b))],[(0,1,2)],'shell',True)
  k.lathe('Ocean crown pearl finial',(tip[0],tip[1],tip[2]),[(.18,0),(.32,.18),(.20,.48),(0,.65)],'bronze',16)
 for sign in[-1,1]:
  k.rib('Ocean crown buttress',[(sign*18,-5,.2),(sign*18,-5,9),(sign*12,-5,17)],[.6,.45,.25],'shell')
 k.plaque('Ocean palace inscription','PALACE OF THE SUNKEN CROWN',(0,-12.72,10.4),13.4,1.2,.49)
 for sign in[-1,1]:k.balcony('Ocean side viewing gallery',(sign*11,0,5.2),6,4,'teal_metal')
 k.visitor_board('Ocean pearl court visitor directory',(-10,-18,.06),'CROWN COURT')
 for x in[-8,8]:k.visitor_bench('Ocean nacre courtyard resting seat',(x,-15,.06),'shell')
 k.marker('landmark-arrival',(0,-14,.06),'arrival',3);k.marker('landmark-photo',(0,-19,.06),'photo',3);k.marker('landmark-host',(4,-18,.06),'npc',1.5)
 # The inhabited air dome needs its own illumination even by day. The six
 # physically suspended pearl fixtures are ordinary city lamps, not sunlight.
 for x in[-10,10]:
  for n in[-8,-3,2,7]:
   k.rib('Ocean illuminated pearl real roof suspension',[(x,n,9.4),(x,n,17.6)],.025,'teal_metal')
   k.lathe('Ocean suspended luminous pearl housing',(x,n,8.5),[(0,0),(.38,.12),(.55,.52),(.38,.92),(0,1.05)],'ivory',32)
   k.light('ocean-permanent-dome-pearl-'+str(x)+'-'+str(n),(x,n,8.3),'#94d9cd',320,150,25)
 k.features=['North-facing24m sculptural shell-vault palace entirely inside the existing72x30m air dome','Real9m open portal, opened bronze leaves, curved masonry apse and fluted visitor galleries','Pearl atelier counters, genuine inset detail and accessible forecourt; original northern palace retained']
 segment_path(k,'Ocean city to crown hall',k.site['routeNative'],5)

def station_canopy(k,name,p,width=13,length=24):
 with k.frame(p):
  for n in[-length/2,0,length/2]:
   for sign in[-1,1]:k.column(name+' cast iron support',(sign*width/2,n,0),5.3,.19,'iron')
   pts=[(width/2*math.cos(i/20*math.pi),n,5.3+2.8*math.sin(i/20*math.pi))for i in range(21)];k.rib(name+' curved truss',pts,.11,'iron')
  for n in[-length/2+j*length/6 for j in range(6)]:
   for x in[-width/2,0,width/2]:k.rib(name+' lattice tie',[(x,n,5.5),(x,n+length/6,5.5)],.045,'bronze')
  for i in range(16):
   a=i/16*math.pi;b=(i+1)/16*math.pi
   k.mesh(name+' actual glass roof pane',[(width/2*math.cos(t),n,5.3+2.8*math.sin(t))for t,n in[(a,-length/2),(b,-length/2),(b,length/2),(a,length/2)]],[(0,1,2,3)],'glass')

def academy(k):
 k.footing('Academy castle and station court',(0,-3,0),48,42)
 # U-shaped masonry surrounds a generous walk-through train court.
 for sign in[-1,1]:
  with k.frame((sign*23,0,.06),sign*math.pi/2):
   for x in[-12,-4,4,12]:window_bay(k,'Academy outside cloister true window',(x,0,0),8,12,2.8,5.4,2.3)
  for j in range(4):
   with k.frame((sign*18.5,-11+j*6,.06),sign*math.pi/2):window_bay(k,'Academy real cloister bay',(0,0,0),6,10,3.8,6.0,0,True)
  k.roof('Academy long cloister slate',(sign*20,0,10.8),8,34,4.8,'slate')
  for n in[-16,16]:gable_oculus(k,'Academy cloister closed end gable',(sign*20,n,10.8),8,4.8,.38,.65)
 for n in[3,15]:
  for i in range(7):
   x=-18+i*6
   window_bay(k,'Academy grand hall genuine aperture',(x,n,.06),6,8.8,4.3 if i==3 else 2.6,7.0 if i==3 else 4.5,0 if i==3 else 1.4,i==3)
   window_bay(k,'Academy upper stained reading window',(x,n,8.9),6,8.1,2.2,4.7,1.2)
 k.roof('Academy principal steep slate hall',(0,9,17.1),44,15,9,'slate')
 for n in[3,15]:gable_oculus(k,'Academy principal genuine rose-window gable',(0,n,17.1),44,9,.42,2.0)
 for x in[-21,21]:k.box('Academy hall returned gable',(x,9,8.5),(.9,12,17),'blue_stone',.05,True)
 tower(k,'Academy west railway clock tower',(-16,10,.06),4.4,32,11)
 tower(k,'Academy eastern stair turret',(17,11,.06),3.8,23,8)
 clock(k,(-16,4.88,25.1),2.25)
 k.plaque('Academy railway heading','BLACKMOON COLLEGE EXPRESS',(0,2.52,7.1),15.3,1.2,.57)
 station_canopy(k,'Academy station forecourt glass train shed',(0,-6,.06),13,22)
 for sign in[-1,1]:
  k.market('Academy ticket and travel window',(sign*12,-9,.06))
  k.balcony('Academy gallery balcony',(sign*12,1,8.8),7.5,2.6)
  for n in[-15,-2,12]:k.light('academy-court-'+str(sign)+'-'+str(n),(sign*12,n,6),'#bcb5ee',45)
 # Real architectural timepieces, luggage furniture and station wayfinding.
 for side in[-1,1]:
  for j in range(4):
   k.box('Academy individual leather travel trunk',(side*(9.5+j*.56),-13, .35),(.5,.85,.6),'wood',.035)
   for n in[-.32,.32]:k.box('Academy trunk iron binding',(side*(9.5+j*.56),-13+n,.36),(.52,.045,.63),'bronze',.01)
 k.visitor_board('Academy railway castle visitor directory',(8,-21,.06),'COLLEGE EXPRESS')
 for x in[-17,17]:k.visitor_bench('Academy waiting court iron bench',(x,-19,.06),'wood_dark')
 k.marker('landmark-arrival',(0,-20,.06),'arrival',3);k.marker('landmark-photo',(0,-18,.06),'photo',3);k.marker('landmark-host',(-7,-21,.06),'npc',1.5)
 segment_path(k,'Academy south castle approach',k.site['routeNative'],6)
 segment_path(k,'Academy north station connection',k.site['stationRouteNative'],5)
 # The old contract contains a rail reservation, not a completed running train.
 # Author its tangible platform now; gameplay and vehicles remain unclaimed.
 old=(k.origin,k.frames);k.origin=Vector((-190,844,4.3));k.frames=[Matrix.Identity(4)]
 k.footing('Academy reserved-loop station platform',(0,0,0),30,8)
 station_canopy(k,'Academy loop connection canopy',(0,0,.06),7,27)
 k.plaque('Academy visible loop connection','PARK LOOP  /  COLLEGE CASTLE',(0,-3.65,4.6),13,.9,.46)
 for n in[6,7.5]:
  k.rib('Academy authored short rail to loop reservation',[(-19,n,.18),(19,n,.18)],.075,'iron')
 for x in range(-18,19,1):k.box('Academy real rail sleepers',(x,6.75,.06),(.18,3.3,.16),'wood_dark',.025)
 k.marker('civic-academy-rail-connection',(0,-2,.06),'transport-connection',3)
 k.origin,k.frames=old
 k.features=['Asymmetric45m railway clock tower, lower stair turret and true U-shaped castle station court','Walk-through hall doors, cast iron and glass canopy, ticket frontage and travel trunks','Supported southern connection to existing lessons and north100m signed walkway to the rail-loop reservation; tangible platform authored, no operating-train claim']

def dougong(k,name,p,scale=1):
 with k.frame(p):
  for layer in range(5):
   k.box(name+' interlocking bracket crossarm',(0,-layer*.13,layer*.22),(scale*(.8+layer*.42),.5,.18),'redwood',.025)
   k.box(name+' returned bracket elbow',(0,-.15-layer*.12,layer*.22),(.44,scale*(.8+layer*.22),.18),'wood_dark',.025)

def tiled_roof(k,name,p,w,d,rise,opening=None):
 # True hipped roof: a long horizontal ridge, four sloping planes and lifted
 # corners. This differs from the old single gable used by small street shops.
 def roof_height(xx,nn):
  hip=max(abs(nn)/(d/2),max(0,(abs(xx)-w*.22)/(w*.28)))
  return rise*(1-min(1,hip))+.85*hip**7+.50*(abs(xx)/(w/2)*abs(nn)/(d/2))**5
 rows=max(12,round(w/.8));cols=max(8,round(d/.8));x,n,z=p
 xs=sorted(set([-w/2+w*i/rows for i in range(rows+1)]+([-opening[0]/2,opening[0]/2]if opening else[])));ns=sorted(set([-d/2+d*j/cols for j in range(cols+1)]+([-opening[1]/2,opening[1]/2]if opening else[])))
 for aa,bb0 in zip(xs,xs[1:]):
  for nn,nh0 in zip(ns,ns[1:]):
   if opening and abs((aa+bb0)/2)<opening[0]/2 and abs((nn+nh0)/2)<opening[1]/2:continue
   bb=bb0+.025;nh=nh0+.025
   v=[(x+xx,n+yy,z+roof_height(xx,yy))for xx,yy in[(aa,nn),(bb,nn),(bb,nh),(aa,nh)]]
   k.mesh(name+' individual overlapping hipped ceramic tile',v+[(a,b,c-.11)for a,b,c in v],BOX_FACES,'slate')
 for sign in[-1,1]:
  k.rib(name+' swept front-back eave beam',[(x+xx,n+sign*d/2,z+roof_height(xx,sign*d/2)-.15)for xx in[-w/2,-w*.35,0,w*.35,w/2]],.16,'wood_dark')
 if not opening:k.rib(name+' long continuous ridge cap',[(x-w*.22-.4,n,z+rise+.2),(x,n,z+rise+.05),(x+w*.22+.4,n,z+rise+.2)],.22,'stone_dark')
 # Coarser physical strips follow actual eaves; no whole roof-sized solid box.
 x,n,z=p
 xs=sorted(set([-w/2+i*w/14 for i in range(15)]+([-opening[0]/2,opening[0]/2]if opening else[])));ns=sorted(set([-d/2+i*d/4 for i in range(5)]+([-opening[1]/2,opening[1]/2]if opening else[])))
 for a,b in zip(xs,xs[1:]):
  for nn,nh in zip(ns,ns[1:]):
   if opening and abs((a+b)/2)<opening[0]/2 and abs((nn+nh)/2)<opening[1]/2:continue
   def h(q,t):return z+roof_height(q,t)
   v=[k.point((xx,yy,h(xx,yy)+dz))for xx,yy in[(a,nn),(b,nn),(b,nh),(a,nh)]for dz in[-.16,.06]]
   k.record_solid(name+' segmented physical roof',v)
 for sign in[-1,1]:
  for end in[-1,1]:
   k.rib(name+' rising dragon-free eave finial',[(x+sign*w/2,n+end*d/2,z+1.4),(x+sign*(w/2+.8),n+end*(d/2+.4),z+2),(x+sign*(w/2+1.1),n+end*(d/2+.6),z+2.8)],.10,'bronze')

def ancient(k):
 k.footing('Ancient real raised stone citygate foundation',(0,0,0),44,32)
 k.footing('Ancient audience photo forecourt',(0,-21,0),39,12)
 for side in[-1,1]:
  for x in[6,13,20]:
   for n in[-12,10]:
    k.column('Ancient grounded great timber post',(side*x,n,.06),10,.44,'redwood')
    dougong(k,'Ancient five-layer joined dougong',(side*x,n,8.8),1.2)
  k.box('Ancient plaster side return',(side*21.4,0,4.5),(.45,27,9),'plaster',.04,True)
  for n in[-8,0,8]:
   k.market('Ancient operating paper and tea frontage',(side*15.5,n,.06))
   k.lantern('Ancient lower paper lantern',(side*18.5,n,6.0))
 arch_spandrel(k,'Ancient true open citygate',(0,-14,.06),9,8.3,.9,9.5,'stone_dark',.55)
 # Open leaves are physically out of the main9m passage.
 for side in[-1,1]:
  with k.frame((side*5,-13.5,.06),side*1.25):
   k.box('Ancient open lacquer gate leaf',(side*1.65,0,3.6),(3.3,.18,7.2),'redwood',.04)
   for row in range(7):
    for col in range(4):k.lathe('Ancient gate real bronze stud',(side*(.45+col*.65),-.13,.65+row*.8),[(.06,0),(.09,.04),(.06,.10)],'bronze',8)
 for level,(w,d,z,h)in enumerate([(47,34,10.1,5.6),(32,22,23.0,4.6),(20,16,34.3,4.8)]):
  opening=(29,22.1)if level==0 else(17,14.3)if level==1 else None
  tiled_roof(k,'Ancient overlapping swept roof level'+str(level),(0,0,z),w,d,h,opening)
  if level<2:
   low=15.2 if level==0 else 27.4;upper=23 if level==0 else 34.3;ww=29 if level==0 else 17
   base=10.1 if level==0 else 23;front=d*.325
   for x in[-ww/2,-5,5,ww/2]:
    for n in[-d*.25,d*.25]:k.column('Ancient continuous grounded upper timber post',(x,n,.06),upper-.06,.34,'redwood');dougong(k,'Ancient upper bracket',(x,n,upper-1),.8)
   k.deck('Ancient true enclosed upper storey floor',(0,0,low),ww,d*.65,'wood',.35)
   for side in[-1,1]:
    k.box('Ancient upper plaster return',(side*ww/2,0,(base+upper)/2),(.35,d*.65,upper-base),'plaster',.025,True)
    for x in[-ww/3,0,ww/3]:
     n=side*front;bay=ww/3;opening_width=3.4;sill=low+1;top=sill+4.5
     for sign in[-1,1]:k.box('Ancient rectangular true paper-window jamb',(x+sign*(opening_width/2+(bay-opening_width)/4),n,(base+upper)/2),((bay-opening_width)/2,.32,upper-base),'plaster',.025,True)
     k.box('Ancient true window below sill',(x,n,(base+sill)/2),(opening_width,.32,sill-base),'plaster',.025,True)
     k.box('Ancient true window upper lintel',(x,n,(top+upper)/2),(opening_width,.32,upper-top),'plaster',.025,True)
     first=len(k.objects)
     with k.frame((x,n,sill),math.pi if side==1 else 0):k.window('Ancient recessed paper lattice aperture',(0,-.20,0),3.4,4.5,False)
     for o in k.objects[first:]:
      if 'recessed clear glass'in o.name:o.data.materials.clear();o.data.materials.append(k.mat['paper'])
     for i in range(8):k.rib('Ancient individual lattice mullion',[(x-1.5+i*.42,n+side*.35,sill),(x-1.5+i*.42,n+side*.35,sill+4.3)],.035,'redwood')
     k.mode='night';k.box('Ancient warm glowing paper window',(x,n+side*.18,sill+2.25),(3.2,.035,4.3),'candlelight');k.mode='shared'
    for xx in[-ww/2,-ww/6,ww/6,ww/2]:k.box('Ancient exposed facade timber stud',(xx,n+side*.2,(base+upper)/2),(.24,.28,upper-base),'redwood',.02)
    for zz in[base+.2,low-.3,low+.3,upper-.2]:k.box('Ancient returned upper-storey continuous timber beam',(0,n,zz),(ww+.6,.42,.30),'redwood',.025)
   k.balcony('Ancient upper viewing balcony',(0,-d*.34,low),ww+1,3,'redwood')
 k.plaque('Ancient theatre name','HUNDRED SPIRITS  /  NIGHT THEATRE',(0,-14.65,7.7),12,1.2,.51)
 # A small true performance platform is approached by actual low treads.
 k.deck('Ancient rear shadow-performance stage',(0,8,1.05),14,8,'wood',1.0);k.stairs('Ancient stage shallow public treads',(0,1,.06),6,3,1.05,6,'stone_dark')
 for side in[-1,1]:
  k.box('Ancient stage painted side screen',(side*5.8,10,4.2),(1.8,.18,6.4),'cloth',.025)
  for n in[-15,-7,2]:k.light('ancient-front-'+str(side)+'-'+str(n),(side*12,n,6),'#efaa62',38)
  for level in[15.6,28.4]:
   for x in[-6,0,6]:
    nn=-10 if level<20 else -7;support=23 if level<20 else 34.3;wall=-8.5 if level<20 else -5.5
    k.rib('Ancient upper lantern attached beam bracket',[(x,wall,support),(x,nn,support)],.07,'iron')
    k.rib('Ancient upper lantern real long suspension',[(x,nn,level+1.65),(x,nn,support)],.025,'iron')
    k.lantern('Ancient high suspended paper lamp',(x,nn,level))
 k.visitor_board('Ancient theatre and canal visitor directory',(8,-17,.06),'NIGHT THEATRE')
 for x in[-12,12]:k.visitor_bench('Ancient canal resting redwood bench',(x,-16,.06),'redwood')
 k.marker('landmark-arrival',(0,-17,.06),'arrival',3);k.marker('landmark-photo',(0,-23,.06),'photo',3);k.marker('landmark-host',(-3,-13,.06),'npc',1.5)
 # The east canal stays empty underneath: abutments are on land, side arch
 # ribs spring at the banks and no full-width foundation fills the channel.
 segment_path(k,'Ancient city west ramp',k.site['routeNative'][:3],7)
 old=(k.origin,k.frames);k.origin=Vector();k.frames=[Matrix.Identity(4)]
 k.deck('Ancient canal uninterrupted navigable bridge deck',(362,392,6.06),72,7,'stone_dark',.30)
 for side in[-1,1]:
  pts=[]
  for j in range(49):
   t=j/48;x=326+72*t;z=-1.2+6.45*math.sin(math.pi*t)**.65;pts.append((x,392+side*3.35,z))
  k.rib('Ancient canal open stone arch rib',pts,.38,'trim')
  for x in range(329,399,3):
   k.rib('Ancient bridge joined baluster',[(x,392+side*3.4,6.06),(x,392+side*3.4,7.12)],.055,'redwood')
  k.rib('Ancient bridge curved handrail',[(326,392+side*3.4,7.12),(398,392+side*3.4,7.12)],.085,'redwood')
  for x in[326,398]:k.box('Ancient bridge shore abutment',(x,392+side*3.1,1.9),(1.8,1.8,7.5),'stone_dark',.05,True)
 k.paths.append({'id':'ancient-open-water-passage','kind':'boat-swim-clearance','nativePoints':[[348,382,0],[350,390,0],[335,402,0]],'waterLevel':0,'minimumClaimedClearHeight':1.8,'centralDeckUnderside':5.76,'noChannelFillBox':True})
 k.origin,k.frames=old
 k.features=['40m three-storey joined timber theatre-citygate with deeply overlapping curved tile roofs and real9m entrance','Paper/tea shop fronts, individually modeled dougong and paper lantern ribs, performance stage and photo courtyard','72m shore-supported arched footbridge and accessible west ramp cross the existing canal; central water is not filled by a box']

BUILDERS={'ocean':ocean,'academy':academy,'ancient':ancient}
def export(site):
 for row in PLAN['frozenSources']:assert sha(ROOT/row['file'])==row['sha256'],row['file']
 k=CivicKit(site);BUILDERS[k.id](k);bpy.context.view_layer.update()
 for o in k.objects:
  if 'civicMode'not in o:o['civicMode']=o.get('arrivalMode','shared');o['landmarkRegion']=k.id;o['runtime_camera_occluder']=False
 for o in k.objects:
  matrix=o.matrix_world.copy();o.parent=k.roots[o['civicMode']];o.matrix_parent_inverse=Matrix.Identity(4);o.matrix_world=matrix
 for image in bpy.data.images:
  if image.source=='FILE':image.pack()
 source=k.out/'editable.blend'
 if source.exists():
  old=sha(source);previous=k.out/'report.json'
  if not previous.exists()or read(previous).get('sourceSha256')!=old:raise RuntimeError('Preserve manually edited civic source')
  history=k.out/'history';history.mkdir(exist_ok=True);dest=history/(old+'-editable.blend')
  if not dest.exists():shutil.copy2(source,dest)
 bpy.ops.wm.save_as_mainfile(filepath=str(source));source_sha=sha(source)
 texture_report=runtime_textures(k.objects,k.out/'runtime-textures');deps=bpy.context.evaluated_depsgraph_get();buckets={};bounds=[]
 for o in k.objects:
  data=bpy.data.meshes.new_from_object(o.evaluated_get(deps),depsgraph=deps);data.transform(o.matrix_world)
  if not data.vertices:continue
  bounds.extend(v.co.copy()for v in data.vertices);centre=sum((v.co for v in data.vertices),Vector())/len(data.vertices);material=data.materials[0]
  key=(o['civicMode'],material.name,math.floor(centre.x/32),math.floor(centre.y/32),bool(o.get('runtime_camera_occluder',True)));buckets.setdefault(key,[]).append(data)
 if k.id=='ocean':
  outside=[v for v in bounds if ((v.x-350)**2+(v.y-90)**2)/72**2+max(0,(v.z+38))**2/30**2>1.0001]
  if outside:raise RuntimeError('Civic ocean geometry must remain inside the real air dome: '+str([list(v)for v in outside[:3]]))
 runtime=bpy.data.collections.new('CIVIC_'+k.id.upper()+'_RUNTIME_BATCHES');bpy.context.scene.collection.children.link(runtime);selection=list(k.roots.values());triangles=0
 for i,(key,parts)in enumerate(buckets.items()):
  bm=bmesh.new();data=bpy.data.meshes.new('Civic spatial material batch')
  for part in parts:bm.from_mesh(part)
  bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(bpy.data.materials[key[1]])
  for f in data.polygons:f.material_index=0
  data.calc_loop_triangles();triangles+=len(data.loop_triangles);o=bpy.data.objects.new('CIVIC_'+k.id+'_'+key[0]+'_'+str(i),data);runtime.objects.link(o);o.parent=k.roots[key[0]];o['civicMode']=key[0];o['landmarkRegion']=k.id;o['runtime_camera_occluder']=key[4];o['authoring']='Blender';selection.append(o)
 bpy.ops.object.select_all(action='DESELECT')
 for o in selection:o.select_set(True)
 staging=OUT/'staging';staging.mkdir(exist_ok=True);target=staging/('civic-'+k.id+'.glb')
 bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False,export_cameras=False,export_lights=False)
 layout={'schemaVersion':1,'id':'landmark-'+k.id,'regionId':k.id,'name':site['name'],'arrivalYaw':{'ocean':math.pi,'academy':0,'ancient':-math.pi/2}[k.id],'source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'runtime':'assets/world-v1/landmark-'+k.id+'.glb','runtimeSha256':sha(target),'coordinates':'Absolute native X,N,H; glTF converts to X,H,-N exactly once','sharedNodes':[k.roots['shared'].name],'nightNodes':[k.roots['night'].name],'dayNodes':[],'colliders':k.solids,'walkSurfaces':k.surfaces,'markers':k.markers,'lightMarkers':k.lights,'authoredPaths':k.paths,'features':k.features,'runtimeIntegrated':False,'userApproved':False}
 write(k.out/'layout.json',layout);write(staging/('civic-'+k.id+'-layout.json'),layout)
 assert all(sha(ROOT/row['file'])==row['sha256']for row in PLAN['frozenSources'])
 report={'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'id':k.id,'source':layout['source'],'sourceSha256':source_sha,'stagedRuntime':target.relative_to(ROOT).as_posix(),'runtimeSha256':layout['runtimeSha256'],'runtimeBytes':target.stat().st_size,'sourceObjects':len(k.objects),'runtimeBatches':len(buckets),'triangles':triangles,'meshUVCount':sum(bool(o.data.uv_layers)for o in k.objects),'colliders':len(k.solids),'walkSurfaces':len(k.surfaces),'nativeBounds':{axis+end:fn(v[i]for v in bounds)for i,axis in enumerate(['X','N','H'])for end,fn in[('Min',min),('Max',max)]},'features':k.features,'textures':texture_report,'frozenSourcesUnchanged':True,'reusedStructuralHelper':{'file':HELPER.relative_to(ROOT).as_posix(),'frozenSnapshot':helper_archive.relative_to(ROOT).as_posix(),'sha256':HELPER_SHA,'functions':sorted(helper_names)},'sourceCredits':PLAN['sourceCredits'],'rendered':[],'runtimeIntegrated':False,'visualApproval':False,'sourceMetadataPreserved':True}
 write(k.out/'report.json',report);print('CIVIC_STAGED',json.dumps({key:report[key]for key in['id','sourceObjects','runtimeBatches','triangles','runtimeBytes','sourceSha256','runtimeSha256']}),flush=True)

def render(site):
 out=OUT/site['id'];report=read(out/'report.json');assert sha(ROOT/report['source'])==report['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/report['source']));scene=bpy.context.scene
 # Context is appended for review only, never saved into this component.
 with bpy.data.libraries.load(str(ROOT/'assets/production/world-v1/terrain/editable-visual-v2.blend'),link=False)as(src,dst):dst.collections=[n for n in src.collections if n.startswith('WORLD_V1_TERRAIN_')]
 for col in dst.collections:scene.collection.children.link(col)
 bpy.ops.import_scene.gltf(filepath=str(ROOT/'assets/world-v1/regions'/ (site['id']+'.glb')))
 scene.render.engine='CYCLES';scene.cycles.samples=args.samples;scene.cycles.use_denoising=True;scene.render.resolution_x=1280;scene.render.resolution_y=800;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG'
 if args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for d in prefs.devices:d.use=d.type!='CPU'
  scene.cycles.device='GPU'
 else:scene.render.threads_mode='FIXED';scene.render.threads=2
 scene.world=bpy.data.worlds.new('Civic architectural review atmosphere');scene.world.use_nodes=True;bg=scene.world.node_tree.nodes.get('Background');scene.view_settings.view_transform='AgX'
 d=bpy.data.lights.new('Civic review sun','SUN');sun=bpy.data.objects.new(d.name,d);scene.collection.objects.link(sun);sun.rotation_euler=(.5,-.4,-.65);d.angle=.08
 d=bpy.data.cameras.new('Civic actual architecture review camera');camera=bpy.data.objects.new(d.name,d);scene.collection.objects.link(camera);scene.camera=camera;d.clip_end=2000
 fill_d=bpy.data.lights.new('Civic review soft fill','AREA');fill=bpy.data.objects.new(fill_d.name,fill_d);scene.collection.objects.link(fill);fill_d.size=25
 views={'ocean':{'hero':((354,96,-22),(360,49,-24),28),'close':((349,76,-34),(360,59,-30),27)},'academy':{'hero':((-282,705,26),(-232,759,24),30),'close':((-240,731,9),(-232,762,17),27)},'ancient':{'hero':((319,351,23),(414,392,24),34),'close':((391,379,9),(414,392,17),26)}}[site['id']]
 report['rendered']=[]
 for view,(p,target,lens)in views.items():
  camera.location=p;camera.rotation_euler=(Vector(target)-camera.location).to_track_quat('-Z','Y').to_euler();d.lens=lens;fill.location=(p[0]+10,p[1]-5,p[2]+14);fill.rotation_euler=(Vector(target)-fill.location).to_track_quat('-Z','Y').to_euler()
  for mode in['day','night']:
   night=mode=='night'
   for o in bpy.data.objects:
    if o.get('civicMode')=='night':o.hide_render=not night
    if o.type=='LIGHT'and o.get('civicNightLight'):o.data.energy=o['nightEnergy']if night else o.get('dayEnergy',0)
   bg.inputs['Color'].default_value=(.055,.10,.22,1)if night else(.36,.48,.62,1);bg.inputs['Strength'].default_value=.65 if night else .6;sun.data.energy=.65 if night else 2.1;sun.data.color=(.42,.58,1)if night else(1,.85,.68);fill_d.energy=12000 if night else 60000 if site['id']=='ocean'else 0
   destination=out/(view+'-'+mode+'.png');scene.render.filepath=str(destination);bpy.ops.render.render(write_still=True);report['rendered'].append({'view':view,'mode':mode,'path':destination.relative_to(ROOT).as_posix(),'sha256':sha(destination),'actualBlenderRender':True,'captureSourceSha256':report['sourceSha256'],'width':1280,'height':800,'context':'Original regional GLB and actual terrain appended only for architectural review, not a game screenshot'});write(out/'report.json',report)
 print('CIVIC_RENDERED',site['id'],len(report['rendered']),flush=True)

for id in args.ids.split(','):
 site=next(s for s in PLAN['sites']if s['id']==id)
 if not args.render_only:export(site)
 if args.render or args.render_only:render(site)
