"""G walk-in rooms: original detailed shell derivatives plus authored furnishings.

Only interiors-g is written. Frozen F sources are opened read-only and copied.
Coordinates remain native east/north/up until glTF's single Y-up conversion.
"""
from pathlib import Path
import bpy,bmesh,sys,json,math,hashlib,struct,argparse,importlib.util,copy
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'))
from world_v1_common_support import runtime_textures
from world_v1_region_kit import RegionKit,C
P=argparse.ArgumentParser();P.add_argument('--patch-only',action='store_true');P.add_argument('--props-only',action='store_true');P.add_argument('--render-only',action='store_true');P.add_argument('--gpu',action='store_true');P.add_argument('--ids',nargs='+');P.add_argument('--samples',type=int,default=16);args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
OUT=ROOT/'assets/production/world-v1/interiors-g';PLAN=json.loads((OUT/'plan.json').read_text(encoding='utf-8'));TAU=math.tau
def sha(p):
 with Path(p).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def write(p,v):Path(p).parent.mkdir(parents=True,exist_ok=True);Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def game(p):return{'x':float(p[0]),'y':float(p[2]),'z':float(-p[1])}
def rp(r,p):return Vector(r['centerNative'])+Matrix.Rotation(r['yawNative'],3,'Z')@Vector(p)
def bb(points):return{f'{side}{axis}':float(fn(p[i]for p in points))for i,axis in enumerate(['X','N','H'])for side,fn in[('min',min),('max',max)]}
def gamebounds(b):return{'minX':b['minX'],'maxX':b['maxX'],'minY':b['minH'],'maxY':b['maxH'],'minZ':-b['maxN'],'maxZ':-b['minN']}
def hit(a,b,pad=0):return all(a['min'+k]<b['max'+k]+pad and a['max'+k]>b['min'+k]-pad for k in['X','N','H'])
def source_key(o):return next((o.get(k)for k in['arrivalMode','wildPhase','civicMode','lifePhase']if o.get(k)), 'shared')
def load_f_kit():
 argv=sys.argv;sys.argv=[argv[0]]
 try:
  spec=importlib.util.spec_from_file_location('interior_f_authoring_helpers',ROOT/'tools/world-v1-build-interiors-f.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m.Kit
 finally:sys.argv=argv
BaseKit=load_f_kit()
class Kit(BaseKit):
 def __init__(self):
  super().__init__();self.id='interiors-g';self.out=OUT;self.col.name='G_WALK_IN_ROOM_FURNISHINGS_EDITABLE';self.current_room=None
  for key,color in[('g_blue',(.16,.34,.60)),('g_coral',(.12,.48,.49)),('g_ember',(.59,.17,.045)),('g_moss',(.13,.33,.14)),('g_purple',(.31,.15,.50)),('g_red',(.48,.09,.085)),('g_ink',(.13,.12,.23))]:self.mat[key]=C.pbr('G_ROOM_'+key,color,.54)
 def mesh(self,*a,**kw):
  o=super().mesh(*a,**kw);o['gRoom']=self.current_room['id'];o['gRegion']=self.current_room['regionId'];o['runtime_no_batch']=False;return o
 def pivot(self,suffix,p):
  r=self.current_room;self.root=self.root_at('G_ROOM_'+r['id']+'_'+suffix,rp(r,p));self.root['gRoom']=r['id'];self.root['gRegion']=r['regionId'];self.root['runtime_no_batch']=suffix not in['STATIC','STAIRS'];return self.root
 def book(self,p,index=0):
  x,n,z=p;self.box('Thick leather book cover',(x,n,z+.025),(.46,.67,.05),'cloth'if index%2 else'wood_dark',.018);self.box('Individual visible paper block',(x,n,z+.13),(.41,.61,.18),'ivory',.014);self.box('Separate embossed book cover',(x,n,z+.24),(.46,.67,.05),'cloth'if index%2 else'wood_dark',.018)
  for y in[-.19,0,.19]:self.box('Raised bronze book spine band',(x-.23,n+y,z+.13),(.025,.055,.25),'bronze',.008)
  for h in[.07,.11,.15,.19]:self.box('Book individual page edge',(x+.21,n,z+h),(.008,.6,.005),'wood',0)
 def jar(self,p,color='g_moss'):
  x,n,z=p;self.lathe('Tapered glazed apothecary vessel',p,[(.17,0),(.24,.12),(.25,.43),(.13,.54),(.14,.62)],color,24);self.lathe('Separate turned cork',(x,n,z+.61),[(.13,0),(.15,.04),(.14,.11)],'wood',16);self.box('Recessed paper bottle label',(x,n-.245,z+.27),(.24,.012,.22),'ivory',.008)
 def lamp(self,p,color='tea'):
  x,n,z=p;self.lathe('Turned bronze reading lamp foot',p,[(.19,0),(.25,.05),(.13,.11),(.07,.18),(.07,.6)],'bronze',20);self.lathe('Shaped parchment lamp shade',(x,n,z+.6),[(.34,0),(.18,.38),(.12,.42)],'ivory',24);self.lathe('Warm emissive lamp core',(x,n,z+.61),[(.16,0),(.13,.24)],color,20)
 def shelf(self,p,w=3,books=True):
  x,n,z=p
  for side in[-1,1]:self.box('Rounded carved cabinet upright',(x+side*w/2,n,z+1.3),(.13,.42,2.6),'wood_dark',.025,True)
  self.box('Recessed cabinet panel',(x,n+.18,z+1.32),(w,.08,2.55),'wood',.018)
  for h in[.22,1.0,1.8,2.6]:
   self.box('Real shelf plank with visible eased edge',(x,n,z+h),(w+.16,.52,.1),'wood_dark',.022)
   if h>2:continue
   for i in range(max(2,int(w/.45))):
    xx=x-w/2+.25+i*.45
    if books:
     self.box('Individual upright bound folio',(xx,n,z+h+.36),(.18,.35,.64),'cloth'if i%3 else'ivory',.014);self.box('Raised spine foil panel',(xx,n-.183,z+h+.36),(.12,.016,.22),'bronze',.004)
    else:self.jar((xx,n,z+h+.05),'g_moss'if i%2 else'g_purple')
 def satchel(self,p):
  x,n,z=p;self.lathe('Rounded stitched leather postal satchel',p,[(.28,0),(.34,.08),(.33,.43),(.29,.5)],'wood_dark',24);self.box('Folded leather envelope flap',(x,n-.24,z+.35),(.55,.16,.30),'wood',.045);self.torus('Satchel brass clasp',(x,n-.33,z+.35),.07,.017,'bronze','Y',20,6)
  for dx in[-.25,.25]:self.tube('Sewn satchel shoulder strap',[(x+dx,n,z+.4),(x+dx*.7,n,z+.85),(x-dx,n,z+.4)],.025,'wood',7)
 def mask(self,p,color='g_purple'):
  x,n,z=p;v=[];f=[];nx=20;ny=10
  for i in range(ny+1):
   t=i/ny
   for j in range(nx+1):u=-1+2*j/nx;v.append((x+.36*u*math.sin(math.pi*t)**.5,n-.12*(1-u*u)*math.sin(math.pi*t),z+.12+.65*t))
  for i in range(ny):
   for j in range(nx):
    # Genuine asymmetric two eye apertures survive glTF export.
    if i in[5,6]and(j in[4,5,6]or j in[13,14,15]):continue
    a=i*(nx+1)+j;f.append((a,a+1,a+nx+2,a+nx+1))
  o=self.mesh('Sculpted masquerade mask with real eye holes',v,f,color,True);o.modifiers.new('Visible mask shell edge','SOLIDIFY').thickness=.025
  self.tube('Mask raised center nose ridge',[(x,n-.10,z+.35),(x,n-.22,z+.48),(x,n-.12,z+.57)],.025,'bronze',8)
  for side in[-1,1]:self.tube('Mask curling temple ornament',[(x+side*.27,n,z+.59),(x+side*.45,n,z+.80),(x+side*.37,n,z+.91)],.022,'bronze',8)
 def lantern(self,p,color='tea'):
  x,n,z=p;self.lathe('Pleated paper lantern actual shell',p,[(.14,0),(.27,.08),(.34,.25),(.32,.48),(.18,.60),(.14,.62)],'ivory',32)
  for i in range(12):a=i/12*TAU;self.tube('Lantern curved bamboo rib',[(x+r*math.cos(a),n+r*math.sin(a),z+h)for r,h in[(.14,0),(.27,.08),(.34,.25),(.32,.48),(.14,.62)]],.012,'bronze',5)
  for h in[0,.62]:self.torus('Separate lantern terminal collar',(x,n,z+h),.14,.025,'wood_dark','Z',24,6)
  self.lathe('Lantern warm inner candle core',(x,n,z+.12),[(.19,0),(.23,.20),(.1,.40)],color,24);self.tube('Lantern bent carrying loop',[(x-.15,n,z+.65),(x-.2,n,z+.92),(x+.2,n,z+.92),(x+.15,n,z+.65)],.017,'bronze',7)
 def shell(self,p,index):
  x,n,z=p;v=[];f=[]
  for row in range(9):
   t=row/8
   for j in range(25):a=-math.pi/2+j/24*math.pi;r=t*.48;v.append((x+r*math.sin(a),n+t*.28,z+.05+t*.5*math.cos(a)+.04*math.sin(a*16)*t))
  for i in range(8):
   for j in range(24):a=i*25+j;f.append((a,a+1,a+26,a+25))
  self.mesh('Curved nacre musical shell '+str(index),v,f,'pearl',True);self.lathe('Touchable pearl note',(x,n-.06,z+.10),[(.13,0),(.18,.08),(.13,.16)],'ivory',24)
 def part(self,p,index):
  x,n,z=p;self.lathe('Machined rotating socket base',p,[(.26,0),(.30,.08),(.26,.13)],'iron',24)
  for j in range(3):a=j/3*TAU;self.box('Three positive lock indexing marks',(x+.33*math.cos(a),n+.33*math.sin(a),z+.05),(.07,.07,.04),'ivory',.008)
  if index==0:self.torus('Curved silver repair key',(x,n,z+.20),.22,.065,'bronze','Z',24,8)
  elif index==1:
   self.lathe('Toothed copper repair key',(x,n,z+.16),[(.21,0),(.21,.12)],'bronze',8)
   for j in range(8):a=j/8*TAU;self.box('Gear key individual tooth',(x+.23*math.cos(a),n+.23*math.sin(a),z+.22),(.13,.13,.10),'bronze',.015)
  else:self.lathe('Triangular dark repair key',(x,n,z+.14),[(.28,0),(.22,.16)],'wood_dark',3)

FAMILY={'costume':'craft','paper':'craft','cargo':'delivery','book':'delivery','repair':'repair','alloy':'alloy','chart':'aim','shell':'memory','herb':'care','care':'care','recipe':'recipe','pressure':'pressure','theatre':'theatre','riddle':'riddle','parry':'parry','prism':'prism'}
def furnish(k,r):
 k.current_room=r;p=r['centerNative'];w=r['width'];d=r['depth'];s=min(1,max(.62,min(w,d)/8));r['furnitureScale']=s
 with k.frame(p,r['yawNative']):
  k.pivot('STATIC',(0,0,0));static=k.root;workn=min(d/2-1.05,1.6);r['console']=game(rp(r,(0,workn,.08)))
  r['room']=game(rp(r,(0,0,.08)));sides=min(w/2-1.05,2.1);itemn=workn-.45
  r['fixtures']={'console':r['console'],'source':game(rp(r,(-sides,itemn,.08))),'output':game(rp(r,(sides,itemn,.08))),'target':game(rp(r,(0,workn,1.43)))}
  for i in range(3):r['fixtures']['item-'+str(i)]=game(rp(r,((i-1)*min(.75,sides*.6),itemn,.08)))
  # Original shells are retained. New floors are real surfaces only where missing.
  if r.get('urbanBlock') or r['id']=='academy-clock-reading':k.deck('G actual public room floor',(0,0,.08),w-.8,d-.8,'paving',.18)
  k.table((0,workn,.08),min(3.4,w-1.4),1.15)
  k.plaque(r['name'],r['roomFunction'].split('：')[-1],(0,workn+.63,1.45));k.lamp((min(w/2-1,.95),workn+.18,1.17),{'sky':'wind','ocean':'pearl','underground':'ember','forest':'leaf','academy':'arcane','ancient':'tea','anime':'seal','common':'tea'}[r['regionId']])
  # Cabinet/set dressing is at the rear/side, leaving a supported central aisle.
  shw=min(3.2,w*.45);shelf_p=(-max(.8,w/2-shw/2-.6),d/2-.75,.08)
  if r['id']!='forest-upper-herbarium' and not r.get('serviceShelter'):k.shelf(shelf_p,shw,r['kind']in['book','chart','prism','paper'])
  family=FAMILY[r['kind']];color={'common':'g_red','sky':'g_blue','ocean':'g_coral','underground':'g_ember','forest':'g_moss','academy':'g_purple','ancient':'g_red','anime':'g_ink'}[r['regionId']]
  if family in['delivery','craft','riddle','memory','repair','recipe']:
   for i in range(3):
    xx=(i-1)*min(.75,sides*.6);k.pivot('ITEM_'+str(i),(xx,itemn,1.17));base=(xx,itemn,1.17)
    if r['kind']=='book':k.book(base,i)
    elif r['kind']=='cargo':k.satchel(base)
    elif r['kind']=='costume':k.mask(base,color)
    elif r['kind']=='paper':k.lantern(base)
    elif r['kind']=='riddle':k.lathe('Glazed inscribed riddle cup',base,[(.14,0),(.20,.22),(.16,.27),(.13,.1)],'ivory',24);k.text3d(['月','风','莲'][i],(xx,itemn-.21,1.25),.15,'bronze')
    elif r['kind']=='shell':k.shell(base,i)
    elif r['kind']=='repair':k.part(base,i)
    else:k.jar(base,['g_red','g_moss','ivory'][i])
  k.root=static
  if family=='delivery':
   k.box('Tangible archive delivery platform',(sides,itemn,.83),(1.0,1.1,.15),'wood_dark',.04);k.lathe('Heavy engraved hand stamp',(sides,itemn,1.05),[(.22,0),(.22,.09),(.10,.15),(.10,.35),(.17,.46)],'bronze',24)
  elif family=='care':
   k.lathe('Hollow washing bowl',(0,workn,1.16),[(.36,0),(.48,.1),(.50,.27),(.45,.31),(.38,.12)],'ivory',32);k.lathe('Water inside cleaning bowl',(0,workn,1.30),[(.38,0),(.38,.02)],'pearl',32)
   for xx in[-sides,sides]:
    k.lathe('Hand-thrown planting pot',(xx,itemn,.08),[(.30,0),(.42,.5),(.45,.58),(.39,.60),(.35,.18)],'wood',24)
   for i in range(8):
    x=-sides+.05*i;k.tube('Curved leaf stem',[(x,itemn,.5),(x+.1,itemn+.1,1),(x-.1,itemn+.1,1.4)],.018,'wood_dark',6);k.mesh('Serrated healthy herb leaf',[(x,itemn+.1,1),(x-.23,itemn+.12,1.25),(x,itemn+.14,1.5),(x+.20,itemn+.10,1.25)],[(0,1,2,3)],'leaf_green',True)
   k.pivot('HELD',(0,0,0));k.book((0,0,0),0);k.root=static
  elif family in['alloy','pressure','recipe']:
   k.lathe('Riveted hollow working kettle',(0,workn,1.17),[(.40,0),(.52,.15),(.52,.55),(.43,.66),(.36,.70),(.35,.19)],'iron'if family=='alloy'else'bronze',32)
   for z in[1.25,1.45,1.7]:k.torus('Separate external vessel band',(0,workn,z),.53,.026,'bronze','Z',32,6)
   for side in[-1,1]:k.torus('Turned vessel carrying handle',(side*.59,workn,1.6),.16,.035,'bronze','Y',24,6)
   k.pivot('NEEDLE',(0,workn-.55,1.55));k.tube('Readable mechanical gauge needle',[(0,workn-.57,1.55),(0,workn-.57,1.89)],.018,'ember',6);k.root=static
   k.torus('Physical pressure and temperature gauge',(0,workn-.56,1.55),.4,.04,'ivory','Y',48,8)
   for j in range(17):a=-2.1+j/16*4.2;k.tube('Engraved precision dial mark',[(.30*math.sin(a),workn-.6,1.55+.30*math.cos(a)),(.35*math.sin(a),workn-.6,1.55+.35*math.cos(a))],.009,'leaf'if 10<=j<=14 else'ivory',5)
   if family=='alloy':
    k.lathe('Shaped blacksmith anvil foot',(-1,workn,1.17),[(.24,0),(.16,.26),(.38,.36),(.41,.46)],'iron',12);k.tube('Tapered anvil horn',[(-1.3,workn,1.58),(-1.75,workn,1.62)],[.13,.03],'iron',12);k.pivot('HAMMER',(-1,workn,2.1));k.tube('Hammer turned handle',[(-1,workn,1.8),(-1,workn,2.4)],.045,'wood',10);k.box('Two-face forging hammer',(-1,workn,2.4),(.42,.21,.22),'iron',.035)
  elif family in['aim','prism']:
   k.column('Fluted optical instrument stem',(0,workn,1.17),.5,.14,'bronze')
   for axis in['X','Y','Z']:k.torus('Independently curved astrolabe ring',(0,workn,1.92),.51,.026,'bronze',axis,48,7)
   k.pivot('PRISM',(0,workn,1.92));k.lathe('Polished faceted optical crystal',(0,workn,1.6),[(.13,0),(.27,.30),(.13,.60),(0,.71)],'arcane',6)
   k.pivot('GUIDANCE',(0,1.5,1.65));k.torus('Visible star alignment guide',(0,1.5,1.65),.17,.025,'arcane','Y',32,7)
  elif family in['theatre','parry']:
   k.pivot('CORE',(0,workn,1.6));k.lathe('Floating carved seal core',(0,workn,1.2),[(.14,0),(.30,.3),(.15,.6),(0,.75)],'seal',8)
   for side in[-1,1]:k.tube('Rising shadow theatre frame',[(side*1.15,workn,1.17),(side*1.15,workn,2.7),(0,workn,3.0)],.055,'wood_dark',10)
   k.pivot('WARNING',(0,0,.04));k.torus('Projected physical rehearsal rune',(0,0,.04),1.5,.018,'seal','Z',72,6)
  k.pivot('RESULT',(sides,itemn,1.4));k.torus('Award souvenir rim',(sides,itemn,1.4),.28,.04,'bronze','Y',40,8);k.lathe('Embossed regional souvenir disc',(sides,itemn,1.18),[(.22,0),(.22,.08)],color,32)
  k.pivot('CARRY_TEMPLATE',(0,0,0));k.root['gTemplateOnly']=True
  if r['kind']=='cargo':k.satchel((0,0,0))
  elif r['kind']=='book':k.book((0,0,0))
  elif r['kind']=='costume':k.mask((0,0,0),color)
  elif r['kind']=='paper':k.lantern((0,0,0))
  elif family=='riddle':k.lathe('Carry cup source template',(0,0,0),[(.13,0),(.20,.24),(.15,.25),(.13,.10)],'ivory',24)
  else:k.jar((0,0,0),'g_moss')
  k.root=static
  # Work sockets stay away from the center doorway and from both furniture feet.
  r['npcWorkSockets']=[{'position':game(rp(r,(side*min(w/2-1,2.4),max(-.3,workn-1.5),.08))),'yaw':-r['yawNative']+side*.8,'work':'greet'if side<0 else'prepare'}for side in[-1,1]];r['npcSocket']=r['npcWorkSockets'][0]
  r['interiorBounds']=gamebounds(bb([rp(r,(x,n,z))for x in[-w/2+.3,w/2-.3]for n in[-d/2+.3,d/2-.3]for z in[.08,min(r['height'],4)]]))
  r['artNodes']={name:k.roots['G_ROOM_'+r['id']+'_'+name].name for name in['STATIC','RESULT','CARRY_TEMPLATE']};r['artNodes'].update({n.name.rsplit('_',1)[-1]:n.name for n in k.roots.values()if n.get('gRoom')==r['id']});r['available']=False
  # Only actual solid furniture gets foot collision; central space stays open.
  b=bb([rp(r,(x,workn+n,z))for x in[-min(1.7,(w-1.4)/2),min(1.7,(w-1.4)/2)]for n in[-.55,.55]for z in[.08,1.05]])
  k.solids.append({'id':'g-room:'+r['id']+':worktable','nativeBounds':b,'gameBounds':gamebounds(b)})

def add_stairs(k,r):
 levels=r.get('levels');
 if not isinstance(levels,int)or levels<2:return
 k.current_room=r;h=r['height']/levels if r.get('urbanBlock')or r['regionId']=='common'else 4.2 if r['regionId']=='anime'else 4
 # A genuine switchback has two supported flights per storey and a cut-out above.
 width=1.12 if min(r['width'],r['depth'])<9 else 1.5;length=max(2.1,min(4.4,r['depth']*.40));x=r.get('stairwellXOverride',r['width']/2-width*2-.7);n=r.get('stairwellNOverride',-min(1.8,r['depth']*.18))
 r['stairwellLocal']={'minX':x-width/2-.12,'maxX':x+width*1.5+.12,'minN':n-.12,'maxN':n+length+width+.12,'levels':levels,'storeyHeight':h};r['stairsRoutes']=[]
 with k.frame(r['centerNative'],r['yawNative']):
  k.pivot('STAIRS',(0,0,0))
  for level in range(levels-1):
   z=.08+level*h;steps=max(8,math.ceil(h/.34));k.stairs('G supported first half-flight',(x,n,z),width,length,h/2,steps,'wood_dark'if r['regionId']=='common'else'iron')
   k.deck('G switchback real intermediate landing',(x+width/2,n+length+width/2,z+h/2),width*2,width,'wood',.18)
   with k.frame((x+width,n+length,z+h/2),math.pi):k.stairs('G supported returning half-flight',(0,0,0),width,length,h/2,steps,'wood_dark'if r['regionId']=='common'else'iron')
   k.deck('G stairwell upper exit landing',(x+width,n-width/2,z+h),width,width,'wood',.18)
   pts=[]
   for j in range(steps+1):pts.append(list(rp(r,(x,n+j/steps*length,z+j/steps*h/2))))
   pts+=[list(rp(r,(x+width,n+length,z+h/2)))];pts+=[list(rp(r,(x+width,n+length-j/steps*length,z+h/2+j/steps*h/2)))for j in range(1,steps+1)];r['stairsRoutes'].append(pts)
  for level in range(1,levels):
   z=.08+level*h;hole=r['stairwellLocal'];loX=-r['width']/2+.5;hiX=r['width']/2-.5;loN=-r['depth']/2+.5;hiN=r['depth']/2-.5
   for a,b,c,d in[(loX,hole['minX'],loN,hiN),(hole['maxX'],hiX,loN,hiN),(hole['minX'],hole['maxX'],loN,hole['minN']),(hole['minX'],hole['maxX'],hole['maxN'],hiN)]:
    if b-a>.05 and d-c>.05:k.deck('G upper storey floor around real stair opening',((a+b)/2,(c+d)/2,z),b-a,d-c,'wood',.18)
   # Every level has readable use and a separate furnished landing, not empty slabs.
   sx=r.get('upperShelfX',-r['width']/2+2);sn=r.get('upperShelfN',min(r['depth']/2-1,2));k.shelf((sx,sn,z),min(2.8,r['width']*.4),True);k.lamp((sx-.5,sn-1,z+2.7),'arcane'if r['regionId']=='academy'else'tea')
   if r.get('floorSigns')=='number-only':k.text3d(str(level+1)+'层',(sx,sn-.5,z+1.5),.28,'ivory')
   else:k.plaque(r['name']+' · '+str(level+1)+'层','阅读与观景 · 楼梯可原路返回',(sx+.2,sn+.4,z+1.3))

def carve_physics(collider,cuts):
 rows=[copy.deepcopy(collider)]
 for cut in cuts:
  q=cut['bounds'];nextrows=[]
  for row in rows:
   a=row.get('nativeBounds')
   if not a:
    b=row['gameBounds'];a={'minX':b['minX'],'maxX':b['maxX'],'minN':-b['maxZ'],'maxN':-b['minZ'],'minH':b['minY'],'maxH':b['maxY']}
   if not hit(a,q):nextrows.append(row);continue
   lo={k:max(a['min'+k],q['min'+k])for k in['X','N','H']};hi={k:min(a['max'+k],q['max'+k])for k in['X','N','H']};pieces=[];cur=a.copy()
   for axis in['X','N','H']:
    if lo[axis]>cur['min'+axis]+1e-5:v=cur.copy();v['max'+axis]=lo[axis];pieces.append(v)
    if hi[axis]<cur['max'+axis]-1e-5:v=cur.copy();v['min'+axis]=hi[axis];pieces.append(v)
    cur['min'+axis]=lo[axis];cur['max'+axis]=hi[axis]
   for i,piece in enumerate(pieces):v={**row,'id':row['id']+':g-cut-'+cut['id']+'-'+str(i),'nativeBounds':piece,'gameBounds':gamebounds(piece)};nextrows.append(v)
  rows=nextrows
 return rows

def room_cuts(r):
 cuts=[]
 def cut(id,center,size):
  p=rp(r,center);size=Vector(size);matrix=Matrix.Translation(p)@Matrix.Rotation(r['yawNative'],4,'Z');bounds=bb([matrix@Vector((x,y,z))for x in[-size.x/2,size.x/2]for y in[-size.y/2,size.y/2]for z in[-size.z/2,size.z/2]]);cuts.append({'id':r['id']+'-'+id,'roomId':r['id'],'center':list(p),'size':list(size),'yaw':r['yawNative'],'bounds':bounds})
 if r.get('requiresDoorCut'):
  cut('true-door',(r.get('doorOffset',0),r.get('doorPlaneOffsetN',-r['depth']/2),1.53),(1.7 if r['regionId']=='common'else 3.1,2.2,2.9))
 if r.get('upperDoorCut'):cut('upper-public-door',r['upperDoorCut']['centerLocal'],r['upperDoorCut']['size'])
 for extra in r.get('extraCuts',[]):cut(extra['id'],extra['centerLocal'],extra['size'])
 if r.get('stairwellLocal'):
  h=r['stairwellLocal']
  for level in range(1,h['levels']):cut('stair-hole-'+str(level),((h['minX']+h['maxX'])/2,(h['minN']+h['maxN'])/2,.08+level*h['storeyHeight']),(h['maxX']-h['minX'],h['maxN']-h['minN'],.48))
 return cuts

def subtract_mesh_box(o,q):
 """Clip actual triangles with interpolated UVs; no fragile mesh Boolean solver.

 Six separating planes partition a triangle into outside pieces and a discarded
 inside remainder. Native source positions/materials/UVs remain editable.
 """
 data=o.data;data.calc_loop_triangles();world=o.matrix_world;inverse=world.inverted();rot=Matrix.Rotation(-q['yaw'],3,'Z');origin=Vector(q['center']);half=Vector(q['size'])/2;uv=data.uv_layers.active;vertices=[];faces=[];uvs=[];mats=[];smooth=[]
 def clip(poly,axis,limit,greater):
  if not poly:return[]
  result=[]
  for a,b in zip(poly,poly[1:]+poly[:1]):
   da=a[0][axis]-limit;db=b[0][axis]-limit;ina=da>=-1e-8 if greater else da<=1e-8;inb=db>=-1e-8 if greater else db<=1e-8
   if ina:result.append(a)
   if ina!=inb:
    t=da/(da-db);result.append((a[0].lerp(b[0],t),a[1].lerp(b[1],t)))
  return result
 for tri in data.loop_triangles:
  poly=[(rot@(world@data.vertices[data.loops[i].vertex_index].co-origin),Vector(uv.data[i].uv)if uv else Vector((0,0)))for i in tri.loops];pieces=[];remaining=poly
  for axis in range(3):
   for bound,inside_greater in[(-half[axis],True),(half[axis],False)]:
    outside=clip(remaining,axis,bound,not inside_greater)
    if len(outside)>=3:pieces.append(outside)
    remaining=clip(remaining,axis,bound,inside_greater)
    if not remaining:break
   if not remaining:break
  original=data.polygons[tri.polygon_index]
  for polygon in pieces:
   start=len(vertices)
   for p,tex in polygon:vertices.append(inverse@(Matrix.Rotation(q['yaw'],3,'Z')@p+origin));uvs.append(tex)
   faces.append(tuple(start+i for i in range(len(polygon))));mats.append(original.material_index);smooth.append(original.use_smooth)
 replacement=bpy.data.meshes.new(data.name+' G true aperture');replacement.from_pydata(vertices,[],faces);replacement.update()
 for material in data.materials:replacement.materials.append(material)
 layer=replacement.uv_layers.new(name=uv.name if uv else'UVMap')
 for poly,material,shading in zip(replacement.polygons,mats,smooth):
  poly.material_index=material;poly.use_smooth=shading
  for i in poly.loop_indices:layer.data[i].uv=uvs[replacement.loops[i].vertex_index]
 o.data=replacement

def patch_sources(rooms):
 patches=[]
 for asset in sorted(set(r['assetId']for r in rooms if room_cuts(r))):
  if args.ids and asset not in args.ids:continue
  source=next(s for s in PLAN['sources']if s['assetId']==asset);assert sha(ROOT/source['source'])==source['sourceSha256'];folder=OUT/'shell-derivatives'/asset;folder.mkdir(parents=True,exist_ok=True);bpy.ops.wm.open_mainfile(filepath=str(ROOT/source['source']));bpy.context.preferences.filepaths.save_version=0
  candidates=[o for o in list(bpy.data.objects)if o.type=='MESH'and not o.get('w1_library')and not o.get('runtimeBatch')and not o.name.endswith('_RUNTIME_BATCHES')and o.get('w1_region')]
  cuts=[c for r in rooms if r['assetId']==asset for c in room_cuts(r)];edited=[];removed=[]
  if asset=='common':
   for o in list(candidates):
    if o.name.startswith(('E2_shop_','E2_ticket_house_'))and any(s in o.name.lower()for s in['deep timber room back','shadowed room behind reveal']):removed.append(o.name);candidates.remove(o);bpy.data.objects.remove(o,do_unlink=True)
  for q in cuts:
   for o in list(candidates):
    bounds=bb([o.matrix_world@Vector(v)for v in o.bound_box])
    if not hit(bounds,q['bounds']):continue
    # Decorative door leaves and their hardware must actually leave the aperture.
    if all(bounds['min'+k]>=q['bounds']['min'+k]-.03 and bounds['max'+k]<=q['bounds']['max'+k]+.03 for k in['X','N','H']):removed.append(o.name);candidates.remove(o);bpy.data.objects.remove(o,do_unlink=True);continue
    subtract_mesh_box(o,q)
    edited.append(o.name)
  # Frozen sources may include old export batches: only edited source geometry is re-batched.
  bpy.ops.wm.save_as_mainfile(filepath=str(folder/'editable.blend'));source_sha=sha(folder/'editable.blend');textures=runtime_textures(candidates,folder/'runtime-textures');roots={};collection=bpy.data.collections.new('G_REPLACEMENT_EXPORT');bpy.context.scene.collection.children.link(collection)
  for phase in['shared','day','night']:
   o=bpy.data.objects.new('G_SHELL_'+asset+'_'+phase.upper(),None);collection.objects.link(o);roots[phase]=o
  export_batch(candidates,roots,collection,folder/(asset+'-g.glb'),lambda o:source_key(o))
  colliders=[];remove_ids=[]
  for c in source['colliders']:
   if asset=='common'and any(s in c['id']for s in['E2_shop_','E2_ticket_house_'])and any(s in c['id'].lower()for s in['deep timber room back','shadowed room behind reveal']):remove_ids.append(c['id']);continue
   rows=carve_physics(c,cuts)
   if len(rows)!=1 or rows[0]['id']!=c['id']:remove_ids.append(c['id'])
   colliders+=rows
  surfaces=[]
  for surface in source['walkSurfaces']:
   # Old floor surfaces crossing a stair opening are split around that real opening.
   verts=surface.get('nativeVertices');overlap=[]
   if verts:
    b=bb(verts);b['maxH']+=.01;b['minH']-=.01;overlap=[c for c in cuts if 'stair-hole-'in c['id']and hit(b,c['bounds'])]
   if not overlap:surfaces.append(surface);continue
   fake={'id':surface['id'],'nativeBounds':b,'gameBounds':gamebounds(b)}
   for row in carve_physics(fake,overlap):
    a=row['nativeBounds'];z=sum(v[2]for v in verts)/len(verts);v=[[a['minX'],a['minN'],z],[a['maxX'],a['minN'],z],[a['maxX'],a['maxN'],z],[a['minX'],a['maxN'],z]]
    if a['maxX']-a['minX']>.01 and a['maxN']-a['minN']>.01:surfaces.append({**surface,'id':row['id'],'nativeVertices':v,'gameVertices':[[p[0],p[2],-p[1]]for p in v]})
  info={'oldAssetId':asset,'newAssetId':asset+'-interiors-g','source':(folder/'editable.blend').relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'runtime':(folder/(asset+'-g.glb')).relative_to(ROOT).as_posix(),'runtimeSha256':sha(folder/(asset+'-g.glb')),'oldSource':source['source'],'oldSourceSha256':source['sourceSha256'],'replacePhysics':True,'colliders':colliders,'walkSurfaces':surfaces,'removeNodeNames':sorted(set(removed)),'editedNodeNames':sorted(set(edited)),'removeColliderIds':remove_ids,'cuts':cuts,'sharedNodes':[roots['shared'].name],'dayNodes':[roots['day'].name],'nightNodes':[roots['night'].name],'userApproved':False,'status':'Independent detailed shell derivative; aperture and source edits awaiting physical/visual review','textures':textures};write(folder/'layout.json',info);patches.append(info);print('G_SHELL_EXPORTED',asset,len(edited),len(removed),flush=True)
 if args.ids:
  for folder in(OUT/'shell-derivatives').iterdir():
   if folder.is_dir()and(folder/'layout.json').exists()and folder.name not in args.ids:patches.append(json.loads((folder/'layout.json').read_text(encoding='utf-8')))
 write(OUT/'patches.json',patches);return patches

def export_batch(objects,roots,col,target,key_fn):
 deps=bpy.context.evaluated_depsgraph_get();buckets={};assemblies={};selection=list(roots.values())
 for o in objects:
  if not o.data.polygons:continue
  key=key_fn(o);root=roots[key]
  if o.get('w1_assembly'):
   for slot,mat in enumerate(o.data.materials):
    if not mat:continue
    group=assemblies.setdefault((key,o['w1_assembly'],mat.name),{'parts':{},'poses':{}});group['parts'][(o.data.as_pointer(),slot)]=(o.data,slot);group['poses'][tuple(round(v,6)for row in o.matrix_world for v in row)]=o.matrix_world.copy()
   continue
  data=bpy.data.meshes.new_from_object(o.evaluated_get(deps),depsgraph=deps);data.transform(o.matrix_world);data.transform(root.matrix_world.inverted());material=data.materials[0]if data.materials else None
  center=o.matrix_world.translation;cell=(math.floor(center.x/64),math.floor(center.y/64))
  if material:buckets.setdefault((key,material.name,*cell),[]).append(data)
 for(rootkey,matname,cx,cn),parts in buckets.items():
  bm=bmesh.new();data=bpy.data.meshes.new('G authored material batch')
  for part in parts:bm.from_mesh(part)
  bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(bpy.data.materials[matname])
  for p in data.polygons:p.material_index=0
  o=bpy.data.objects.new(roots[rootkey].name+'_'+matname+'_'+str(cx)+'_'+str(cn),data);col.objects.link(o);o.parent=roots[rootkey];o.matrix_parent_inverse=Matrix.Identity(4);o['authoring']='Blender';o['runtime_camera_occluder']=True;selection.append(o)
 for(rootkey,assembly,matname),group in assemblies.items():
  bm=bmesh.new();data=bpy.data.meshes.new('G preserved original shared botanical '+assembly)
  for part,slot in group['parts'].values():
   sub=bmesh.new();sub.from_mesh(part);bmesh.ops.delete(sub,geom=[f for f in sub.faces if f.material_index!=slot],context='FACES');filtered=bpy.data.meshes.new('G botanical material split');sub.to_mesh(filtered);sub.free();bm.from_mesh(filtered);bpy.data.meshes.remove(filtered)
  bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(bpy.data.materials[matname])
  for p in data.polygons:p.material_index=0
  parent=bpy.data.objects.new('G_PRESERVED_INSTANCES_'+assembly+'_'+matname,None);col.objects.link(parent);parent.parent=roots[rootkey];parent['w1_role']='instanced-forest';selection.append(parent)
  for i,matrix in enumerate(group['poses'].values()):
   o=bpy.data.objects.new('G preserved shared botanical '+str(i),data);col.objects.link(o);o.parent=parent;o.matrix_world=matrix;selection.append(o)
 bpy.ops.object.select_all(action='DESELECT')
 for o in selection:o.select_set(True)
 target.parent.mkdir(parents=True,exist_ok=True);bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False,export_lights=False,export_cameras=False,export_gpu_instances=True)

