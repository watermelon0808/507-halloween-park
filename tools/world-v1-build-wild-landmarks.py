"""Four independent Blender-authored regional landmark buildings.

Only regional-landmarks-wild production/staging is written. Old sources, runtime
packs and published snapshots remain read-only. Native coordinates X,N,H.
"""
from pathlib import Path
import argparse,bpy,bmesh,datetime,hashlib,json,math,random,shutil,sys
from mathutils import Matrix,Vector
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'))
from world_v1_region_kit import RegionKit,C,BOX_FACES
from world_v1_common_support import runtime_textures
OUT=ROOT/'assets/production/world-v1/regional-landmarks-wild';TAU=math.tau
P=argparse.ArgumentParser();P.add_argument('--regions',default='sky,forest,underground,anime');P.add_argument('--render-only',action='store_true');P.add_argument('--render',action='store_true');P.add_argument('--gpu',action='store_true');P.add_argument('--samples',type=int,default=24);args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
PLAN=json.loads((OUT/'plan.json').read_text(encoding='utf-8'))
def sha(p):
 with Path(p).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def write(p,v):Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
assert sha(ROOT/PLAN['terrain']['file'])==PLAN['terrain']['sha256']
assert sha(ROOT/'src/world-v1/terrain-rules.js')==PLAN['terrain']['rulesSha256']

class WildKit(RegionKit):
 def __init__(self,site):
  bpy.ops.wm.read_factory_settings(use_empty=True);self.site=site;self.id='wild-'+site['id'];self.out=OUT/site['id'];self.out.mkdir(parents=True,exist_ok=True);self.origin=Vector(site['center']);self.frames=[Matrix.Identity(4)]
  self.col=C.reset('WILD_'+site['id'].upper()+'_ARCHITECTURE');self.active=self.col;self.library=bpy.data.collections.new('EDITABLE_WILD_COMPONENT_LIBRARY');bpy.context.scene.collection.children.link(self.library);self.library.hide_render=True
  self.objects=[];self.solids=[];self.surfaces=[];self.markers=[];self.lights=[];self.features=[];self.reused=[];self.paths=[];self.phase='shared'
  # Reuse construction methods without the old regional constructor: no old PNG
  # or editable scene can be overwritten by this independent authoring pack.
  self.mat=C.make_materials(prefer_baked=True)
  for key,source,color in [('basalt','stone_dark',(.42,.45,.55)),('cloud_stone','stone',(.86,.96,1.05)),('urban_stone','stone_dark',(.52,.67,.73)),('violet_steel','iron',(.22,.16,.28)),('sky_canvas','cloth',(.12,.24,.34))]:self.mat[key]=self.tint(key,source,color)
  for key,color in [('blue_rune',(.19,.48,.9)),('green_rune',(.16,.53,.34)),('forge_glow',(1,.19,.035)),('rift_glow',(.56,.13,.82))]:self.mat[key]=C.pbr('WILD_'+key,color,.38,emission=2.0)
  self.roots={}
  for phase in['shared','night']:
   o=bpy.data.objects.new('WILD_'+site['id'].upper()+'_'+phase.upper()+'_ROOT',None);self.col.objects.link(o);o['wildPhase']=phase;self.roots[phase]=o
 def mesh(self,*a,**kw):
  o=super().mesh(*a,**kw);o['wildPhase']=self.phase;o['runtime_camera_occluder']=bool(o.get('w1_occluder',True));return o
 def text(self,*a,**kw):
  o=super().text(*a,**kw);o['wildPhase']=self.phase;o['runtime_camera_occluder']=False;return o
 def marker(self,name,p,role='npc',radius=3):
  o=super().marker(name,p,role,radius)
  if role=='arrival':o['arrivalYaw']=0;self.markers[-1]['yaw']=0
  return o
 def tube(self,name,points,radius,mat='iron',sides=8,solid=False):
  obj=super().tube(name,points,radius,mat,sides,False)
  if solid:
   pts=[Vector(p)for p in points];rs=[radius]*len(pts)if isinstance(radius,(int,float))else radius
   for j,(a,b)in enumerate(zip(pts,pts[1:])):
    steps=max(1,math.ceil((b-a).length/.3))
    for i in range(steps):
     r=max(rs[j]+(rs[j+1]-rs[j])*t/steps for t in[i,i+1]);self.record_solid(name+' accurate tubular body',[self.point(a.lerp(b,t/steps))+Vector((sx*r,sn*r,sz*r))for t in[i,i+1]for sx in[-1,1]for sn in[-1,1]for sz in[-1,1]])
  return obj
 def sign(self,name,word,p,w=8,size=.5,mat='bronze'):
  x,n,z=p;self.box(name+' actual recessed sign fascia',p,(w,.24,1.15),'wood_dark',.07);self.text(name+' raised cast letters',word,(x,n-.15,z-.20),size,mat)
  for s in[-1,1]:self.box(name+' returned brass edge',(x,n-.15,z+s*.5),(w-.12,.08,.07),'bronze',.02)
 def glow(self,name,points,r=.045,mat='blue_rune'):
  phase=self.phase;self.phase='night';self.tube(name,points,r,mat,7);self.phase=phase
 def light(self,name,p,color='#96badd',candela=24,day=0):
  q=self.point(p);self.lights.append({'id':'wild-'+self.site['id']+'-'+str(len(self.lights))+'-'+name,'native':list(q),'game':[q.x,q.z,-q.y],'color':color,'candela':candela,'dayCandela':day,'range':15,'mode':'shared'if day else'night','sourceObject':name})
  d=bpy.data.lights.new('Wild review '+name,'POINT');d.energy=candela*2;d.color=tuple(int(color[i:i+2],16)/255 for i in[1,3,5]);d.shadow_soft_size=.45;o=bpy.data.objects.new(d.name,d);self.col.objects.link(o);o.location=q;o['wildNightLight']=True;o['nightEnergy']=d.energy;o['dayEnergy']=day*2
 def ramp(self,name,points,width=4,mat='paving'):
  # Each segment is an actual pitched floor with independent support metadata.
  for i,(a,b)in enumerate(zip(points,points[1:])):
   a,b=Vector(a),Vector(b);axis=b-a;side=Vector((-axis.y,axis.x,0)).normalized()*width/2;vs=[a-side,b-side,b+side,a+side];o=self.mesh(name+' tread '+str(i),[tuple(p-Vector((0,0,.18)))for p in vs]+[tuple(p)for p in vs],BOX_FACES,mat,bevel=.012)
   verts=[self.point(p)for p in vs];self.surfaces.append({'id':name+'-'+str(i),'kind':'walkable-polygon','nativeVertices':[list(v)for v in verts],'gameVertices':[[v.x,v.z,-v.y]for v in verts]});o['w1_walk_surface']=True
 def rail(self,name,points,h=1.1,mat='bronze'):
  top=[Vector((x,n,z+h))for x,n,z in points];self.tube(name+' top handrail',top,.065,mat,8)
  # Long diagonal AABBs cut across a curved stair. Small physical rail proxies
  # follow its actual line instead of filling the empty inside of each arc.
  for a,b in zip(top,top[1:]):
   steps=max(1,math.ceil((b-a).length/.35))
   for i in range(steps):self.record_solid(name+' accurate rail collider',[self.point(a.lerp(b,t/steps))+Vector((sx*.065,sn*.065,sz*.065))for t in[i,i+1]for sx in[-1,1]for sn in[-1,1]for sz in[-1,1]])
  for x,n,z in points:self.tube(name+' upright',[(x,n,z),(x,n,z+h)],.045,mat,6)
 def stairs(self,*a,**kw):
  first=len(self.objects);super().stairs(*a,**kw)
  for o in self.objects[first:]:self.record_solid(o.name+' physical stair body',[v.co for v in o.data.vertices])
 def hall_bay(self,name,p,w=5,h=7,mat='stone',door=False):
  x,n,z=p;opening=w-1
  for s in[-1,1]:self.box(name+' structural side jamb',(x+s*(w/2-.22),n,z+h/2),(.44,.6,h),mat,.05,True)
  self.box(name+' lintel',(x,n,z+h-.3),(w,.65,.6),mat,.04,True)
  if not door:
   self.box(name+' low sill',(x,n,z+.5),(opening,.6,1),mat,.04,True);self.window(name+' deep recessed glazing',(x,n+.1,z+1),opening-.2,h-1.8,False)
  else:
   for s in[-1,1]:
    with self.frame((x+s*(opening/2+.05),n+.6,z),s*1.3):self.box(name+' physical open door leaf',(s*.65,0,2.4),(1.3,.16,4.8),'wood',.04,True)
 def oval(self,name,p,size,mat='leaf_green',seed=0):
  rng=random.Random(seed);rx,rn,rh=size;x,n,z=p;segments=24;rings=12;verts=[]
  for i in range(rings+1):
   t=i/rings*math.pi
   for j in range(segments):
    a=j/segments*TAU;ruffle=1+.09*math.sin(a*7+t*5)+.045*math.cos(a*11-t*8);verts.append((x+rx*math.sin(t)*math.cos(a)*ruffle,n+rn*math.sin(t)*math.sin(a)*ruffle,z+rh*math.cos(t)))
  faces=[]
  for i in range(rings):
   for j in range(segments):a=i*segments+j;b=i*segments+(j+1)%segments;faces.append((a,b,b+segments,a+segments))
  return self.mesh(name,verts,faces,mat,True)
 def leaf_cluster(self,name,p,size,seed=0):
  rng=random.Random(seed);centre=Vector(p);rx,rn,rh=size;buckets={key:([],[])for key in['leaf_green','leaf_rust','leaf_gold']}
  # Actual folded leaves with gaps and layered silhouettes, rather than a solid
  # low-poly ellipsoid. One mesh per palette colour, not one Object per leaf.
  for layer,count,scale in[(0,260,1),(1,130,.68)]:
   for i in range(count):
    height=1-2*(i+.5)/count;az=i*2.399963229728653+rng.random()*.2;r=math.sqrt(max(0,1-height*height));pos=centre+Vector((rx*r*math.cos(az)*scale,rn*r*math.sin(az)*scale,rh*height*scale));direction=Vector((math.cos(az),math.sin(az),rng.uniform(-.2,.5))).normalized();side=Vector((-direction.y,direction.x,0));length=rng.uniform(.75,1.65);width=length*rng.uniform(.27,.43);key='leaf_rust'if seed%5==0 and i%3==0 else'leaf_gold'if i%19==0 else'leaf_green';verts,faces=buckets[key];base=len(verts)
    verts.extend([pos-direction*length*.5,pos-side*width+Vector((0,0,-.08)),pos+direction*length*.65,pos+side*width+Vector((0,0,-.08)),pos+Vector((0,0,.12))]);faces.extend([(base,base+1,base+4),(base+1,base+2,base+4),(base+2,base+3,base+4),(base+3,base,base+4)])
  for mat,(verts,faces)in buckets.items():
   if verts:self.mesh(name+' physical folded leaves '+mat,verts,faces,mat,True)

