"""Eight distinct, add-only Blender landscape/service-court drafts.

Only this batch's production directory is written. Source geometry is authored
in native X,N,H and exported once to game X,H,-N. No runtime or manifest edits.
"""
from pathlib import Path
from contextlib import contextmanager
import argparse,bpy,bmesh,datetime,hashlib,json,math,random,shutil,struct,sys
from mathutils import Matrix,Vector
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'))
from world_v1_region_kit import RegionKit,C,BOX_FACES
from world_v1_common_support import runtime_textures
OUT=ROOT/'assets/production/world-v1/lived-in-park';TAU=math.tau
P=argparse.ArgumentParser();P.add_argument('--render-only',action='store_true');P.add_argument('--gpu',action='store_true');P.add_argument('--samples',type=int,default=16);P.add_argument('--regions',default='common,sky,ocean,underground,forest,academy,ancient,anime');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
read=lambda p:json.loads(Path(p).read_text(encoding='utf-8-sig'))
write=lambda p,v:Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def sha(p):
 with Path(p).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
PLAN=read(OUT/'plan.json')
for frozen in PLAN['frozen']:assert sha(ROOT/frozen['file'])==frozen['sha256'],'Placement basis changed; revalidate before authoring'

def atlas_material():
 import numpy as np
 size=1024;tile=256;yy,xx=np.mgrid[0:size,0:size];u=(xx%tile)/tile;v=(yy%tile)/tile
 palette=[(.91,.82,.61),(.72,.34,.13),(.12,.31,.20),(.77,.68,.49),(.19,.41,.26),(.36,.14,.18),(.11,.22,.39),(.70,.47,.13),(.83,.84,.71),(.25,.42,.50),(.48,.17,.21),(.09,.12,.16),(.45,.27,.13),(.55,.64,.36),(.49,.37,.65),(.14,.43,.39)]
 colors=np.array(palette,dtype=np.float32);indices=(yy//tile)*4+xx//tile;grain=.018*np.sin(xx*.71)*np.cos(yy*.91)+.012*np.sin(xx*.051+np.sin(yy*.041)*2)
 rgba=np.ones((size,size,4),dtype=np.float32);rgba[:,:,:3]=np.clip(colors[indices]+grain[:,:,None],0,1)
 rough=np.ones((size,size,4),dtype=np.float32);r=np.where(np.isin(indices,[3,8,9]),.36,np.where(np.isin(indices,[4,13]),.91,.72));rough[:,:,:3]=r[:,:,None]+grain[:,:,None]*.5
 normal=np.ones((size,size,4),dtype=np.float32);normal[:,:,0]=.5+.012*np.cos(xx*.71);normal[:,:,1]=.5+.012*np.sin(yy*.91);normal[:,:,2]=.9997
 material=C.pbr('LIFE_original_painted_props_atlas',(.8,.8,.8),.7);bs=material.node_tree.nodes.get('Principled BSDF');links=material.node_tree.links
 for name,pixels,socket,space in [('basecolor',rgba,'Base Color','sRGB'),('roughness',rough,'Roughness','Non-Color'),('normal',normal,'Normal','Non-Color')]:
  image=bpy.data.images.new('LIFE_original_props_'+name,width=size,height=size,alpha=True);image.colorspace_settings.name=space;image.pixels.foreach_set(pixels.ravel());image.update();image.filepath_raw=str(OUT/('props-'+name+'.png'));image.file_format='PNG';image.save();image.pack();node=material.node_tree.nodes.new('ShaderNodeTexImage');node.image=image
  if name=='normal':n=material.node_tree.nodes.new('ShaderNodeNormalMap');n.inputs['Strength'].default_value=.5;links.new(node.outputs['Color'],n.inputs['Color']);links.new(n.outputs['Normal'],bs.inputs['Normal'])
  else:links.new(node.outputs['Color'],bs.inputs[socket])
 material['source']='Original local CPU-painted palette atlas with subtle ceramic/paper/leaf surface variation; no external generated image';return material

def atlas_uv(obj,index):
 if obj.type!='MESH':return
 layer=obj.data.uv_layers.active
 if not layer:C.uv_project(obj,1);layer=obj.data.uv_layers.active
 for loop in layer.data:
  a,b=loop.uv;loop.uv=((index%4+.025+(a%1)*.95)/4,(index//4+.025+(b%1)*.95)/4)
 obj['lifeAtlasTile']=index

PALETTES={'common':(.36,.075,.12),'sky':(.07,.25,.39),'ocean':(.13,.39,.41),'underground':(.33,.19,.09),'forest':(.36,.16,.20),'academy':(.12,.19,.32),'ancient':(.36,.055,.07),'anime':(.23,.09,.34)}

class LifeKit(RegionKit):
 def __init__(self,region,base,atlas):
  self.id='life-'+region;self.region=region;self.out=OUT;self.origin=Vector((0,0,0));self.frames=[Matrix.Identity(4)];self.col=bpy.data.collections.new('LIFE_'+region.upper()+'_EDITABLE');bpy.context.scene.collection.children.link(self.col);self.active=self.col
  self.library=None;self.objects=[];self.solids=[];self.surfaces=[];self.markers=[];self.lights=[];self.features=[];self.paths=[];self.special={};self.tile=0;self.phase='shared';self.site=None
  cloth=base['cloth'].copy();cloth.name='LIFE_'+region+'_woven_canopy';cloth.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(*PALETTES[region],1)
  light=C.pbr('LIFE_'+region+'_restrained_lantern',(.93,.53,.17),.5,emission=.7)
  glass=C.pbr('LIFE_'+region+'_frosted_glass',(.45,.64,.68),.24,alpha=.27)
  self.mat={'floor':base['paving'],'wood':base['wood'],'metal':base['bronze'],'cloth':cloth,'props':atlas,'leaf':atlas,'light':light,'glass':glass}
  self.roots={}
  for mode in['shared','day','night']:
   root=bpy.data.objects.new('LIFE_'+region.upper()+'_'+mode.upper()+'_ROOT',None);self.col.objects.link(root);root['lifePhase']=mode;self.roots[mode]=root
 def mesh(self,name,vertices,faces,mat='wood',smooth=False,bevel=0,solid=False):
  obj=super().mesh(name,vertices,faces,mat,smooth,bevel,solid);obj['lifePhase']=self.phase;obj['lifeSite']=self.site['id'];obj['runtime_camera_occluder']=mat not in['leaf','light','glass'];obj['runtime_cast_shadow']=mat not in['light','glass'];
  if mat in['leaf','props']:atlas_uv(obj,self.tile if mat=='props'else 4)
  return obj
 def text(self,*a,**kw):
  if any(ord(c)>127 for c in a[1]):
   name,string,p=a[:3];size=a[3]if len(a)>3 else .6;mat=a[4]if len(a)>4 else 'props';curve=bpy.data.curves.new(name,'FONT');curve.body=string;curve.font=bpy.data.fonts.load('C:/Windows/Fonts/msyh.ttc',check_existing=True);curve.size=size;curve.align_x='CENTER';curve.extrude=.018;curve.bevel_depth=.006;curve.bevel_resolution=1;curve.resolution_u=3;temp=bpy.data.objects.new(name,curve);self.col.objects.link(temp);temp.matrix_world=Matrix.Translation(self.origin)@self.frames[-1]@Matrix.Translation(Vector(p))@Matrix.Rotation(math.pi/2,4,'X');bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get();data=bpy.data.meshes.new_from_object(temp.evaluated_get(deps),depsgraph=deps);obj=bpy.data.objects.new(name+' mesh',data);self.col.objects.link(obj);obj.matrix_world=temp.matrix_world.copy();data.materials.append(self.mat[mat]);bpy.data.objects.remove(temp,do_unlink=True);C.uv_project(obj);obj['w1_region']=self.id;self.objects.append(obj)
  else:obj=super().text(*a,**kw)
  obj['lifePhase']=self.phase;obj['lifeSite']=self.site['id'];obj['runtime_camera_occluder']=False
  if(kw.get('mat')or(a[4]if len(a)>4 else'props'))=='props':atlas_uv(obj,8)
  return obj
 @contextmanager
 def paint(self,tile):
  old=self.tile;self.tile=tile
  try:yield
  finally:self.tile=old
 @contextmanager
 def mode(self,phase):
  old=self.phase;self.phase=phase
  try:yield
  finally:self.phase=old
 def sign(self,title,p=(0,-3.2,2.5),w=5):
  x,n,h=p;self.box(title+' returned timber sign backing',p,(w,.18,.78),'wood',.06)
  for s in[-1,1]:self.box(title+' separate brass sign edging',(x,n-.11,h+s*.34),(w-.1,.06,.04),'metal',.01)
  self.text(title+' actual relief lettering',title,(x,n-.13,h-.14),.30 if len(title)<20 else .23,'props')
 def light(self,name,p):
  q=self.point(p);self.lights.append({'id':self.id+'-'+name+'-'+str(len(self.lights)),'game':[q.x,q.z,-q.y],'native':list(q),'color':'#edbd80','candela':3,'dayCandela':0,'range':8,'mode':'night','landmark':False})
 def pillar(self,name,p,h=4,r=.13):return self.lathe(name,p,[(r*1.5,0),(r*1.5,.15),(r,.24),(r*.85,h-.2),(r*1.3,h)],'metal',12,True)
 def foliage(self,name,p,r=(1.3,1.2,1),count=100,seed=0):
  rng=random.Random(seed);vs=[];fs=[]
  for i in range(count):
   az=i*2.3999632;zz=rng.uniform(-1,1);rr=math.sqrt(max(0,1-zz*zz));c=Vector((p[0]+r[0]*rr*math.cos(az),p[1]+r[1]*rr*math.sin(az),p[2]+r[2]*zz));a=Vector((math.cos(az),math.sin(az),rng.uniform(-.2,.6)));b=Vector((-a.y,a.x,0));size=rng.uniform(.25,.6);base=len(vs);vs.extend([c-a*size,c-b*size*.40,c+a*size,c+b*size*.40,c+Vector((0,0,size*.15))]);fs.extend([(base,base+1,base+4),(base+1,base+2,base+4),(base+2,base+3,base+4),(base+3,base,base+4)])
  return self.mesh(name,vs,fs,'leaf',True)
 def plant(self,name,p,scale=1,seed=0):
  x,n,z=p
  with self.paint(12):self.lathe(name+' real earthenware planter',(x,n,z),[(.48*scale,0),(.60*scale,.12*scale),(.73*scale,.85*scale),(.78*scale,.92*scale),(.65*scale,.96*scale),(.59*scale,.15*scale)],'props',24,True)
  self.foliage(name+' layered folded leaves',(x,n,z+1.4*scale),(.85*scale,.8*scale,.75*scale),110,seed)
 def tree(self,p,seed=0):
  x,n,z=p;self.tube('Swept sculptural small tree trunk',[(x,n,z),(x+.18,n,z+1.3),(x-.14,n+.1,z+3.3),(x+.2,n,z+5.1)],[.28,.23,.17,.08],'wood',12,True)
  for i in range(5):
   a=i*TAU/5;end=(x+1.8*math.cos(a),n+1.8*math.sin(a),z+4.5+(i%2)*.4);self.tube('Branch with visible junction',[(x,n,z+2.6),(x+math.cos(a)*.7,n+math.sin(a)*.7,z+3.6),end],[.16,.09,.035],'wood',8);self.foliage('Canopy individual leaf gaps',end,(1.2,1.2,1.0),145,seed+i)
 def mug(self,p,scale=1):
  x,n,z=p
  with self.paint(8):
   self.lathe('Hollow ceramic cup',(x,n,z),[(.13*scale,0),(.16*scale,.03*scale),(.18*scale,.28*scale),(.17*scale,.31*scale),(.14*scale,.30*scale),(.12*scale,.07*scale)],'props',20)
   self.torus('Cup actual open handle',(x+.19*scale,n,z+.17*scale),.085*scale,.025*scale,'props','Y',18,6)
 def table(self,p,r=1.1):
  x,n,z=p;self.lathe('Usable circular cafe table',(x,n,z),[(.42,0),(.48,.1),(.15,.18),(.10,.89),(r,.94),(r,1.04)],'wood',32,True)
  for a in[-.8,.5,2.3]:
   q=(x+.45*math.cos(a),n+.45*math.sin(a),z+1.06);self.mug(q,.85)
  for i in range(3):self.chair((x+1.65*math.cos(i*TAU/3),n+1.65*math.sin(i*TAU/3),z),i*TAU/3-math.pi/2)
 def chair(self,p,yaw=0):
  with self.frame(p,yaw):
   self.lathe('Rounded timber chair seat',(0,0,.45),[(.39,0),(.39,.09)],'wood',24)
   for x in[-.25,.25]:
    for n in[-.24,.24]:self.tube('Tapered chair leg',[(x*1.2,n*1.2,0),(x,n,.48)],.035,'metal',8)
   back=[(.43*math.cos(a),.43*math.sin(a),.9)for a in[.15+i/18*(math.pi-.3)for i in range(19)]];self.tube('Curved chair continuous back',back,.045,'wood',8,True)
   for i in range(5):a=.35+i*(math.pi-.7)/4;self.tube('Chair back vertical spindle',[(.43*math.cos(a),.43*math.sin(a),.51),(.43*math.cos(a),.43*math.sin(a),.9)],.018,'metal',6)
 def bench(self,p,w=3.5):
  x,n,z=p
  for i in range(4):self.box('Separate rounded seat timber slat',(x,n+(i-1.5)*.13,z+.5),(w,.115,.10),'wood',.035)
  for i in range(3):self.box('Angled bench back slat',(x,n+.29,z+.73+i*.14),(w,.08,.11),'wood',.025)
  for s in[-1,1]:self.tube('Curved iron bench end support',[(x+s*(w/2-.2),n-.35,z),(x+s*(w/2-.2),n-.22,z+.5),(x+s*(w/2-.2),n+.32,z+.5),(x+s*(w/2-.2),n+.38,z+1.1)],.05,'metal',8,True)
 def lantern(self,p,scale=1):
  x,n,z=p;self.tube('Lantern actual hanging wire',[(x,n,z+.5*scale),(x,n,z+1.1*scale)],.015,'metal',6)
  for h in[0,.65*scale]:self.lathe('Paper lantern separate cap',(x,n,z+h),[(.20*scale,0),(.24*scale,.06*scale)],'metal',20)
  with self.paint(8):self.lathe('Ribbed lantern physical paper',(x,n,z+.06*scale),[(.18*scale,0),(.32*scale,.12*scale),(.34*scale,.30*scale),(.30*scale,.50*scale),(.18*scale,.59*scale)],'props',28)
  with self.mode('night'):self.lathe('Night-only gentle lantern aperture',(x,n,z+.12*scale),[(.17*scale,0),(.20*scale,.4*scale),(.14*scale,.48*scale)],'light',20)
 def festoon(self,x1=-7,x2=7,n=-5,h=4.5):
  for x in[x1,x2]:self.pillar('Festival lighting real support pole',(x,n,0),h+.15,.085)
  points=[(x1+(x2-x1)*i/30,n,h-.65*math.sin(i/30*math.pi))for i in range(31)];self.tube('Sagging physically supported light cable',points,.025,'metal',6)
  for i in range(1,14):
   x=x1+(x2-x1)*i/14;y=h-.65*math.sin(i/14*math.pi)
   with self.mode('night'):self.lathe('Night fairy light bulb',(x,n,y-.12),[(.045,0),(.085,.06),(.06,.14)],'light',10)
   with self.mode('day'):
    with self.paint([5,6,7,14][i%4]):self.mesh('Day stitched triangular pennant',[(x-.24,n+.03,y-.04),(x+.24,n+.03,y-.04),(x,n+.03,y-.62)],[(0,1,2)],'props')
 def canopy(self,name,p,w,d,h=4.6,sweep=0,mat='cloth'):
  x,n,z=p;vs=[];fs=[];nu=32;nv=14
  for i in range(nu+1):
   u=i/nu
   for j in range(nv+1):v=j/nv;vs.append((x+(u-.5)*w,n+(v-.5)*d+sweep*(u-.5)**2,z+h+.9*math.sin(u*math.pi)+.35*math.sin(v*math.pi)))
  for i in range(nu):
   for j in range(nv):a=i*(nv+1)+j;fs.append((a,a+nv+1,a+nv+2,a+1))
  o=self.mesh(name+' real curved fabric skin',vs,fs,mat,True);o.modifiers.new('Visible canopy physical thickness','SOLIDIFY').thickness=.05
  for i in range(0,nu+1,4):self.tube(name+' curved structural rib',[vs[i*(nv+1)+j]for j in range(nv+1)],.045,'metal',8)
  for a,b in[(-1,-1),(-1,1),(1,-1),(1,1)]:self.pillar(name+' bearing post',(x+a*(w/2-.3),n+b*(d/2-.3),z),h,.10)
 def stall(self,title,p=(0,2,0),w=7,kind='canvas'):
  x,n,z=p
  if kind=='canvas':self.canopy(title,(x,n,z),w+1,4.8,4.2)
  self.box(title+' thick service countertop',(x,n-1.2,z+1.05),(w,1.5,.18),'wood',.07,True)
  for s in[-1,1]:self.box(title+' returned counter solid pier',(x+s*(w/2-.24),n-1.2,z+.5),(.45,1.4,1),'wood',.06,True)
  for i in range(8):self.box(title+' separate curved-edge front stave',(x+(i-3.5)*w/8,n-1.92,z+.55),(w/8-.03,.12,.85),'wood',.045)
  self.sign(title,(x,n-2,z+2.45),w-.5)
 def scenic_base(self,site):
  self.site=site;self.origin=Vector(site['centerNative']);self.frames=[Matrix.Rotation(site['yawNative'],4,'Z')];w,d=site['width'],site['depth']
  self.deck(site['name']+' grounded stone forecourt',(0,0,0),w,d,'floor',max(.2,site['groundVariation']+.12))
  # A shallow retaining edge, open at the actual 3.2m visitor approach.
  for x in[-w/2+.18,w/2-.18]:self.box('Court side returned stone border',(x,0,.10),(.32,d,.2),'floor',.06)
  for s in[-1,1]:self.box('Front border leaves central entry open',(s*(w/4+.9),-d/2+.15,.1),(w/2-1.9,.30,.2),'floor',.04)
  path=site['access']['nativePoints']+[list(self.point((0,-d/2+.25,0)))]
  for i,(aa,bb)in enumerate(zip(path,path[1:])):
   a,b=Vector(aa),Vector(bb);axis=b-a;side=Vector((-axis.y,axis.x,0)).normalized()*1.6;inv=self.frames[-1].inverted()
   if i<len(site['access']['nativeEdges'])-1:
    edges=site['access']['nativeEdges'];vs=[Vector(edges[i][0]),a,Vector(edges[i][1]),Vector(edges[i+1][0]),b,Vector(edges[i+1][1])];local=[inv@(v-self.origin)for v in vs];faces=[(0,3,4,1),(1,4,5,2),(6,7,10,9),(7,8,11,10),(0,1,2,8,7,6),(3,9,10,11,5,4),(0,6,9,3),(2,5,11,8)];self.mesh('Ground-following three-rail visual paving '+str(i),local+[v-Vector((0,0,.10))for v in local],faces,'floor')
   else:
    vs=[a-side,b-side,b+side,a+side];local=[inv@(v-self.origin)for v in vs];self.mesh('Short physical approach ramp '+str(i),[v-Vector((0,0,.14))for v in local]+local,BOX_FACES,'floor',bevel=.01);self.surfaces.append({'id':site['id']+'-connector-'+str(i),'gameVertices':[[v.x,v.z,-v.y]for v in vs]})
  self.paths.append({'id':site['id']+'-visitor-connector','nativePoints':path,'clearWidth':3.2,'kind':'visitor-footpath'})
  q=self.point((0,-4,0));self.markers.append({'id':site['id'],'name':site['name'],'kind':site['kind'],'game':[q.x,q.z,-q.y],'status':'Authored scenery/service setting; gameplay is not implemented by this art pack.'})
  for s in[-1,1]:self.plant('Front planted court vessel',(s*(w/2-1.4),-d/2+1.5,0),.85,10+int(s))

def stock(k,p,kind='bakery'):
 x,n,z=p
 for i in range(6):
  xx=x+(i-2.5)*.7
  if kind=='bakery':
   with k.paint(1):k.lathe('Fresh curved pastry on serving shelf',(xx,n,z),[(.26,0),(.3,.08),(.23,.21),(.05,.27)],'props',20)
   for j in range(3):k.tube('Pastry scored crust groove',[(xx-.15,n+(j-1)*.08,z+.17),(xx+.14,n+(j-1)*.08,z+.20)],.012,'wood',6)
  elif kind=='books':
   for j in range(3):
    with k.paint([5,6,14,15][i%4]):k.box('Leather book separate front cover',(xx,n,z+j*.16),(.5,.65,.055),'props',.02)
    with k.paint(8):k.box('Book actual inset page block',(xx,n,z+j*.16+.07),(.46,.59,.09),'props',.012)
  else:
   with k.paint([8,9,14][i%3]):k.lathe('Open glazed ceramic merchandise bowl',(xx,n,z),[(.12,0),(.20,.03),(.29,.20),(.26,.25),(.21,.19),(.10,.07)],'props',24)

def mushroom(k,p,r=2,h=3,tile=10):
 x,n,z=p
 with k.paint(8):k.lathe('Organic swelling mushroom stalk',p,[(r*.24,0),(r*.3,.25),(r*.20,h*.5),(r*.28,h*.82)],'props',24)
 with k.paint(tile):k.lathe('Smooth sculpted mushroom umbrella cap',(x,n,z+h*.75),[(r*.05,r*.55),(r*.35,r*.51),(r*.7,r*.34),(r*.95,r*.12),(r,r*.02),(r*.92,-r*.10),(r*.35,-r*.15)],'props',48)
 for i in range(24):a=i/24*TAU;k.tube('Real mushroom radial underside gill',[(x+r*.25*math.cos(a),n+r*.25*math.sin(a),z+h*.75-.15),(x+r*.88*math.cos(a),n+r*.88*math.sin(a),z+h*.75-.10)],.018,'wood',5)
 with k.paint(8):
  for i in range(15):a=i*2.399963;rr=r*(.25+.6*((i%5)/5));k.lathe('Mushroom raised irregular cap speckle',(x+rr*math.cos(a),n+rr*math.sin(a),z+h*.75+r*.4*(1-(rr/r)**2)),[(.08+r*.025,0),(.1+r*.025,.025)],'props',12)

def clam(k,p,r=3,mat='props'):
 x,n,z=p;vs=[];fs=[];steps=40;rings=10
 for i in range(rings+1):
  v=i/rings
  for j in range(steps+1):a=j/steps*math.pi;rr=r*v;vs.append((x+rr*math.cos(a),n+rr*math.sin(a),z+rr*.45*math.sin(a)+.12*math.sin(a*13)*v))
 for i in range(rings):
  for j in range(steps):a=i*(steps+1)+j;fs.append((a,a+1,a+steps+2,a+steps+1))
 with k.paint(8):o=k.mesh('Actual radially ribbed scallop shell canopy',vs,fs,mat,True);o.modifiers.new('Visible shell lip thickness','SOLIDIFY').thickness=.08
 for i in range(13):a=i/12*math.pi;k.tube('Scallop shell pronounced radial rib',[(x+r*v*math.cos(a),n+r*v*math.sin(a),z+r*v*.45*math.sin(a)+.12*math.sin(a*13)*v+.04)for v in[.1,.3,.5,.7,.9,1]],.045,'metal',7)

def coral(k,p,seed=0):
 rng=random.Random(seed);x,n,z=p
 for i in range(9):
  a=i/9*TAU;tip=(x+math.cos(a)*rng.uniform(.5,1.2),n+math.sin(a)*rng.uniform(.5,1.2),z+rng.uniform(1.1,2.5));mid=(x+math.cos(a)*.45,n+math.sin(a)*.45,z+1)
  with k.paint([1,9,14][i%3]):
   k.tube('Sculpted branching coral',[(x,n,z),mid,tip],[.16,.11,.04],'props',9)
   k.tube('Coral small living branch',[mid,(tip[0]+.3,tip[1]-.15,tip[2]-.3)],[.09,.03],'props',8)

def gear(k,p,r=1,axis='Y'):
 x,n,z=p;k.torus('Open wheel heavy annular rim',p,r,.12,'metal',axis,48,8);k.torus('Wheel real bearing hub',p,.22,.10,'metal',axis,24,8)
 for i in range(8):a=i/8*TAU;k.tube('Radial wheel spoke',[(x+.24*math.cos(a),n,z+.24*math.sin(a)),(x+(r-.1)*math.cos(a),n,z+(r-.1)*math.sin(a))],.065,'metal',8)
 for i in range(20):
  a=i/20*TAU
  with k.frame((x,n,z),0):k.tube('Cast wheel separate rounded tooth',[(r*math.cos(a),0,r*math.sin(a)),((r+.15)*math.cos(a),0,(r+.15)*math.sin(a))],.075,'metal',6)

def pool(k,p,r=2):
 x,n,z=p;k.lathe('Hollow rounded shallow water basin',p,[(r*.85,0),(r,.12),(r,.46),(r-.15,.53),(r-.25,.18)],'floor',48,True)
 with k.paint(9):k.lathe('Visible shallow ornamental water surface',(x,n,z+.26),[(r-.24,0),(r-.24,.015)],'props',64)
 for i in range(5):
  a=i*TAU/5;k.lathe('Separate gently rounded edge pebble',(x+(r+.22)*math.cos(a),n+(r+.22)*math.sin(a),z),[(.16,0),(.32,.12),(.25,.30),(.05,.36)],'floor',16)

def common(k,s):
 if s['kind']=='festival-bakery':
  k.stall('MOONBITE BAKERY',(0,2,0),8);stock(k,(0,.7,1.16));k.festoon(-7,7,-4.8,4.7)
  for side in[-1,1]:k.table((side*5,-2.7,0),.85);k.tree((side*6.2,4.5,0),20+side)
 else:
  for i in range(3):
   r=3.8+i*.6;points=[(r*math.cos(a),4+r*.35*math.sin(a),.22+i*.13)for a in[.1+j/32*(math.pi-.2)for j in range(33)]];k.tube('Lake viewing amphitheatre curved timber seating',points,.16,'wood',10)
  for side in[-1,1]:k.table((side*5,-1.5,0),.95);k.tree((side*6,4.1,0),30+side)
  k.pool_marker='Decorative shallow basin, not a new swimming volume';pool(k,(4.7,4.0,0),1.45);k.sign('LAKEVIEW GARDEN',(0,4.8,2.4),5);k.festoon(-7,7,-5,4.4)

def sky(k,s):
 if s['kind']=='wind-tea':
  k.canopy('Swept double-wing wind pavilion',(0,2,0),15,7,5.6,3)
  for side in[-1,1]:k.table((side*4,-1.2,0),1);k.plant('Cloud garden silver green vessel',(side*6,4,0),1,40+side)
  for i in range(7):x=(i-3)*.24;k.tube('Windchime suspension',[(x,-2,5.4),(x,-2,4.4-i*.06)],.012,'metal',5);k.tube('Windchime individually tuned hollow tube',[(x,-2,4.4-i*.06),(x,-2,3.7-i*.1)],.045,'metal',10)
  k.sign('CLOUDWIND TEA',(0,4.8,2.6),5)
 else:
  k.canopy('Air dock curved sail shelter',(0,3,0),14,6,5.2,2)
  for side in[-1,1]:
   k.bench((side*4.5,-2.8,0),3);k.lathe('Rounded canvas cargo balloon bundle',(side*5,3,0),[(.8,0),(1.1,.3),(1.2,1.2),(.9,2.4),(.25,2.6)],'cloth',32,True)
   for h in[.4,1.4,2.2]:k.torus('Cargo bundle actual rope binding',(side*5,3,h),1.06 if h<2 else.85,.035,'metal','Z',32,6)
  k.stall('SKY CHARTS',(0,3,0),5.5,'none');k.sign('AIR MAIL & CARGO',(0,4.7,3.6),6)
  for side in[-1,1]:gear(k,(side*3.3,1.6,1.8),.8)
 k.festoon(-7,7,-5,4.3)

def ocean(k,s):
 if s['kind']=='coral-garden':
  clam(k,(0,2,4.2),6)
  for side in[-1,1]:coral(k,(side*5.5,3,0),50+side);k.bench((side*4.6,-2.2,0),3.5)
  pool(k,(0,3.7,0),1.8);k.sign('CORAL QUIET GARDEN',(0,5.2,2.8),6)
 else:
  for side in[-1,1]:
   clam(k,(side*4,2,4),3.5);k.stall('PEARLS'if side<0 else'SHELL CRAFT',(side*4,2,0),5,'none');stock(k,(side*4,.8,1.16),'ceramics');coral(k,(side*6.5,4.4,0),60+side)
  k.sign('SUNKEN CROWN MARKET',(0,5,3.2),6)
  for side in[-1,1]:k.table((side*5,-3,0),.8)
 for side in[-1,1]:k.pillar('Marine pavilion visible branching support',(side*6,2,0),4.6,.15);k.lantern((side*5,-3,3.1),1.1)

def underground(k,s):
 if s['kind']=='pipe-workshop':
  k.canopy('Curved ribbed workshop barrel roof',(0,3,0),15,6,5.8,0,'metal');k.lathe('Real riveted pressure vessel',(4,2,0),[(.8,0),(1,.2),(1.05,2.8),(.8,3.4),(.3,3.6)],'metal',40,True)
  for z in[.3,1.3,2.5]:k.torus('Boiler strengthened hoop',(4,2,z),1.08,.055,'metal','Z',40,8)
  for i in range(12):a=i/12*TAU;k.lathe('Boiler separate base rivet',(4+math.cos(a),2+math.sin(a),.2),[(.06,0),(.075,.06),(.03,.1)],'metal',8)
  gear(k,(-4,2,2),1.5);gear(k,(-6,2.1,3.2),.8);k.stall('ECHO PIPEWORKS',(0,2,0),6,'none')
  for i in range(3):k.tube('Workshop long curved feed pipe',[(-5+i*2,4,0),(-5+i*2,4,4.3),(-4+i*2,4,5),(0+i,4,5)],.12,'metal',12)
 else:
  k.canopy('Rounded miner rest vault',(0,2,0),14,6,4.4,0,'wood')
  for side in[-1,1]:k.bench((side*4.8,2,0),4);k.table((side*4.5,-2.8,0),1)
  k.stall('MINERS REST',(0,3,0),5,'none');stock(k,(0,1.8,1.16),'ceramics');k.sign('REST / REFILL / STORIES',(0,4.8,3.5),6)
 for side in[-1,1]:k.lantern((side*6,-3.7,2.8),1);k.light('safe-worklight',(side*5,-2,3.2))

def forest(k,s):
 if s['kind']=='mushroom-cafe':
  for x,n,r,h in[(-5,3,3.1,4.6),(4.5,3.7,2.7,4),(-5.8,-2.5,1.8,2.5)]:mushroom(k,(x,n,0),r,h)
  k.stall('FOREST CRUMB',(0,3,0),6,'none');stock(k,(0,1.7,1.16));k.table((4.8,-2.4,0),1.0);k.bench((-4.8,-3.4,0),3.2)
 else:
  k.canopy('Woven woodland lookout shelter',(-4,2,0),7,7,5.1,1,'wood');pool(k,(4,2.3,0),2.2);k.bench((-4,1,0),3.6);mushroom(k,(5.6,-2.7,0),1.3,2.2)
  k.sign('LISTEN TO THE WOODS',(-3,4.5,2.6),5.5)
 for side in[-1,1]:k.tree((side*6.5,4.4,0),70+side);k.foliage('Layered ground fern bank',(side*6.5,-.5,.5),(1.2,2,.5),140,80+side);k.lantern((side*5,-4.2,2.8),.9)

def academy(k,s):
 if s['kind']=='glasshouse':
  k.canopy('Real barrel-vault glasshouse',(0,2,0),11,6.5,4.8,0,'glass')
  for x in[-4.7,4.7]:
   k.box('Greenhouse planting workbench',(x,1.3,.86),(1.3,5.3,.18),'wood',.05,True)
   for j in range(5):k.plant('Individual magical seedling pot',(x,j*.9-.6,.95),.34,100+j)
  k.sign('MOONLEAF GREENHOUSE',(0,4.8,3),7)
  for side in[-1,1]:k.mug((side*4,-2.5,.9));k.bench((side*4,-3.7,0),2.6)
 else:
  k.stall('BOOKS & CURIOS',(0,2.5,0),8);stock(k,(0,1.3,1.16),'books')
  for side in[-1,1]:k.bench((side*5,-2.5,0),3);k.lathe('Railway canvas travelling bag',(side*5.6,3.7,0),[(.6,0),(.8,.2),(.7,1.5),(.4,1.8)],'cloth',28,True);k.torus('Travel bag reinforced handle',(side*5.6,3.7,1.85),.28,.06,'metal','Y',24,8)
 k.festoon(-5.6,5.6,-4.8,4.4)

def east_roof(k,p,w=12,d=6,h=5):
 x,n,z=p;vs=[];fs=[];nu=40;nv=12
 for i in range(nu+1):
  u=(i/nu-.5)*2
  for j in range(nv+1):v=(j/nv-.5)*2;vs.append((x+u*w/2,n+v*d/2,z+h+.8*(1-u*u)+.5*abs(u)**4+.35*abs(v)**4))
 for i in range(nu):
  for j in range(nv):a=i*(nv+1)+j;fs.append((a,a+nv+1,a+nv+2,a+1))
 o=k.mesh('Swept tiled roof with lifted corners',vs,fs,'cloth',True);o.modifiers.new('Visible curved eave thickness','SOLIDIFY').thickness=.12
 for i in range(0,nu+1,2):k.tube('Individually curved tiled roof course',[vs[i*(nv+1)+j]for j in range(nv+1)],.055,'wood',7)
 for side in[-1,1]:k.pillar('Round oriental load-bearing post',(x+side*(w/2-.6),n,z),h,.16)

def ancient(k,s):
 if s['kind']=='lantern-tea':
  east_roof(k,(0,3,0),14,6,4.7);k.stall('月下茶馆',(0,2.4,0),7,'none');stock(k,(0,1.1,1.16),'ceramics')
  for side in[-1,1]:k.table((side*5,-2.2,0),1);k.lantern((side*5.6,.8,3.2),1.2)
 else:
  east_roof(k,(0,3,0),15,6,5.5);k.deck('Low real puppet performance stage',(0,3,.26),12,5,'wood',.5)
  for side in[-1,1]:
   with k.paint(10):k.lathe('Performance barrel drum',(side*4,3,.3),[(.48,0),(.65,.4),(.55,1.15)],'props',32)
   with k.paint(8):k.lathe('Drum taut separate skin',(side*4,3,1.46),[(.55,0),(.55,.05)],'props',32)
   k.lantern((side*5.8,1,3.6),1.3);k.bench((side*5,-3,0),3)
  k.sign('临水小戏台',(0,5.6,3.8),7)
 k.festoon(-7,7,-5.8,4.3)

def mask(k,p,scale=1):
 x,n,z=p;vs=[];fs=[];nu=28;nv=28
 for j in range(nv+1):
  v=j/nv*2-1
  for i in range(nu+1):u=i/nu*2-1;vs.append((x+u*.4*scale,n-(.18*(1-u*u)*max(0,1-v*v)+.09*math.exp(-u*u*40-v*v*12))*scale,z+v*.55*scale))
 for j in range(nv):
  for i in range(nu):
   u=(i+.5)/nu*2-1;v=(j+.5)/nv*2-1
   if u*u+v*v>1 or((u-.39)/.25)**2+((v-.18)/.09)**2<1 or((u+.39)/.25)**2+((v-.18)/.09)**2<1:continue
   a=j*(nu+1)+i;fs.append((a,a+1,a+nu+2,a+nu+1))
 with k.paint(8):o=k.mesh('Curved fox mask with actual eye openings',vs,fs,'props',True);o.modifiers.new('Mask real eye-rim thickness','SOLIDIFY').thickness=.035*scale
 for side in[-1,1]:
  with k.paint(10):k.mesh('Fox mask pointed painted ear',[(x+side*.16*scale,n-.04*scale,z+.38*scale),(x+side*.4*scale,n,z+.76*scale),(x+side*.4*scale,n+.02*scale,z+.26*scale)],[(0,1,2)],'props')

def anime(k,s):
 if s['kind']=='barrier-market':
  k.canopy('Rift market swept awning',(0,3,0),15,7,4.7,3)
  for side in[-1,1]:k.stall('NIGHT MARKET'if side<0 else'CHARMS & TEA',(side*4.2,2.4,0),5.5,'none');stock(k,(side*4.2,1.2,1.16),'ceramics');k.lantern((side*5,-2.7,3),1.2)
  k.sign('THE LANTERN QUARTER',(0,5,4),7)
 else:
  for side in[-1,1]:
   k.canopy('Mask atelier scalloped canopy',(side*4.2,2.8,0),6.5,5.6,4.5)
   k.box('Mask display true timber rack',(side*4.2,3,1.5),(5,.22,.14),'wood',.04,True)
   for i in range(4):mask(k,(side*4.2+(i-1.5)*1.05,2.7,2.3),.85)
   k.bench((side*4.8,-3,0),3)
  k.sign('MASKS & MEMORIES',(0,5,3.8),6.5)
 k.festoon(-7,7,-5.8,4.5)

BUILDERS={'common':common,'sky':sky,'ocean':ocean,'underground':underground,'forest':forest,'academy':academy,'ancient':ancient,'anime':anime}

def duet(k):
 for side,x in[('left',-55),('right',-45)]:
  node='LIFE_DUET_'+side.upper();site={'id':'duet-'+side,'name':'月湖共鸣钟','kind':'duet-pad'};k.site=site;k.origin=Vector((x,190,4.04));k.frames=[Matrix.Identity(4)];root=bpy.data.objects.new(node,None);k.col.objects.link(root);root.location=k.origin;root.parent=k.roots['shared'];k.special[node]=root;start=len(k.objects)
  k.lathe('Real rounded resonance bell footing',(0,0,-.04),[(1.1,0),(1.2,.06),(1.15,.14)],'floor',40)
  for s in[-1,1]:k.lathe('Resonance arch actual bearing foot',(s*.85,0,0),[(.24,0),(.26,.16),(.15,.25),(.11,.55)],'metal',20,True)
  points=[(.85*math.cos(a),0,.45+2.8*math.sin(a))for a in[i/32*math.pi for i in range(33)]];k.tube('Continuous curved forged resonance bell arch',points,.11,'metal',12)
  k.tube('Real bell suspension and pivot pin',[(0,0,3.25),(0,0,2.82)],.06,'metal',12)
  bell=k.lathe('Cast bronze resonating bell with real hollow mouth',(0,0,2.03),[(.67,0),(.71,.09),(.54,.17),(.37,.59),(.24,.83),(.10,.88),(.10,.78),(.20,.72),(.29,.53),(.46,.09),(.60,.035)],'metal',48)
  pivot=k.point((0,0,2.91));bell.data.transform(Matrix.Translation(-pivot));bell.matrix_world=Matrix.Translation(pivot);bell.name=node+'_BELL';bell['lifeBellPivot']=True
  k.tube('Suspended bell clapper',[(0,0,2.84),(0,0,2.08)],.035,'metal',12);k.lathe('Bell clapper striking sphere',(0,0,2.04),[(.02,0),(.12,.08),(.13,.16),(.03,.24)],'metal',20)
  k.tube('Real bell pull cord clear of sign face',[(0,-.34,2.18),(0,-.8,1.85),(0,-.8,1.32)],.025,'wood',9)
  ring=k.torus('Reachable bronze resonance pull ring',(0,-.8,1.15),.15,.035,'metal','Y',32,9);contact=k.point((0,-.8,1.15));ring.data.transform(Matrix.Translation(-contact));ring.matrix_world=Matrix.Translation(contact);ring.name=node+'_PULL_RING';ring['lifeContactPivot']=True
  for h in[.12,.22,.35]:k.torus('Separate engraved bell rim band',(0,0,2.03+h),.68-h*.31,.018,'metal','Z',48,6)
  k.sign('共鸣钟',(0,-.2,1.5),1.4)
  for obj in k.objects[start:]:obj['lifeStandalone']=node
  k.markers.append({'id':'duet-'+side,'name':'月湖共鸣钟 · '+('左'if side=='left'else'右'),'kind':'duet-pad','game':[x,4,-188.1],'node':node,'bellNode':node+'_BELL','bellGame':[x,6.95,-190],'contactNode':node+'_PULL_RING','contactPosition':{'x':contact.x,'y':contact.z,'z':-contact.y},'clearRadius':.9,'status':'Actual authored two-player bell setting; runtime task and pulse authored by root.'})

def build():
 bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0;bpy.context.scene.unit_settings.system='METRIC';base=C.make_materials(prefer_baked=True);atlas=atlas_material();kits=[]
 for region in args.regions.split(','):
  k=LifeKit(region,base,atlas)
  for site in[s for s in PLAN['sites']if s['regionId']==region]:
   k.scenic_base(site);BUILDERS[region](k,site)
   for side in[-1,1]:k.light(site['kind']+'-warm-'+str(side),(side*4,-2.6,3.5))
  if region=='common':duet(k)
  for obj in k.objects:
   matrix=obj.matrix_world.copy();obj.parent=k.special[obj['lifeStandalone']]if obj.get('lifeStandalone')else k.roots[obj['lifePhase']];obj.matrix_world=matrix
  kits.append(k);print('LIFE_MODELED',region,len(k.objects),flush=True)
 used={m for k in kits for obj in k.objects for m in obj.data.materials if m}
 for m in list(bpy.data.materials):
  if m not in used:bpy.data.materials.remove(m)
 for image in list(bpy.data.images):
  if image.users==0:bpy.data.images.remove(image)
  elif image.source=='FILE':image.pack()
 source=OUT/'editable.blend'
 if source.exists():
  old=read(OUT/'index.json')if(OUT/'index.json').exists()else{};assert old.get('sourceSha256')==sha(source),'Unrecorded/manual source retained; refusing overwrite';history=OUT/'history';history.mkdir(exist_ok=True);shutil.copy2(source,history/(sha(source)+'-editable.blend'))
 bpy.ops.wm.save_as_mainfile(filepath=str(source));source_sha=sha(source);all_objects=[o for k in kits for o in k.objects];textures=runtime_textures(all_objects,OUT/'runtime-textures');reports=[];staging=OUT/'staging';staging.mkdir(exist_ok=True)
 for k in kits:
  deps=bpy.context.evaluated_depsgraph_get();buckets={}
  for o in k.objects:
   if o.get('lifeBellPivot')or o.get('lifeContactPivot'):continue
   data=bpy.data.meshes.new_from_object(o.evaluated_get(deps),depsgraph=deps);data.transform(o.matrix_world);material=data.materials[0];key=(o['lifePhase'],o['lifeSite'],material.name,o.get('runtime_camera_occluder',True),o.get('runtime_cast_shadow',True),o.get('lifeStandalone'));buckets.setdefault(key,[]).append(data)
  col=bpy.data.collections.new('LIFE_'+k.region.upper()+'_RUNTIME_BATCHES');bpy.context.scene.collection.children.link(col);selection=list(k.roots.values())+list(k.special.values());triangles=0
  for o in k.objects:
   if o.get('lifeBellPivot')or o.get('lifeContactPivot'):
    selection.append(o);data=bpy.data.meshes.new_from_object(o.evaluated_get(deps),depsgraph=deps);data.calc_loop_triangles();triangles+=len(data.loop_triangles)
  for index,(key,parts)in enumerate(buckets.items()):
   bm=bmesh.new();data=bpy.data.meshes.new('Authored thematic court material batch')
   for part in parts:bm.from_mesh(part)
   bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(bpy.data.materials[key[2]])
   for face in data.polygons:face.material_index=0
   data.calc_loop_triangles();triangles+=len(data.loop_triangles);obj=bpy.data.objects.new('LIFE_'+k.region+'_'+key[0]+'_'+str(index),data);col.objects.link(obj);obj.parent=k.special[key[5]]if key[5]else k.roots[key[0]];obj.matrix_world=Matrix.Identity(4);obj['runtime_camera_occluder']=key[3];obj['runtime_cast_shadow']=key[4];obj['authoring']='Blender';selection.append(obj)
  bpy.ops.object.select_all(action='DESELECT')
  for obj in selection:obj.select_set(True)
  target=staging/(k.id+'.glb');bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False,export_cameras=False,export_lights=False)
  payload=target.read_bytes();gltf=json.loads(payload[20:20+struct.unpack_from('<I',payload,12)[0]]);triangles=sum(gltf['accessors'][p['indices']]['count']//3 for m in gltf['meshes']for p in m['primitives']);runtime_meshes=len(gltf['meshes'])
  materials=sorted({m.name for o in k.objects for m in o.data.materials if m});layout={'schemaVersion':1,'id':k.id,'regionId':k.region,'name':{'common':'月蚀主街与湖畔生活场景','sky':'空港观风与货台','ocean':'珊瑚庭院与贝壳集市','underground':'回声工坊与矿工驿站','forest':'蘑菇点心林与观兽溪塘','academy':'月光温室与候车书市','ancient':'水街茶院与小戏台','anime':'结界夜市与面具工坊'}[k.region],'source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'coordinateContract':PLAN['coordinateContract'],'sharedNodes':[k.roots['shared'].name],'dayNodes':[k.roots['day'].name],'nightNodes':[k.roots['night'].name],'colliders':k.solids,'walkSurfaces':k.surfaces,'featureMarkers':k.markers,'authoredPaths':k.paths,'lightMarkers':k.lights,'triangles':triangles,'meshes':runtime_meshes,'materialStats':[{'name':name}for name in materials],'sourceObjects':len(k.objects),'runtimeIntegrated':False,'userApproved':False,'status':'Blender authored draft; source matched GLB; visual and gameplay review pending','sourceCredits':['Original Blender-authored geometry and locally painted prop atlas.','Existing permitted entrance-lake-v2 PBR textures reused; original credits retained at assets/production/entrance-lake-v2/textures/sources.json.'],'rendered':[]}
  write(staging/(k.id+'-layout.json'),layout);write(OUT/(k.id+'-report.json'),layout);reports.append(layout);print('LIFE_STAGED',k.id,json.dumps({'triangles':triangles,'batches':len(buckets),'materials':len(materials),'bytes':target.stat().st_size}),flush=True)
 write(OUT/'index.json',{'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'packs':[{'id':r['id'],'layout':'assets/production/world-v1/lived-in-park/staging/'+r['id']+'-layout.json','runtime':r['runtime'],'runtimeSha256':r['runtimeSha256']}for r in reports],'textures':textures,'userApproved':False,'runtimeIntegrated':False,'status':'Authored staged draft; rendering and root integration remain separate'})

def render():
 index=read(OUT/'index.json');assert sha(ROOT/index['source'])==index['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/index['source']));scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=args.samples;scene.cycles.use_denoising=True;scene.render.resolution_x=800;scene.render.resolution_y=540;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX'
 if args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for device in prefs.devices:device.use=device.type!='CPU'
  scene.cycles.device='GPU'
 world=bpy.data.worlds.new('Lived-in park review world');world.use_nodes=True;scene.world=world;background=world.node_tree.nodes.get('Background')
 sun_data=bpy.data.lights.new('LIFE_REVIEW_SUN','SUN');sun=bpy.data.objects.new(sun_data.name,sun_data);scene.collection.objects.link(sun);sun.rotation_euler=(.55,-.45,-.7);sun_data.angle=.13
 fill_data=bpy.data.lights.new('LIFE_REVIEW_SOFT_FILL','AREA');fill=bpy.data.objects.new(fill_data.name,fill_data);scene.collection.objects.link(fill);fill_data.size=15
 camera_data=bpy.data.cameras.new('LIFE_REVIEW_CAMERA');camera=bpy.data.objects.new(camera_data.name,camera_data);scene.collection.objects.link(camera);scene.camera=camera;camera_data.clip_end=1600;camera_data.lens=35
 for region in args.regions.split(','):
  report=read(OUT/(f'life-{region}-report.json'));records=[]
  for obj in bpy.data.objects:
   if obj.type=='MESH':obj.hide_render=obj.get('w1_region')!='life-'+region
  for site in[s for s in PLAN['sites']if s['regionId']==region]:
   origin=Vector(site['centerNative']);rotation=Matrix.Rotation(site['yawNative'],4,'Z');camera.location=origin+rotation@Vector((19,-25,16));target=origin+rotation@Vector((0,1,2));camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler();fill.location=origin+rotation@Vector((0,-12,11));fill.rotation_euler=(target-fill.location).to_track_quat('-Z','Y').to_euler()
   for mode in['day','night']:
    night=mode=='night'
    for obj in bpy.data.objects:
     if obj.type=='MESH'and obj.get('w1_region')=='life-'+region:obj.hide_render=obj.get('lifeSite')!=site['id']or obj.get('lifePhase')==('day'if night else'night')
    background.inputs['Color'].default_value=(.035,.05,.085,1)if night else(.34,.44,.53,1);background.inputs['Strength'].default_value=.34 if night else .6;sun_data.energy=.25 if night else 2.0;sun_data.color=(.50,.64,1)if night else(1,.86,.69);fill_data.energy=850 if night else 300;fill_data.color=(.52,.65,1)if night else(1,.85,.69)
    if region=='underground':sun_data.energy=0;fill_data.energy=1100 if night else 1600;fill_data.color=(.8,.60,.36)if night else(.65,.74,.85)
    destination=OUT/(site['id']+'-'+mode+'.png');scene.render.filepath=str(destination);bpy.ops.render.render(write_still=True);records.append({'siteId':site['id'],'mode':mode,'path':destination.relative_to(ROOT).as_posix(),'sha256':sha(destination),'sourceSha256':index['sourceSha256'],'actualBlenderRender':True,'context':'Isolated actual authored micro-scene, no AI concept image and no claim of a game capture. Review fill differs from runtime light pool.'})
  report['rendered']=records;write(OUT/(f'life-{region}-report.json'),report);print('LIFE_RENDERED',region,flush=True)

if args.render_only:render()
else:build()