def props():
 bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0;k=Kit();rooms=copy.deepcopy(PLAN['rooms'])
 for r in rooms:furnish(k,r);add_stairs(k,r);print('G_ROOM_MODELED',r['id'],flush=True)
 source=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));source_sha=sha(source);textures=runtime_textures(k.objects,OUT/'runtime-textures');target=OUT/'staging/interiors-g.glb';export_batch(k.objects,k.roots,k.col,target,lambda o:o['roomRoot']);raw=target.read_bytes();gltf=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
 layout={'id':'interiors-g','assetId':'interiors-g','source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'rooms':rooms,'colliders':k.solids,'walkSurfaces':k.surfaces,'sharedNodes':[n for n in k.roots if n.endswith('_STATIC')or n.endswith('_STAIRS')],'dayNodes':[],'nightNodes':[],'animations':[{'node':n}for n in k.roots if not n.endswith('_STATIC')and not n.endswith('_STAIRS')],'templateOnly':False,'automaticRidePlayback':False,'triangles':sum(gltf['accessors'][p['indices']]['count']//3 for m in gltf['meshes']for p in m['primitives']),'meshes':len(gltf['meshes']),'sourceObjects':len(k.objects),'textures':textures,'userApproved':False,'runtimeIntegrated':False,'classification':PLAN['classification'],'sourceCredits':['Original detailed Blender-authored G mechanisms, physical furniture and real stair geometry.','Preserves F seven indoor games and all frozen sources.','Permitted entrance-lake-v2 PBR maps reused with original credits retained.'],'status':'Authored draft; route, source render and gameplay verification pending'};write(OUT/'layout.json',layout);write(OUT/'staging/layout.json',layout);print('G_PROPS_EXPORTED',layout['triangles'],layout['meshes'],len(raw),flush=True);return rooms

if __name__=='__main__':
 if args.render_only:raise NotImplementedError('Use dedicated G source renderer after the geometry/route audit')
 rooms=json.loads((OUT/'layout.json').read_text(encoding='utf-8'))['rooms']if args.patch_only else props()
 if not args.props_only:patch_sources(rooms)