def shop_lamp(k,name,p,accent='window_glow'):
 x,n,z=p;k.box(name+' wrought sconce bracket',(x,n,z),(.18,.5,.4),'iron',.035);k.lathe(name+' actual open cage base',(x,n-.3,z-.4),[(.30,0),(.35,.08),(.27,.14)],'bronze',12);k.lathe(name+' separate lantern weather cap',(x,n-.3,z+.34),[(.34,0),(.34,.08),(.10,.3)],'bronze',12)
 for j in range(4):
  a=j/4*TAU+math.pi/4;k.tube(name+' separate metal cage rail',[(x+.25*math.cos(a),n-.3+.25*math.sin(a),z-.30),(x+.25*math.cos(a),n-.3+.25*math.sin(a),z+.37)],.026,'bronze',6)
 k.lathe(name+' physical clear glass sleeve',(x,n-.3,z-.26),[(.23,0),(.23,.58),(.215,.58),(.215,0)],'glass',20)
 phase=k.phase;k.phase='night';k.lathe(name+' visible warm lantern core',(x,n-.3,z-.22),[(.17,0),(.17,.4),(.08,.49)],accent,12);k.phase=phase;k.light(name,(x,n-.3,z),'#f0bc83',45)

def visitor_front(k,title,accent):
 w,d=k.site['size'];n=-d/2-5
 k.deck('Reachable visitor forecourt',(0,n,.035),min(w+4,60),10,'paving',.24)
 for x in[-w/2+3,w/2-3]:
  k.box('Visitor court low planted vessel',(x,n-1,.38),(3.4,2.3,.76),'stone_dark',.12,True);k.box('Vessel real soil',(x,n-1,.78),(3,1.9,.12),'soil',.03)
  for j in range(3):k.oval('Maintained thematic entrance planting',(x+(j-1)*.7,n-1,1.15),(.55,.5,.5),'leaf_rust'if k.site['id']=='underground'else'leaf_green',j)
  k.column('Visitor front wayfinding pier',(x,n-4,0),3.2,.20,'bronze');k.sign('Visitor directional name',title,(x,n-4.1,2.7),4.6,.22);k.light('visitor-'+str(x),(x,n-2,3.2),accent)
 k.marker('landmark-arrival',(0,n-4,.04),'arrival',2.5);k.marker('landmark-photo',(0,n-2,.04),'photo',3);k.marker('landmark-host',(w/2-6,n+.5,.04),'npc',2)
 # A* connector was solved against the full old day+night scene with a 1.2m
 # player radius, not drawn through buildings, water or old gameplay points.
 points=[tuple(Vector(p)-k.origin+Vector((0,0,.025)))for p in k.site['connector']['nativePoints']]
 k.ramp('Authored connected regional visitor path',points,2.8);k.paths.append({'id':k.id+'-public-connector',**k.site['connector']})
 k.ramp('Continuous entrance-to-hall authored paving',[(0,k.site['entrance'][1]-k.origin.y,.035),(0,n,.035),(0,-7,.035)],6)
 for i,p in enumerate(k.site.get('wayfinding',[])):
  x,nn,h=Vector(p)-k.origin;material='bark'if k.site['id']=='forest'else'basalt'if k.site['id']=='underground'else'iron'if k.site['id']=='anime'else'bronze';k.column('Verified main-route branch direction post',(x,nn,h),3.1,.13,material);short={'sky':'CLOUDWING','forest':'ANTLERHEART','underground':'HEART FORGE','anime':'RIFT GUILD'}[k.site['id']];k.sign('Themed branch route direction',short,(x,nn-.16,h+2.7),2.5,.17)
  arrow=1 if k.origin.x>p[0]else-1;k.mesh('Actual cast arrow points toward this building',[(x+arrow*1.32,nn-.33,h+2.7),(x+arrow*1.10,nn-.33,h+2.9),(x+arrow*1.10,nn-.33,h+2.5)],[(0,1,2)if arrow>0 else(0,2,1)],'bronze');k.glow('Night route marker thin crest',[(x-.8,nn-.35,h+3.16),(x+.8,nn-.35,h+3.16)],.035,{'sky':'blue_rune','forest':'green_rune','underground':'forge_glow','anime':'rift_glow'}[k.site['id']]);k.marker('route-direction-'+str(i),(x,nn,h),'wayfinding',.7);k.markers[-1]['directionNative']=[arrow,0,0]

def sky(k):
 visitor_front(k,'CLOUDWING AIRPORT','#91c8f2');k.deck('Air terminal main through floor',(0,0,.05),56,25,'paving',.4)
 # Entire centre remains a real 12m wide through-passage. The two wings have
 # different spans, spring heights and sweep rather than mirrored castle roofs.
 for s,width,height in[(-1,19,15),(1,22,22)]:
  cx=s*(7+width/2);k.deck('Terminal interior raised edge',(cx,1,.08),width,22,'paving',.35)
  for x in[cx-width/2+1,cx,cx+width/2-1]:
   k.hall_bay('Terminal open shop bay',(x,-10,0),width/3-.2,7,'cloud_stone',x==cx)
   k.tube('Swept airport structural wing brace',[(x,8,0),(x,10,9),(x+s*1.5,4,height)],.26,'bronze',12,True)
  k.box('Terminal rear enclosure',(cx,11,3.4),(width,.5,6.8),'cloud_stone',.04,True)
  k.box('Terminal visitor boarding desk',(cx,5,1.0),(width*.55,1.4,2),'wood',.09,True)
  for x in[cx-3,cx+3]:k.box('Terminal usable long waiting bench',(x,0,.55),(4,.7,1.1),'wood_dark',.08)
  verts=[];faces=[];nx=18;ny=10
  for i in range(nx+1):
   u=i/nx;x=s*(6+width*u)
   for j in range(ny+1):v=j/ny;verts.append((x,-12+25*v+5*u*u,8+(height-8)*u**.7+4*math.sin(v*math.pi)*(1-u*.4)))
  for i in range(nx):
   for j in range(ny):a=i*(ny+1)+j;faces.append((a,a+1,a+ny+2,a+ny+1))
  o=k.mesh('Actual asymmetric curved airport wing',verts,faces,'sky_canvas',True);o.modifiers.new('Visible wing sandwich edge','SOLIDIFY').thickness=.20
  for i in range(0,nx+1,3):k.tube('Wing bronze standing seam',[verts[i*(ny+1)+j]for j in range(ny+1)],.055,'bronze',8)
  k.tube('Wing sculpted perimeter bronze lip',[verts[j]for j in range(ny+1)]+[verts[i*(ny+1)+ny]for i in range(1,nx+1)]+[verts[nx*(ny+1)+j]for j in range(ny-1,-1,-1)],.16,'bronze',10)
  k.sign('Air terminal visitor front','BOARDING'if s<0 else'SKY CHARTS',(cx,-10.5,7.6),width-2,.50)
  for xx in[cx-3,cx+3]:shop_lamp(k,'Terminal actual warm wall lantern',(xx,-10.4,4.3))
 k.arch('Monumental flight-through aperture',(0,0,0),12,24,2,'bronze',.9,42,True)
 for yy in[-2,2]:k.glow('Night air corridor constellation rim',[(-6.95*math.cos(i/40*math.pi),yy,13.44+11.4*math.sin(i/40*math.pi)**.8)for i in range(41)],.065)
 # A real open drum gallery with oculus, radial roof ribs and an open telescope.
 cx,cn=11,7
 k.lathe('Observatory actual lower bearing gallery floor',(cx,cn,8),[(7,0),(7,.35)],'bronze',48)
 for sx in[-1,1]:
  for sn in[-1,1]:k.column('Observatory visible full-height lower support',(cx+sx*4.8,cn+sn*4.8,0),8,.33,'cloud_stone')
 for i in range(12):
  a=i/12*TAU;k.column('Observatory open colonnade',(cx+6*math.cos(a),cn+6*math.sin(a),8),13,.22,'cloud_stone')
 k.lathe('Observatory copper roof drum',(cx,cn,21),[(7,-.4),(7.3,0),(7.3,.5),(6.7,.8)],'bronze',64)
 profile=[(6.7,0),(6.4,2),(5.4,4.3),(3.6,6),(1.7,6.8)]
 # Skin has no top cap: the two-metre telescope oculus is an actual hole.
 vs=[(cx+r*math.cos(j/64*TAU),cn+r*math.sin(j/64*TAU),21.8+h)for r,h in profile for j in range(64)];fs=[]
 for i in range(len(profile)-1):
  for j in range(64):a=i*64+j;b=i*64+(j+1)%64;fs.append((a,b,b+64,a+64))
 dome=k.mesh('Open ribbed observatory half dome',vs,fs,'slate',True);dome.modifiers.new('Actual copper dome thickness','SOLIDIFY').thickness=.16
 for j in range(12):a=j/12*TAU;k.tube('Observatory radial copper roof rib',[(cx+r*math.cos(a),cn+r*math.sin(a),21.9+h)for r,h in profile],.065,'bronze',8)
 k.lathe('Telescope central bearing pedestal',(cx,cn,21.8),[(.9,0),(.9,.25),(.4,.55),(.4,1.4)],'iron',20)
 k.tube('Observatory physically seated telescope',[(cx,cn,22),(cx-.5,cn-.6,28),(cx-1.1,cn-1.3,33)],.46,'bronze',24)
 k.torus('Telescope real open lens rim',(cx-1.1,cn-1.3,33),.49,.09,'bronze',axis='Z',segments=40);k.lathe('Actual telescope glass lens',(cx-1.1,cn-1.3,33),[(.40,0),(.40,.018)],'glass',40)
 k.sign('Monumental airport name','CLOUDWING TERMINAL',(0,-3,16),15,.65)

def forest(k):
 visitor_front(k,'ANTLERHEART PALACE','#84cdb1');k.deck('Tree palace hollow hall ground floor',(0,0,.05),22,20,'wood',.35)
 segments=64;levels=18;verts=[];faces=[]
 for i in range(levels+1):
  h=i/levels*22;r=8.3-2.2*i/levels
  for j in range(segments):a=j/segments*TAU;rr=r*(1+.09*math.cos(a*9-h*.10));verts.append((rr*math.cos(a),rr*math.sin(a),h))
 for i in range(levels):
  for j in range(segments):
   a=(j+.5)/segments*TAU;delta=math.atan2(math.sin(a+math.pi/2),math.cos(a+math.pi/2));h=i/levels*22;x=verts[i*segments+j][0];door=abs(delta)<.48 and h<5.2+2.6*math.sqrt(max(0,1-(x/3.7)**2));upper_door=abs(math.atan2(math.sin(a-math.pi),math.cos(a-math.pi)))<.27 and 11<h<16.6
   if door or upper_door:continue
   aa=i*segments+j;bb=i*segments+(j+1)%segments;faces.append((aa,bb,bb+segments,aa+segments))
   if h<17:
    q=[k.point(verts[index])for index in[aa,bb,bb+segments,aa+segments]];pad=.45;k.record_solid('Actual trunk wall segment',[p+Vector((sx*pad,sn*pad,0))for p in q for sx in[-1,1]for sn in[-1,1]])
 trunk=k.mesh('Sculpted hollow spiral-barked palace trunk',verts,faces,'bark',True);trunk.modifiers.new('Actual hollow bark wall and door reveals','SOLIDIFY').thickness=.55
 k.arch('Organic root portal',(0,-7.6,.05),7.2,8.0,1.1,'bark',.6,38,True)
 # Distinct cathedral roots remain beside the 7m opening, never across it.
 for j in range(10):
  a=j/10*TAU
  if math.sin(a)<-.75 or abs(a-math.pi)<.2:continue
  pts=[(18*math.cos(a),15*math.sin(a),0),(12*math.cos(a+.05),10*math.sin(a+.05),1),(8*math.cos(a+.12),7*math.sin(a+.12),7),(6*math.cos(a+.2),6*math.sin(a+.2),14)];k.tube('Palace load-bearing winding root',pts,[.7,1.3,1.7,1.1],'bark',16,True)
 for j in range(11):
  a=j/11*TAU;tip=(27*math.cos(a),17*math.sin(a),30+5*math.sin(a*3));pts=[(5*math.cos(a),5*math.sin(a),16),(11*math.cos(a+.1),8*math.sin(a+.1),25),(19*math.cos(a-.08),13*math.sin(a-.08),29),tip];k.tube('Giant antler bough',pts,[1.8,1.35,.65,.16],'bark',16)
  for s in[-1,1]:k.tube('Forked antler crown tine',[pts[2],(tip[0]+s*3,tip[1]+s*2,tip[2]+4),(tip[0]+s*2,tip[1]+s*4,tip[2]+8)],[.45,.24,.035],'bark',12)
  k.leaf_cluster('Layered living canopy cluster',(tip[0]*.8,tip[1]*.8,tip[2]+1),(8,6,4.4),j)
  # Small leaf sprays break the contour without hundreds of thousands of cards.
  for t in range(8):
   ang=a+t/8*TAU;p=Vector((tip[0]*.8+7*math.cos(ang),tip[1]*.8+5*math.sin(ang),tip[2]+1));side=Vector((math.cos(ang),math.sin(ang),.25));v=[p,p+side*.8+Vector((0,0,.45)),p+side*1.7,p+side*.8-Vector((0,0,.45))];k.mesh('Individual broad silhouette leaf',v,[(0,1,2,3)],'leaf_gold'if j%4==0 else'leaf_green',True)
 # Interior room has shelves, a real counter, an upper gallery and staircase.
 for x in[-4.6,4.6]:
  k.box('Hollow hall live-edge visitor counter',(x,2,1.0),(3.1,1.2,2),'wood',.12,True)
  for z in[2.8,3.8,4.8]:k.box('Tree library actual shelf',(x,4,z),(3.4,.7,.12),'wood_dark',.025)
  for z in[2.8,3.8]:
   for j in range(8):k.box('Individual forest herb folio',(x-1.3+j*.35,4,z+.3),(.22,.45,.6),'cloth'if j%3 else'ivory',.025)
 k.deck('Hollow palace upper interior gallery',(0,1,12),12,8,'wood',.3);k.rail('Upper tree gallery open overlook',[(-6,-3,12),(-3,-3,12),(0,-3,12),(3,-3,12),(6,-3,12)])
 for i in range(96):
  a=math.pi+i/96*TAU;x,n=15*math.cos(a),15*math.sin(a)
  with k.frame((x,n,i/96*12),a):k.deck('Actual spiral stair tread '+str(i),(0,0,.125),2.4,1.04,'wood',.16)
 k.rail('Spiral stair outer continuous rail',[(16.2*math.cos(math.pi+i/32*TAU),16.2*math.sin(math.pi+i/32*TAU),i/32*12)for i in range(33)])
 k.deck('Actual external stair-to-gallery landing',(-10,0,12),12,3,'wood',.3)
 with k.frame((-7.2,0,12),-math.pi/2):k.arch('Real upper west tree gallery doorway',(0,0,0),3.2,4.2,.7,'wood',.3,20,True)
 for side in[-1,1]:
  x=side*14;canopy=8.5 if side>0 else 5.2;k.deck('Forest visitor shop porch',(x,-11,.06),8,10,'wood',.3)
  for xx in[x-3,x+3]:k.column('Root-supported apothecary canopy',(xx,-16,0),canopy,.23,'wood')
  k.roof('Carved leaf-shaped visitor awning',(x,-11,canopy),9.5,11,2.8,'wood_dark','swept');k.box('Forest shop visible display counter',(x,-11,1),(6,1.2,2),'wood',.08,True);k.sign('Forest visitor shop fascia','HERBARIUM'if side<0 else'MASK STUDIO',(x,-16.3,4.5),7.5,.39)
  if side>0:
   for xx in[x-2.8,x+2.8]:k.tube('Raised awning suspended sign chain',[(xx,-16.3,canopy),(xx,-16.3,5.1)],.035,'iron',6)
 k.sign('Forest palace main name','ANTLERHEART',(0,-8.3,9.5),12,.65)
 for x in[-4.3,4.3]:shop_lamp(k,'Tree entrance actual lantern',(x,-7.5,4.5))
 for j in range(9):
  a=math.pi+j/8*math.pi
  if abs(math.cos(a))<.5 and math.sin(a)<0:continue
  points=[]
  for aa,h in[(a-.025,2.5),(a+.025,3.3),(a-.025,4)]:r=(8.3-2.2*h/22)*(1+.09*math.cos(aa*9-h*.10))+.04;points.append((r*math.cos(aa),r*math.sin(aa),h))
  k.glow('Night rune follows actual bark instead of floating in door',points,.055,'green_rune')
 k.tube('Library actual suspended lantern chain',[(0,1,12),(0,1,8.0)],.045,'iron',8)
 k.lathe('Library pendant open lower metal rim',(0,1,6.8),[(.5,0),(.5,.15),(.38,.2)],'bronze',16);k.lathe('Library pendant separate weather cap',(0,1,7.8),[(.58,0),(.58,.12),(.12,.3),(.06,.4)],'bronze',16)
 for j in range(8):
  a=j/8*TAU;k.tube('Library pendant actual cage mullion',[(.46*math.cos(a),1+.46*math.sin(a),6.99),(.46*math.cos(a),1+.46*math.sin(a),7.85)],.035,'bronze',6)
 k.lathe('Library pendant transparent glazing',(0,1,7.02),[(.43,0),(.43,.75),(.405,.75),(.405,0)],'glass',32);k.lathe('Library pendant visible warm luminous core',(0,1,7.10),[(.30,0),(.30,.5)],'window_glow',16)
 k.light('tree-interior',(0,1,7.45),'#dfc697',150,100)
 for x in[-4.6,4.6]:
  k.lathe('Forest library real reading lamp',(x,3.1,3.25),[(.2,0),(.25,.08),(.12,.2),(.12,.7)],'bronze',12);k.lathe('Reading lamp glass shade',(x,3.1,3.9),[(.24,0),(.18,.25)],'window_glow',12);k.light('library-reading-'+str(x),(x,2.9,3.9),'#edc899',45,35)

def underground(k):
 visitor_front(k,'OBSIDIAN HEART FORGE','#ff9d53');k.deck('Furnace fortress bearing platform',(0,0,.02),36,26,'basalt',3.2)
 # Six-sided mineral masonry, monumental industrial vault; not a stone castle.
 for side in[-1,1]:
  for bay in range(4):
   x=side*(9+bay*2.3)
   for level in range(7):k.lathe('Individual stacked basalt hex course',(x,8,level*2.8),[(1.45,0),(1.55,.2),(1.55,2.45),(1.35,2.7)],'basalt',6,True)
  for n in[-8,-2,4]:
   k.tube('Forge massive inclined vault rib',[(side*16,n,0),(side*16,n,11),(side*10,n,19),(0,n,25)],1.0,'basalt',6,True)
   k.tube('Forge clamped bronze structural seam',[(side*16,n-.2,10),(side*10,n-.2,19),(0,n-.2,25.3)],.12,'bronze',8)
  for n in[-7,1,8]:
   k.hall_bay('Furnace side tall open vent',(side*14,n,0),4.5,12,'basalt',True)
  k.box('Furnace side bearing plinth',(side*15,0,1),(4,26,2),'basalt',.13,True)
 # An open 10m throat with true sides and lintels retains traversability.
 for side in[-1,1]:
  k.box('Furnace portal sculpted buttress',(side*7,-11,7),(3,4,14),'basalt',.18,True)
  k.tube('Furnace front hexagon upper portal rib',[(side*7,-11,13),(side*4.5,-11,18),(0,-11,21)],.85,'basalt',6,True)
  k.glow('Night furnace carved lintel',[ (side*6.9,-13.05,12),(side*4.3,-13.05,17.4),(0,-13.05,20)],.09,'forge_glow')
 k.ramp('Actual visitor forge bridge ramp',[(0,-22,.035),(0,-14,1.05),(0,-3.5,1.05)],6,'iron')
 for side in[-1,1]:
  k.rail('Forging bridge industrial guardrail',[(side*3,-14,1.05),(side*3,-8,1.05),(side*3,-3.5,1.05)],1.1,'iron')
  k.phase='night';k.box('Deep glowing furnace process channel',(side*6,0,.06),(3,22,.12),'forge_glow',.01);k.phase='shared'
  for n in[-8,-3,2,7]:k.box('Process channel black iron grate',(side*6,n,.13),(3.3,.20,.17),'iron',.02)
 k.rail('Furnace viewing bridge terminal safety barrier',[(-3,-3.5,1.05),(0,-3.5,1.05),(3,-3.5,1.05)],1.1,'iron')
 # Heat core has a real open mouth, concentric metal bands and pierced louvers.
 for j in range(20):
  a=j/20*TAU
  if math.sin(a)<-.6:continue
  k.tube('Furnace core ribbed shell stave',[(5*math.cos(a),5+5*math.sin(a),1),(5.5*math.cos(a),5+5.5*math.sin(a),11),(4*math.cos(a),5+4*math.sin(a),18)],.58,'iron',8,True)
 for z in[2,6,10,15]:k.torus('Furnace core bronze tension ring',(0,5,z),5.2,.22,'bronze',axis='Z',segments=48)
 k.lathe('Furnace real concave crucible',(0,7,1.2),[(3.4,0),(3.6,.4),(3.7,3.1),(3.2,3.1),(2.9,1)],'iron',40)
 k.phase='night';k.lathe('Furnace actual shallow hot surface',(0,7,4.15),[(2.95,0),(2.95,.08)],'forge_glow',40)
 for j in range(3):k.tube('Glowing helical furnace induction coil',[(2.1*math.cos(i/64*TAU),7+2.1*math.sin(i/64*TAU),5+j*2.8+i/64*1.2)for i in range(65)],.10,'forge_glow',8)
 k.phase='shared'
 for j in range(12):
  a=j/12*TAU
  with k.frame((2.4*math.cos(a),7+2.4*math.sin(a),4.4),a):k.box('Individual blackened forge billet',(0,0,1.5),(.55,.8,3.0),'slate',.07)
 for x in[-11,11]:
  k.lathe('Hollow hexagonal exhaust stack',(x,5,17),[(2.2,0),(2.1,9.3),(1.7,9.3),(1.7,.1)],'basalt',6)
  for z in[18,22,26]:k.torus('Chimney bronze reinforcing band',(x,5,z),2.05,.13,'bronze',axis='Z',segments=24)
  for j in range(15):k.torus('Overhead individual chain link',(x,-3,21-j*.55),.34,.085,'iron',axis='X'if j%2 else'Y',segments=16,sides=6)
  k.box('Suspended forge hammer',(x,-3,11.7),(3.4,1.8,2),'iron',.16)
  k.box('Visitor metallurgy demonstration counter',(x,-7,1),(5,1.5,2),'basalt',.08,True);k.sign('Forge visitor front','ALLOY LAB'if x<0 else'RELIC REPAIR',(x,-9.2,4.2),7,.36)
 k.sign('Forge main monument name','OBSIDIAN HEART',(0,-12.8,14.2),13,.60,'ivory');k.light('vault',(0,-7,9),'#ffb779',55,35);k.light('furnace-inner',(0,3,8),'#ff8f45',75,30)

def urban_tower(k,name,p,w,d,h,mat='urban_stone'):
 x,n,z=p;levels=math.floor(h/4.2)
 for i in range(levels):
  floor=z+i*4.2;shift=.45*math.sin(i*1.7)
  k.deck(name+' actual floor slab',(x+shift,n,floor+.12),w+.5,d+.5,'urban_stone',.35)
  for s in[-1,1]:
   xx=x+s*(w/2-.3)+shift
   if name.startswith('West')and i==3:
    # The raised public street genuinely passes through this floor; its two
    # lateral door openings are structural gaps, not glazing laid over a wall.
    for lo,hi in[(n-d/2,.2),(3.8,n+d/2)]:k.box(name+' sky-street door side masonry',(xx,(lo+hi)/2,floor+2.05),(.6,hi-lo,4.1),mat,.04,True)
    k.box(name+' sky-street lateral door lintel',(xx,2,floor+3.8),(.6,3.6,.6),mat,.04,True)
   else:k.box(name+' rear and return wall',(xx,n,floor+2.05),(.6,d,4.1),mat,.04,True)
  k.box(name+' rear depth wall',(x+shift,n+d/2,floor+2.05),(w,.5,4.1),mat,.04,True)
  for j in range(4):
   xx=x-w/2+(j+.5)*w/4+shift;k.hall_bay(name+' individual recessed window bay',(xx,n-d/2,floor),w/4,4.1,mat,door=i==0 and j in[1,2])
   if i>0 and(i+j)%5==0:
    phase=k.phase;k.phase='night';k.box(name+' actual lit room beyond recessed glass',(xx,n-d/2+.32,floor+2.25),(w/4-1.3,.035,2.05),'window_glow',.01);k.phase=phase
  for j in range(5):k.box(name+' projecting facade blade',(x-w/2+j*w/4+shift,n-d/2-.4,floor+2),(.12,.55,4),'violet_steel',.025)
  if i%3==1:
   k.deck(name+' open cantilever balcony',(x+shift,n-d/2-1.4,floor+.15),w+1,3.2,'iron',.28);k.rail(name+' balcony safety rail',[(x-w/2,n-d/2-2.8,floor+.15),(x,n-d/2-2.8,floor+.15),(x+w/2,n-d/2-2.8,floor+.15)],1.05,'iron')
 k.deck(name+' actual roof terrace',(x,n,z+levels*4.2+.15),w+.8,d+.8,'iron',.45)
 for xx in[x-w/2+1,x+w/2-1]:k.box(name+' rooftop plant trough',(xx,n,z+levels*4.2+.6),(1.5,d-2,.9),'urban_stone',.07)

def anime(k):
 visitor_front(k,'RIFT QUARTER GUILD','#bf94ef');k.deck('Rift public courtyard floor',(0,0,.05),52,38,'paving',.6)
 urban_tower(k,'West shifted urban guild tower',(-16,3,0),16,24,46)
 urban_tower(k,'East interrupted urban guild tower',(17,0,0),17,25,34)
 # A separate upper room spans the courtyard, with its own open slit facade.
 urban_tower(k,'Suspended upper street volume',(0,8,26),27,13,12,'violet_steel')
 for x in[-10,10]:k.tube('Suspended volume tension hanger',[(x,6,38),(x,6,23)],.22,'iron',12)
 k.deck('Sky street lower traversable bridge',(0,2,13),33,5,'iron',.55);k.rail('Suspended street front guardrail',[(-16,-.5,13),(-8,-.5,13),(0,-.5,13),(8,-.5,13),(16,-.5,13)],1.2,'iron')
 # Broken planar volumes frame a genuine open ground rift, no opaque portal box.
 for s in[-1,1]:
  pts=[(s*6,-13,0),(s*5,-12,6),(s*7,-11,13),(s*5,-10,20),(s*7,-9,27)]
  k.tube('Sculpted split-dimensional spine',pts,[.65,.55,.8,.55,.30],'violet_steel',8,True);k.glow('Night fractured dimensional edge',[(x-s*.35,n-.45,z)for x,n,z in pts],.11,'rift_glow')
  for i in range(8):
   z=2+i*3;x=s*(7+.3*math.sin(i));k.box('Rift inset dimensional facade glyph',(x,-13,z),(.45,.09,1.2),'bronze',.025)
  for j in range(4):
   with k.frame((s*13,-17,j*1.25),s*.10):k.box('Contemporary angled visitor shop canopy',(0,0,3),(8,3,.28),'iron',.05)
  k.box('Rift street actual shop counter',(s*14,-15,1),(7,1.5,2),'wood_dark',.09,True)
  shop_lamp(k,'Rift guild warm visitor lantern',(s*10,-14,4.3))
  k.sign('Modern visitor shop front','COSPLAY DEPOT'if s<0 else'RIFT TRANSIT',(s*14,-18.2,4.2),10,.43,'ivory')
 # Actual public stair up to the lower hanging street; 13m rise/52 treads.
 k.stairs('Courtyard external sky-street staircase',(-27,-23,0),3.4,25,13,52,'iron')
 k.deck('External stair actual upper access landing',(-22,2,13),14,4,'iron',.45)
 k.rail('External stair upper landing north edge',[(-29,4,13),(-22,4,13),(-15,4,13)],1.1,'iron')
 k.rail('Upper landing south edge leaves actual stair access',[(-24.9,0,13),(-20,0,13),(-15,0,13)],1.1,'iron')
 k.sign('Dimensional guild main sign','RIFT QUARTER',(0,-13.5,9.5),14,.67,'ivory');k.light('rift-courtyard',(0,-8,7),'#bd96ee',26)

BUILDERS={'sky':sky,'forest':forest,'underground':underground,'anime':anime}

def build(region):
 site=next(s for s in PLAN['sites']if s['id']==region);k=WildKit(site);BUILDERS[region](k);bpy.context.view_layer.update()
 for o in k.objects:
  matrix=o.matrix_world.copy();o.parent=k.roots[o['wildPhase']];o.matrix_parent_inverse=Matrix.Identity(4);o.matrix_world=matrix
 # Keep full-resolution used maps packed in the editable original. Unused
 # library materials are excluded rather than duplicating their whole texture set.
 used={m for o in k.objects for m in o.data.materials if m}
 for material in list(bpy.data.materials):
  if material not in used:bpy.data.materials.remove(material)
 for image in list(bpy.data.images):
  if image.users==0:bpy.data.images.remove(image)
  elif image.source=='FILE':image.pack()
 source=k.out/'editable.blend';previous=k.out/'report.json'
 if source.exists():
  old=sha(source)
  if not previous.exists()or json.loads(previous.read_text(encoding='utf-8')).get('sourceSha256')!=old:raise RuntimeError('Manual source changed; preserve before regeneration')
  history=k.out/'history';history.mkdir(exist_ok=True);archive=history/(old+'-editable.blend')
  if not archive.exists():shutil.copy2(source,archive)
 bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(source));source_sha=sha(source)
 textures=runtime_textures(k.objects,k.out/'runtime-textures');deps=bpy.context.evaluated_depsgraph_get();buckets={}
 for o in k.objects:
  data=bpy.data.meshes.new_from_object(o.evaluated_get(deps),depsgraph=deps);data.transform(o.matrix_world);centre=sum((v.co for v in data.vertices),Vector())/max(1,len(data.vertices));material=data.materials[0]
  key=(o['wildPhase'],material.name,math.floor(centre.x/20),math.floor(centre.y/20),o.get('runtime_camera_occluder',True));buckets.setdefault(key,[]).append(data)
 col=bpy.data.collections.new('RUNTIME_WILD_SPATIAL_BATCHES');bpy.context.scene.collection.children.link(col);selection=list(k.roots.values());triangles=0
 for i,(key,parts)in enumerate(buckets.items()):
  bm=bmesh.new();data=bpy.data.meshes.new('Wild material spatial batch')
  for part in parts:bm.from_mesh(part)
  bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(bpy.data.materials[key[1]])
  for polygon in data.polygons:polygon.material_index=0
  data.calc_loop_triangles();triangles+=len(data.loop_triangles);o=bpy.data.objects.new('WILD_'+region+'_'+key[0]+'_'+str(i),data);col.objects.link(o);o.parent=k.roots[key[0]];o['wildRegion']=region;o['wildPhase']=key[0];o['runtime_camera_occluder']=key[4];o['authoring']='Blender';o['visual_approval']='pending';selection.append(o)
 bpy.ops.object.select_all(action='DESELECT')
 for o in selection:o.select_set(True)
 staging=OUT/'staging';staging.mkdir(exist_ok=True);target=staging/('landmark-'+region+'.glb');bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False,export_cameras=False,export_lights=False)
 bounds=[o.matrix_world@Vector(v)for o in k.objects for v in o.bound_box]
 layout={'schemaVersion':1,'id':'landmark-'+region,'region':region,'name':site['name'],'status':'Blender authored staged draft; runtime and visual approval pending','visualApproval':False,'runtimeIntegrated':False,'nativeOrigin':site['center'],'arrivalYaw':0,'coordinates':PLAN['coordinates'],'source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'sharedNodes':[k.roots['shared'].name],'nightNodes':[k.roots['night'].name],'dayNodes':[],'colliders':k.solids,'walkSurfaces':k.surfaces,'markers':k.markers,'lightMarkers':k.lights,'authoredPaths':k.paths,'nativeBounds':{axis+end:fn(p[i]for p in bounds)for i,axis in enumerate(['X','N','H'])for end,fn in[('Min',min),('Max',max)]},'sourceCredits':PLAN['sourceCredits'],'sharedTerrainSha256':PLAN['terrain']['sha256'],'sharedSurfaceRulesSha256':PLAN['terrain']['rulesSha256']}
 write(k.out/'layout.json',layout);write(staging/(region+'-layout.json'),layout)
 report={**{key:layout[key]for key in['source','sourceSha256','runtime','runtimeSha256','runtimeIntegrated','visualApproval','nativeBounds']},'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'runtimeBytes':target.stat().st_size,'sourceMeshObjects':len(k.objects),'runtimeBatches':len(buckets),'runtimeTriangles':triangles,'colliders':len(k.solids),'walkSurfaces':len(k.surfaces),'textures':textures,'rendered':[],'notes':['Built in Blender with real open passages, interior depth, separate night mesh roots and actual walkable connectors.','No original editable scene, runtime pack, public snapshot or manifest was overwritten.','Standalone source and export are drafts, not user-approved art or proof of browser integration.']};write(k.out/'report.json',report)
 print('WILD_STAGED',region,json.dumps({'meshes':len(k.objects),'batches':len(buckets),'triangles':triangles,'bytes':target.stat().st_size,'sha256':layout['runtimeSha256']}),flush=True)

def render(region):
 directory=OUT/region;report=json.loads((directory/'report.json').read_text(encoding='utf-8'));assert sha(ROOT/report['source'])==report['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/report['source']));site=next(s for s in PLAN['sites']if s['id']==region);origin=Vector(site['center'])
 # Context is imported for review only, never saved or re-exported into this pack.
 bpy.ops.import_scene.gltf(filepath=str(ROOT/'assets/world-v1/regions'/f'{region}.glb'))
 with bpy.data.libraries.load(str(ROOT/'assets/production/world-v1/terrain/editable-visual-v2.blend'),link=False)as(src,dst):dst.collections=[n for n in src.collections if n.startswith('WORLD_V1_TERRAIN_')]
 for col in dst.collections:bpy.context.scene.collection.children.link(col)
 scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=args.samples;scene.cycles.use_denoising=True;scene.render.resolution_x=1280;scene.render.resolution_y=800;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX'
 if args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for device in prefs.devices:device.use=device.type!='CPU'
  scene.cycles.device='GPU'
 world=bpy.data.worlds.new('Wild regional architectural review world');world.use_nodes=True;scene.world=world;background=world.node_tree.nodes.get('Background')
 sun_data=bpy.data.lights.new('Wild architectural review sunlight','SUN');sun=bpy.data.objects.new(sun_data.name,sun_data);scene.collection.objects.link(sun);sun.rotation_euler=(.5,-.4,-.6);sun_data.angle=.08
 data=bpy.data.cameras.new('Wild review camera');camera=bpy.data.objects.new(data.name,data);scene.collection.objects.link(camera);scene.camera=camera;data.clip_end=1800
 fill_data=bpy.data.lights.new('Wild review soft entrance fill','AREA');fill=bpy.data.objects.new(fill_data.name,fill_data);scene.collection.objects.link(fill);fill_data.size=22
 views={'overall':((-48,-68,27),(0,0,20),26),'close':((8,-24,5),(0,-2,8),28)}
 if region=='sky':views={'overall':((-45,-66,22),(0,0,17),30),'close':((7,-27,5),(0,-1,12),28)}
 if region=='forest':views['close']=((1,-14,2.2),(0,0,4.5),24)
 if region=='underground':views={'overall':((28,-30,19),(0,1,12),25),'close':((7,-25,4),(0,-3,12),25)}
 for name,(p,target,lens)in views.items():
  camera.location=origin+Vector(p);aim=origin+Vector(target);camera.rotation_euler=(aim-camera.location).to_track_quat('-Z','Y').to_euler();data.lens=lens;fill.location=origin+Vector((0,-20,15));fill.rotation_euler=(aim-fill.location).to_track_quat('-Z','Y').to_euler()
  for mode in['day','night']:
   night=mode=='night'
   for o in bpy.data.objects:
    if o.get('wildPhase')=='night':o.hide_render=not night
    if o.type=='LIGHT'and o.get('wildNightLight'):o.data.energy=o['nightEnergy']if night else o.get('dayEnergy',0)
   background.inputs['Color'].default_value=(.035,.05,.09,1)if night else(.38,.47,.6,1);background.inputs['Strength'].default_value=.5 if night else .65;sun_data.energy=.35 if night else 2.2;sun_data.color=(.42,.60,1)if night else(1,.83,.66);fill_data.energy=3500 if night else 400;fill_data.color=(.42,.58,1)if night else(1,.84,.66)
   if region=='underground':sun_data.energy=0;fill_data.energy=1800 if night else 2600;fill_data.color=(1,.45,.18)if night else(.65,.75,1)
   destination=directory/(name+'-'+mode+'.png');scene.render.filepath=str(destination);bpy.ops.render.render(write_still=True);report['rendered']=[r for r in report['rendered']if not(r['view']==name and r['mode']==mode)];report['rendered'].append({'view':name,'mode':mode,'path':destination.relative_to(ROOT).as_posix(),'sha256':sha(destination),'actualBlenderRender':True,'sourceSha256':report['sourceSha256'],'context':'Existing regional GLB and terrain appended for context only; not a game capture.'});write(directory/'report.json',report)
 print('WILD_RENDERED',region,flush=True)

for region in args.regions.split(','):
 if not args.render_only:build(region)
 if args.render or args.render_only:render(region)
