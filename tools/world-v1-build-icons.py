"""Author eight distinct landmark sculptures for the continuous park.

Independent editable source; never writes an earlier master or regional source.
Native metres X,N,H; glTF export applies X,H,-N once. Runtime motion is metadata.
"""
from pathlib import Path
import sys, json, math, hashlib, shutil, argparse, random
import bpy, bmesh
from mathutils import Vector, Matrix

ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'))
from world_v1_region_kit import RegionKit, C, REFERENCE
from world_v1_common_support import runtime_textures

TAU=math.tau
OUT=ROOT/'assets/production/world-v1/icons';OUT.mkdir(parents=True,exist_ok=True)
GLB=ROOT/'assets/world-v1/icons.glb'
SPECS=[
 {'id':'common','name':'月蚀南瓜钟楼','english':'ECLIPSE CARNIVAL','center':[50,160,4],'radius':9.5,'height':28,'color':'#ffb347'},
 {'id':'sky','name':'坠月星仪塔','english':'MOONFALL ASTROLABE','center':[165,800,100],'radius':11,'height':38,'color':'#a6d9ff'},
 {'id':'ocean','name':'沉冠潮汐王座','english':'CROWN OF THE TIDES','center':[330,68,-38],'radius':8,'height':23,'color':'#73f5db'},
 {'id':'underground','name':'锁魂熔炉巨像','english':'ASHEN RELIQUARY','center':[-325,590,-50],'radius':11,'height':29,'color':'#ff7a36'},
 {'id':'forest','name':'鹿角噬影古树','english':'THE ANTLER WITNESS','center':[-330,320,6.8],'radius':11,'height':36,'color':'#a6e990'},
 {'id':'academy','name':'黑月天书仪式台','english':'THE MIDNIGHT GRIMOIRE','center':[-192,663,7.7037],'radius':10,'height':31,'color':'#bea2ff'},
 {'id':'ancient','name':'百鬼照夜面楼','english':'LANTERN COURT','center':[340,425,4],'radius':10,'height':29,'color':'#ffb37d'},
 {'id':'anime','name':'裂界封印纪念门','english':'THE FRACTURED SEAL','center':[300,750,4],'radius':12,'height':36,'color':'#ff6486'},
]
args=argparse.ArgumentParser();args.add_argument('--render',action='store_true');args.add_argument('--views',default=','.join(s['id']for s in SPECS));args.add_argument('--width',type=int,default=1000);args.add_argument('--samples',type=int,default=24);args.add_argument('--render-only',action='store_true');args=args.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])

def sha(path):
 with Path(path).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def write(path,data):Path(path).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

class IconKit(RegionKit):
 def __init__(self):
  super().__init__('common');self.id='icons';self.out=OUT;self.origin=Vector();self.frames=[Matrix.Identity(4)];self.markers=[]
  for o in list(self.col.objects):
   if o.type=='EMPTY':bpy.data.objects.remove(o,do_unlink=True)
  self.col.name='WORLD_V1_ICONS';self.groups={};self.current='common';self.animations=[];self.icon_records=[]
  for key,color,metal in [('pumpkin',(.68,.155,.018),.12),('patina',(.095,.31,.28),.58),('velvet',(.105,.028,.18),0),('bone',(.65,.57,.39),.06),('seal',(.29,.014,.032),.37),('paper',(.63,.51,.29),0),('charcoal',(.035,.036,.045),.24)]:
   m=C.pbr('W1_ICON_'+key,color,.65,metal);self.mat[key]=m
   # Tangible surface relief reuses the authored detail maps, not shader noise.
   source=self.mat['bronze']if metal else self.mat['wood']
   for node in source.node_tree.nodes:
    if node.type=='TEX_IMAGE'and node.image and node.image.colorspace_settings.name=='Non-Color':
     t=m.node_tree.nodes.new('ShaderNodeTexImage');t.image=node.image
     if 'normal'in node.image.name.lower()or'nor_gl'in node.image.name.lower():
      nm=m.node_tree.nodes.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=.3;m.node_tree.links.new(t.outputs['Color'],nm.inputs['Color']);m.node_tree.links.new(nm.outputs['Normal'],m.node_tree.nodes.get('Principled BSDF').inputs['Normal'])
     elif'rough'in node.image.name.lower():m.node_tree.links.new(t.outputs['Color'],m.node_tree.nodes.get('Principled BSDF').inputs['Roughness'])
  for key,color in [('amber',(1,.29,.025)),('cyan',(.12,.85,.65)),('violet',(.42,.18,1)),('red',(1,.04,.13)),('green',(.35,.8,.13)),('silver',(.33,.63,1))]:
   m=C.pbr('W1_ICON_GLOW_'+key,color,.35,emission=2);m['w1_icon_emission']=True;self.mat[key]=m
 def mesh(self,*a,**kw):
  o=super().mesh(*a,**kw);o['w1_icon_region']=self.current;return o
 def text(self,*a,**kw):
  o=super().text(*a,**kw);o['w1_icon_region']=self.current;return o
 def glow(self,name,p,color='amber',power=1500,range=34):
  q=self.point(p);self.lights.append({'id':'icon-'+self.current+'-'+name,'native':list(q),'game':[q.x,q.z,-q.y],'color':color if color.startswith('#')else{'amber':'#ffb347','cyan':'#73f5db','violet':'#bea2ff','red':'#ff6486','green':'#a6e990','silver':'#a6d9ff'}[color],'candela':power,'dayCandela':power*.07,'range':range})
  data=bpy.data.lights.new('ICON_LIGHT_'+self.current+'_'+name,'POINT');data.energy=power*.45;data.color=tuple(int(self.lights[-1]['color'][i:i+2],16)/255 for i in(1,3,5));data.shadow_soft_size=.18;obj=bpy.data.objects.new(data.name,data);self.col.objects.link(obj);obj.location=q;obj['icon_light']=True;obj['day_energy']=power*.03;obj['night_energy']=power*.45;obj['w1_icon_region']=self.current
 def ellipsoid(self,name,p,r,mat,sides=40,rows=24,ribs=0):
  v=[];f=[]
  for i in range(rows+1):
   phi=.001+(math.pi-.002)*i/rows
   for j in range(sides):
    a=j/sides*TAU;rr=1+ribs*math.cos(a*10);v.append((p[0]+r[0]*math.sin(phi)*math.cos(a)*rr,p[1]+r[1]*math.sin(phi)*math.sin(a)*rr,p[2]+r[2]*math.cos(phi)))
  for i in range(rows):
   for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
  return self.mesh(name,v,f,mat,True)
 def crescent(self,name,p,r,depth,mat,angle=0):
  # A genuine concave crescent cross-section, extruded with a closed rim.
  outer=[(r*math.cos(math.radians(a)),r*math.sin(math.radians(a)))for a in range(48,313,4)]
  top=outer[0];bottom=outer[-1];cx=r*.58;rr=math.hypot(top[0]-cx,top[1]);a0=math.atan2(bottom[1],bottom[0]-cx);a1=math.atan2(top[1],top[0]-cx)
  # Return along the left (concave) arc of the inner circle, never the outer bulge.
  if a1>a0:a1-=TAU
  inner=[(cx+rr*math.cos(a0+(a1-a0)*i/66),rr*math.sin(a0+(a1-a0)*i/66))for i in range(1,66)]
  pts=outer+inner;v=[]
  for yy in[-depth/2,depth/2]:
   for x,z in pts:
    xx=x*math.cos(angle)-z*math.sin(angle);zz=x*math.sin(angle)+z*math.cos(angle);v.append((p[0]+xx,p[1]+yy,p[2]+zz))
  nn=len(pts);faces=[tuple(range(nn-1,-1,-1)),tuple(range(nn,nn*2))]+[(i,(i+1)%nn,(i+1)%nn+nn,i+nn)for i in range(nn)]
  return self.mesh(name,v,faces,mat,bevel=.055)
 def star(self,name,p,r,mat='bronze',points=5,depth=.2,angle=0):
  pts=[(p[0]+(r if i%2==0 else r*.43)*math.cos(angle+math.pi/2+i*math.pi/points),p[2]+(r if i%2==0 else r*.43)*math.sin(angle+math.pi/2+i*math.pi/points))for i in range(points*2)];v=[(x,p[1]+side*depth/2,z)for side in[-1,1]for x,z in pts];n=len(pts)
  return self.mesh(name,v,[tuple(range(n-1,-1,-1)),tuple(range(n,n*2))]+[(i,(i+1)%n,(i+1)%n+n,i+n)for i in range(n)],mat,bevel=.025)
 def pumpkin(self,name,p,r):
  # Actual eye/mouth openings, inner cavity and physical rim strips. No black decals.
  sides=160;rows=80;v=[];faces=[];edgecounts={};radius=(r,r*.80,r*.86)
  for scale in[1,.92]:
   for i in range(rows+1):
    phi=.001+(math.pi-.002)*i/rows
    for j in range(sides):
     a=j/sides*TAU;rib=1+.055*math.cos(a*10);v.append((p[0]+radius[0]*math.sin(phi)*math.cos(a)*rib*scale,p[1]+radius[1]*math.sin(phi)*math.sin(a)*rib*scale,p[2]+radius[2]*math.cos(phi)*scale))
  nn=(rows+1)*sides
  def opening(x,z):
   for side in[-1,1]:
    xx=(x-side*.36)/.24;zz=(z-.17)/.25
    if abs(xx)<1 and -.8<zz<1-abs(xx)*1.2:return True
   if abs(x)<.11 and -.25<z<-.02-abs(x)*.7:return True
   if abs(x)<.64 and -.57+.18*(x/.64)**2<z<-.29+.15*(x/.64)**2:
    if abs(x)<.08 and z>-.40:return False
    if .24<abs(x)<.34 and z<-.42:return False
    return True
   return False
  for i in range(rows):
   for j in range(sides):
    inds=(i*sides+j,i*sides+(j+1)%sides,(i+1)*sides+(j+1)%sides,(i+1)*sides+j);q=sum((Vector(v[a])for a in inds),Vector())/4
    faces.append(inds);faces.append(tuple(a+nn for a in reversed(inds)))
    for a,b in zip(inds,inds[1:]+inds[:1]):key=tuple(sorted((a,b)));edgecounts[key]=edgecounts.get(key,0)+1
  for(a,b),count in edgecounts.items():
   if count==1:faces.append((a,b,b+nn,a+nn))
  o=self.mesh(name+' ribbed carved thick shell',v,faces,'pumpkin',True);o['w1_true_cutouts']=True
  cuts=[[(.14,.19),(.61,.32),(.34,.54)],[(-.14,.19),(-.34,.54),(-.61,.32)],[(-.11,-.17),(.11,-.17),(0,.035)],[(-.65,-.30),(-.40,-.32),(-.40,-.42),(-.25,-.42),(-.25,-.30),(.12,-.30),(.12,-.42),(.25,-.42),(.25,-.29),(.64,-.25),(.56,-.54),(.30,-.58),(.30,-.49),(.15,-.49),(.15,-.59),(-.20,-.59),(-.20,-.48),(-.35,-.48),(-.35,-.56),(-.57,-.51)]]
  cutter_collection=bpy.data.collections.get('EDITABLE_ICON_CARVING_TOOLS')
  if not cutter_collection:cutter_collection=bpy.data.collections.new('EDITABLE_ICON_CARVING_TOOLS');bpy.context.scene.collection.children.link(cutter_collection)
  for ci,poly in enumerate(cuts):
   vv=[(p[0]+xx*r,p[1]+yy*r,p[2]+zz*r)for yy in[-1.4,-.08]for xx,zz in poly];nnn=len(poly);ff=[tuple(range(nnn-1,-1,-1)),tuple(range(nnn,2*nnn))]+[(i,(i+1)%nnn,(i+1)%nnn+nnn,i+nnn)for i in range(nnn)]
   tool=self.mesh(name+' editable precision carving tool '+str(ci),vv,ff,'iron');self.objects.remove(tool)
   for col in list(tool.users_collection):col.objects.unlink(tool)
   cutter_collection.objects.link(tool);tool.hide_render=True;tool.display_type='WIRE'
   mod=o.modifiers.new('Exact carved aperture '+str(ci),'BOOLEAN');mod.operation='DIFFERENCE';mod.solver='EXACT';mod.object=tool
  bevel=o.modifiers.new('Worn cut edge bevel','BEVEL');bevel.width=.032;bevel.segments=2
  self.tube(name+' twisted woody stem',[(p[0],p[1],p[2]+r*.80),(p[0]-.40,p[1]-.1,p[2]+r*1.05),(p[0]+.2,p[1]+.2,p[2]+r*1.28)],[r*.18,r*.12,r*.08],'bark',16)
  # A small internal flame sculpture leaves the cavity visibly hollow.
  self.ellipsoid(name+' inner golden flame',(p[0],p[1]-.8,p[2]-.7),(r*.16,r*.12,r*.25),'amber',24,14)
  self.glow(name+' front cavity',(p[0],p[1]-r*.73,p[2]-.8),'amber',4200,28)
 def aperture(self,target,name,poly,front,back):
  """A retained editable extrusion cutter gives smooth exact aperture edges."""
  vv=[(x,n,z)for n in[front,back]for x,z in poly];count=len(poly);ff=[tuple(range(count-1,-1,-1)),tuple(range(count,2*count))]+[(i,(i+1)%count,(i+1)%count+count,i+count)for i in range(count)]
  tool=self.mesh(name,vv,ff,'iron');self.objects.remove(tool);collection=bpy.data.collections.get('EDITABLE_ICON_CARVING_TOOLS')
  if not collection:collection=bpy.data.collections.new('EDITABLE_ICON_CARVING_TOOLS');bpy.context.scene.collection.children.link(collection)
  for col in list(tool.users_collection):col.objects.unlink(tool)
  collection.objects.link(tool);tool.hide_render=True;tool.display_type='WIRE';mod=target.modifiers.new(name,'BOOLEAN');mod.operation='DIFFERENCE';mod.solver='EXACT';mod.object=tool
 def gear(self,name,p,r,mat='bronze'):
  self.torus(name+' solidrim',p,r*.83,r*.13,mat,'Y',48,8)
  for j in range(24):
   a=j/24*TAU
   with self.frame((p[0]+r*.94*math.cos(a),p[1],p[2]+r*.94*math.sin(a)),0):
    o=self.box(name+' machined tooth',(0,0,0),(r*.20,r*.30,r*.26),mat,.03);center=self.point((0,0,0));rot=Matrix.Translation(center)@Matrix.Rotation(-a,4,'Y')@Matrix.Translation(-center);o.data.transform(rot)
  for j in range(6):a=j/6*TAU;self.tube(name+' structural spoke',[(p[0],p[1],p[2]),(p[0]+r*.78*math.cos(a),p[1],p[2]+r*.78*math.sin(a))],r*.07,mat,8)
  self.lathe(name+' centralhub',(p[0],p[1],p[2]),[(r*.18,-r*.2),(r*.18,r*.2)],mat,16)
 def motion(self,name,p,indices,type='rotate',axis='y',speed=.2,amp=.1):
  q=self.point(p);root=bpy.data.objects.new(name,None);self.col.objects.link(root);root.location=q;root['w1_icon_region']=self.current
  bpy.context.view_layer.update()
  for o in self.objects[indices:]:
   matrix=o.matrix_world.copy();o.parent=root;o.matrix_parent_inverse=root.matrix_world.inverted();o.matrix_basis=matrix;o['icon_dynamic_root']=name
  bpy.context.view_layer.update()
  self.animations.append({'node':name,'type':type,'axis':axis,'speed':speed,'amplitude':amp,'phase':len(self.animations)*1.83,'nightOnly':False})
  return root

def base(k,s):
 x,n,h=s['center'];r=s['radius'];sample=[]
 for j in range(32):
  a=j/32*TAU
  if s['id']in ['sky','ocean','underground']:gh=h
  else:gh=k.ground_height(x+r*math.cos(a),n+r*math.sin(a))
  if gh is not None:sample.append(gh)
 top=max(sample)+.12;bottom=min(sample)-.15;s['center'][2]=top
 with k.frame((x,n,0)):
  k.lathe(s['id']+' actual terrain bearing drum',(0,0,bottom),[(r,0),(r,top-bottom+.08),(r-.18,top-bottom+.22)],'stone_dark',64,True)
  for j,(rr,zz)in enumerate([(r-.12,top+.22),(r-.4,top+.42),(r-.7,top+.62)]):
   k.lathe(s['id']+' radial carved step tier '+str(j),(0,0,zz-.20),[(rr,0),(rr,.20)],'trim'if j%2==0 else'paving',64,True)
   verts=[Vector((x+rr*math.cos(a/64*TAU),n+rr*math.sin(a/64*TAU),zz))for a in range(64)]
   k.surfaces.append({'id':'icon-'+s['id']+'-radial-step-'+str(j),'kind':'walkable-polygon','nativeVertices':[list(v)for v in verts],'gameVertices':[[v.x,v.z,-v.y]for v in verts]})
  for j in range(24):
   a=j/24*TAU;k.tube('Engraved plinth radial inlay',[(math.cos(a)*(r-.4),math.sin(a)*(r-.4),top+.43),(math.cos(a)*(r-1.2),math.sin(a)*(r-1.2),top+.63)],.025,'bronze',5)
 s['support']={'groundHeightRange':[min(sample),max(sample)],'foundationBottom':bottom,'top':top,'sampleCount':len(sample),'worldSupport':'shared authored triangle terrain, or own sky/cave/dry-city layer'}
 return top+.62

def common(k):
 k.lathe('Clock pavilion foot',(0,0,0),[(5.2,0),(5.2,.45),(4.5,.9),(4.5,4.8),(4.9,5.1),(4.9,5.45)],'stone_dark',48,True)
 for j in range(12):
  a=j/12*TAU;k.column('Circus pedestal fluted pilaster',(4.35*math.cos(a),4.35*math.sin(a),.5),4,.34,'bronze')
 k.pumpkin('Eclipse carnival great lantern',(0,0,15),7.2)
 for z,r in[(5.7,5.1),(6,5.7),(6.3,5.3)]:k.torus('Clock stage carved cornice',(0,0,z),r,.18,'bronze','Z',64,8)
 # Clock face is a real convex dish, radial numerals and metal hands.
 k.torus('Park clock thickgoldbezel',(0,-4.55,3),2.1,.22,'bronze','Y',64,10)
 k.ellipsoid('Park clock porcelain dish',(0,-4.53,3),(1.96,.12,1.96),'ivory',48,20)
 for i in range(12):
  a=i/12*TAU;k.tube('Clock engravedhourmark',[(1.67*math.sin(a),-4.71,3+1.67*math.cos(a)),(1.9*math.sin(a),-4.71,3+1.9*math.cos(a))],.048,'iron',6)
 k.tube('Clock minute hand',[(0,-4.80,3),(.3,-4.80,4.55)],.075,'iron',8);k.tube('Clock hour hand',[(0,-4.83,3),(-.95,-4.83,3.4)],.09,'iron',8)
 for side in[-1,1]:
  k.tube('Pumpkin crown wrought iron scroll',[(side*4.5,0,5.6),(side*7,0,7),(side*8.4,0,11),(side*7.1,0,13)], [.2,.17,.14,.08],'bronze',12)
  for j in range(4):k.star('Carnival starred flank',(side*(5.7+j*.3),-.5,6.8+j*1.3),.38,'bronze')
 k.crescent('Crescent finial',(0,0,25),2.3,.42,'bronze',-.25)
 k.star('Crescent internalstar',(.8,-.1,25.1),.65,'amber')
 k.text('Park sculptural plaque','ECLIPSE CARNIVAL',(0,-5.0,.85),.53,'bronze')

def sky(k):
 k.lathe('Astrolabe stepped stellarpedestal',(0,0,0),[(6.3,0),(6.3,.5),(5.8,.9),(4.3,1.5),(3.4,2.0),(2.8,13)],'stone',16,True)
 for side in[-1,1]:
  k.tube('Moon spire sweeping buttress',[(side*8,0,.5),(side*7.5,0,9),(side*4.8,0,17),(side*3.3,0,20)],[.6,.52,.35,.18],'trim',12,True)
  k.tube('Moon spire inlaid silver rail',[(side*8,-.5,.5),(side*7.5,-.5,9),(side*4.8,-.5,17),(side*3.3,-.5,20)],.065,'silver',8)
 for j in range(4):
  a=j/4*TAU;k.column('Observatory open portico support',(4.5*math.cos(a),4.5*math.sin(a),1),10,.55,'trim')
 for z,r in[(13,4.1),(13.6,4.7),(14.1,4.2)]:k.torus('Stellar deck encircling moulding',(0,0,z),r,.24,'bronze','Z',64,10)
 start=len(k.objects);k.torus('Astrolabe engraved equatorial ring',(0,0,24),10,.18,'bronze','Y',128,10)
 for j in range(48):
  a=j/48*TAU;k.tube('Celestial calendar minute mark',[(9.6*math.cos(a),-.05,24+9.6*math.sin(a)),(10.25*math.cos(a),-.05,24+10.25*math.sin(a))],.045,'silver',6)
 k.motion('ICON_SKY_ORBIT',(0,0,24),start,'rotate','z',.08,.1)
 with k.frame((0,0,24),math.pi/3):k.torus('Intersecting armillary meridian',(0,0,0),8.2,.2,'patina','Y',96,10)
 k.crescent('Moon held within celestialmachine',(0,-.1,24),6.4,.8,'ivory',-.2)
 k.star('Sky guiding north star',(2,-1,24),1.9,'silver')
 k.tube('Spire topneedle',[(0,0,32),(0,0,37.4)],[.25,.02],'bronze',12)
 for z in[17,35.2]:k.ellipsoid('Suspended celestial glass orb',(0,0,z),(.6,.6,.6),'silver',20,12)
 k.text('Sky copper foundation inscription','MOONFALL',(0,-6.1,1),.65,'bronze');k.glow('astrolabe-light',(0,-5,23),'silver',5200,48)

def ocean(k):
 k.lathe('Tide throne hexagonalbasin',(0,0,0),[(6.7,0),(6.7,.8),(5.9,1.15),(5.6,2.6),(6.2,3)],'stone',12,True)
 for j in range(10):
  a=j/10*TAU;x,n=5.3*math.cos(a),5.3*math.sin(a);k.column('Tidal crown eroded column',(x,n,2.8),4.5,.48,'patina')
  # Different crown prongs are physically fractured at different heights.
  h=6.3+(j%3)*.55;k.mesh('Crown sculpted oceanlilyprong',[(x-.85,n-.5,7),(x+.85,n-.5,7),(x+.3,n-.2,7+h),(x,n-.5,7+h+1.4),(x-.3,n-.2,7+h),(x-.85,n+.5,7),(x+.85,n+.5,7),(x,n+.35,7+h)],[(0,1,2,3,4),(5,7,6),(0,5,6,1),(1,6,7,2),(4,7,5,0),(2,7,4,3)],'patina',bevel=.06)
  k.ellipsoid('Crown set luminousseaopal',(x,n-.48,8.5),(.32,.22,.55),'cyan',20,12)
 for z in[7,8]:k.torus('Massive lostcrownband',(0,0,z),5.7,.48,'patina','Z',64,12)
 k.tube('Royaltridentstruckstonecentralshaft',[(0,0,4),(0,0,18),(0,0,22.0)],[.4,.30,.05],'bronze',12)
 for side in[-1,1]:
  k.tube('Royaltridentcurvedtine',[(0,0,14.4),(side*3.7,0,15.5),(side*4.3,0,20.2)],[.33,.28,.07],'bronze',12)
  k.tube('Seacrown spirallingcoral',[(side*6,2,1),(side*7,2,3),(side*6.5,1.5,5),(side*8.3,1.2,7.4)],[.3,.24,.17,.02],'pumpkin',9)
 k.crescent('Tide glyph',(0,-.45,15.6),1.8,.25,'cyan',math.pi/2)
 for j in range(8):
  a=j/8*TAU;k.ellipsoid('Tidal pearl',(3.9*math.cos(a),3.9*math.sin(a),3.8),(.33,.33,.33),'ivory',20,12)
 k.text('Tidal plaque','CROWN OF THE TIDES',(0,-6.2,.5),.50,'bronze');k.glow('tideopal',(0,-6.6,8),'cyan',3600,33)

def underground(k):
 k.lathe('Foundry basaltkilnbearing',(0,0,0),[(7,0),(7,1.1),(6.2,1.6),(6.2,4),(5.5,4.5)],'stone_dark',12,True)
 # Large sculpted skull: hemispherical cranium, separate cheekbones and jaw.
 v=[];f=[];rows=50;sides=96
 for i in range(rows+1):
  p=.001+(math.pi-.002)*i/rows
  for j in range(sides):
   a=j/sides*TAU;v.append((7.0*math.sin(p)*math.cos(a),4.8*math.sin(p)*math.sin(a),12+7.3*math.cos(p)))
 for i in range(rows):
  for j in range(sides):
   ids=(i*sides+j,i*sides+(j+1)%sides,(i+1)*sides+(j+1)%sides,(i+1)*sides+j);c=sum((Vector(v[a])for a in ids),Vector())/4;x,z=c.x,c.z-12
   eyes=any(((x-side*2.4)/1.8)**2+((z-1.2)/1.6)**2<1 for side in[-1,1]);nose=abs(x)<.9 and-2.5<z<-.4-abs(x)*.9;mouth=abs(x)<3.7 and-6.1<z<-3.5
   f.append(ids)
 skull=k.mesh('Hollow furnace skull carvedcranium',v,f,'bone',True);mod=skull.modifiers.new('Skull physicalstonewallthickness','SOLIDIFY');mod.thickness=.35
 for side in[-1,1]:
  poly=[(side*2.4+1.83*math.cos(j/64*TAU),13.2+1.65*math.sin(j/64*TAU))for j in range(64)];k.aperture(skull,'Skull precise orbital socket '+str(side),poly,-6,-.3)
 k.aperture(skull,'Skull carved nasal aperture',[(-.9,9.5),(.9,9.5),(0,11.7)],-6,-.3)
 k.aperture(skull,'Skull open jaw cavity',[(-3.8,5.8),(3.8,5.8),(3.8,8.6),(-3.8,8.6)],-6,-.3)
 for side in[-1,1]:
  k.ellipsoid('Sunken furnace eye',(side*2.4,-3.85,13.2),(1.2,.22,1),'amber',32,16)
  k.tube('Skull projectingcheekarch',[(side*5.8,-3,11.8),(side*5.3,-4.2,9.6),(side*3.9,-4.4,8.1)],[.6,.75,.55],'bone',12)
 for j in range(9):
  x=(j-4)*.83;k.box('Separate upper carved tooth',(x,-4.1,8.3),(.65,.85,1.55),'bone',.16);k.box('Separate lower carved tooth',(x,-3.8,6.5),(.65,.85,.9),'bone',.14)
 k.tube('Skull curvedlowerjaw',[(-4.1,-2,7),(-3.8,-4,5.9),(0,-4.5,5.5),(3.8,-4,5.9),(4.1,-2,7)],.7,'bone',14)
 for side in[-1,1]:
  k.lathe('Foundry side chimney',(side*8,1,0),[(1.7,0),(1.7,.6),(1.1,1),(1.1,23),(1.6,23.2),(1.6,24)],'iron',20,True)
  for z in[4,9,14,19]:k.torus('Chimneyhotband',(side*8,1,z),1.2,.12,'bronze','Z',24,8)
  # Solid interlinked ovals have alternating orientation, not an abstract curve.
  for j in range(15):
   t=j/14;x=side*(6.4+1.6*t);n=-.2;z=17.5+6*t-2.5*math.sin(t*math.pi)
   k.torus('Giant forgedchainlink',(x,n,z),.48,.13,'iron','Y'if j%2 else'X',24,8)
  k.tube('Iron reliquaryhorn',[(side*5,0,16),(side*7,1,21),(side*6.5,1.5,25.8)],[.9,.58,.06],'iron',14)
 for side in[-1,1]:k.gear('Foundry flywheel',(side*6.6,-1.6,4),2,'bronze')
 k.torus('Embercrown ironhalo',(0,.8,15.4),8.9,.18,'bronze','Y',96,10)
 k.text('Foundry plaque','ASHEN RELIQUARY',(0,-6.2,.5),.6,'bronze');k.glow('skull-aperture',(0,-5.0,11),'amber',8500,45)

def forest(k):
 rng=random.Random(7329)
 def grow(name,controls,radii,mat='bark',sides=10,solid=False):
  # Curved growth with uneven taper replaces the former repeated straight spikes.
  controls=[Vector(p)for p in controls];pts=[];rr=[]
  for index in range(len(controls)-1):
   p0=controls[max(0,index-1)];p1=controls[index];p2=controls[index+1];p3=controls[min(len(controls)-1,index+2)]
   for j in range(7):
    t=j/7;pts.append(.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t*t+(-p0+3*p1-3*p2+p3)*t*t*t));rr.append(radii[index]*(1-t)+radii[index+1]*t)
  pts.append(controls[-1]);rr.append(radii[-1]);return k.tube(name,pts,rr,mat,sides,solid)
 # A hollow trunk formed by growing, twisting ribs with an actual front opening.
 for j in range(16):
  a=j/16*TAU
  if math.sin(a)<-.65:continue
  pts=[]
  for q in range(15):
   t=q/14;rad=4.2*(1-t*.6);aa=a+.3*math.sin(t*4);pts.append((rad*math.cos(aa)+math.sin(t*4)*1.7,rad*math.sin(aa),t*27))
  k.tube('Ancient hollow spiralling trunkbuttress',pts,[.78*(1-i/18)for i in range(15)],'bark',10,True)
 for j in range(12):
  a=j/12*TAU+rng.uniform(-.12,.12);r=rng.uniform(7.4,9.2);twist=rng.uniform(-.3,.3);grow('Ancient spreading curvedroot',[(0,0,2),(3*math.cos(a+.12),3*math.sin(a+.12),1.6),(r*.65*math.cos(a+twist),r*.65*math.sin(a+twist),.7),(r*math.cos(a),r*math.sin(a),.25)],[1.1,.8,.44,.08],sides=12,solid=True)
 for j in range(9):
  a=j/9*TAU+rng.uniform(-.23,.23);reach=rng.uniform(8.6,11.5);start=rng.uniform(14,23);bend=rng.uniform(-.35,.35);rise=rng.uniform(7.5,11)
  branch=[(.5*math.cos(a),.5*math.sin(a),start),(3.3*math.cos(a-.14),3*math.sin(a-.14),start+1.1),(reach*.67*math.cos(a+bend),reach*.67*math.sin(a+bend),start+rise*.53),(reach*math.cos(a+bend*.7),reach*math.sin(a+bend*.7),start+rise),(reach*.93*math.cos(a+bend+.15),reach*.93*math.sin(a+bend+.15),min(37,start+rise+2.3))]
  grow('Gnarled asymmetric antlerlimb '+str(j),branch,[1.15,.87,.57,.24,.025],sides=12)
  for fork in range(2+(j%3==0)):
   index=1+fork;origin=Vector(branch[index]);side=-1 if(fork+j)%2 else 1;ang=a+bend+side*rng.uniform(.55,1.10);length=rng.uniform(2.5,4.9);lift=rng.uniform(3.2,6.1)
   mid=origin+Vector((math.cos(ang)*length*.65,math.sin(ang)*length*.65,lift*.45));tip=origin+Vector((math.cos(ang+.2)*length,math.sin(ang+.2)*length,lift));tip.z=min(37.4,tip.z)
   grow('Unequal antler fork '+str(j)+'-'+str(fork),[origin,mid,tip],[.44-fork*.08,.23-fork*.04,.018],sides=9)
   if fork==0:
    twig=mid+Vector((math.cos(ang-.7)*2.1,math.sin(ang-.7)*2.1,3.2));twig.z=min(37.6,twig.z);grow('Living branch split tines',[mid,(mid+twig)/2+Vector((.2,-.4,.2)),twig],[.17,.10,.012],sides=7)
 for j in range(9):
  a=rng.random()*TAU;z=rng.uniform(8,24);k.ellipsoid('Ancient tree naturalgrowthburl',(2.7*math.cos(a)+1.0*math.sin(z*.14),2.7*math.sin(a),z),(rng.uniform(.4,.8),rng.uniform(.5,.9),rng.uniform(.7,1.4)),'bark',20,12)
 for side in[-1,1]:
  k.ellipsoid('Watching tree sunkeneye',(side*1.5,-3.5,13.5),(.66,.2,.28),'green',28,14)
  k.tube('Tree wrinkledbrow',[(side*.6,-3.5,14),(side*1.5,-3.55,14.3),(side*2.3,-3.2,14.6)],[.22,.31,.18],'bark',10)
 k.lathe('Hollow tree inneraltar',(0,0,0),[(2.4,0),(2.4,.4),(1.8,.8),(1.4,2.4),(2,2.6)],'stone_dark',20,True)
 k.ellipsoid('Witch heartglow inactualhollow',(0,-.3,7),(1.3,.9,2.0),'green',32,20)
 for j in range(14):
  a=j/14*TAU;z=2.8+(j%3)*1.8;k.tube('Hollowtree thinritualpendantcord',[(3*math.cos(a),3*math.sin(a),15),(3*math.cos(a),3*math.sin(a),z)],.025,'cloth',6);k.star('Tree pendantbonecharm',(3*math.cos(a),3*math.sin(a)-.05,z),.35,'bone')
 for j in range(12):
  a=j/12*TAU;k.lathe('Root shrine mushroomstem',(6.5*math.cos(a),6.5*math.sin(a),.3),[(.15,0),(.16,.8)],'ivory',12);k.ellipsoid('Shrine luminousmushroomcap',(6.5*math.cos(a),6.5*math.sin(a),1.2),(.55,.55,.25),'green',20,12)
 k.text('Tree physicalinscription','THE ANTLER WITNESS',(0,-7.8,.6),.48,'bronze');k.glow('hollowtree',(0,-4.5,11),'green',3800,35)

def academy(k):
 # Gothic four-legged stone lectern supporting a monumental open spellbook.
 for side in[-1,1]:
  for n in[-3,3]:k.column('Grimoire rostrum pier',(side*5,n,0),10,.62,'stone')
  k.tube('Grimoire flyingbuttress',[(side*8,0,0),(side*7,0,5),(side*4.5,0,10)],[.6,.5,.35],'trim',10,True)
 for z,r in[(9.8,5.4),(10.2,6.1),(10.6,5.6)]:k.torus('Grimoire circular dais',(0,0,z),r,.3,'trim','Z',64,10)
 k.lathe('Grimoire centralcarvedspine',(0,0,10.7),[(1.3,0),(1.2,.5),(.8,2.6)],'bronze',24)
 start=len(k.objects)
 # Two curved leaves are solid with layered exposed paper edges.
 for side in[-1,1]:
  v=[];w=5.7;length=7.8
  for layer in[0,.65]:
   for i in range(25):
    t=i/24;x=side*(.12+t*w);z=14+1.6*math.sin(t*math.pi*.7)+layer
    for n in[-length/2,length/2]:v.append((x,n,z))
  num=50;faces=[]
  for i in range(24):
   a=i*2;faces.extend([(a,a+2,a+3,a+1),(num+a+1,num+a+3,num+a+2,num+a),(a,a+num,a+num+2,a+2),(a+1,a+3,a+num+3,a+num+1)])
  faces.extend([(0,1,51,50),(48,98,99,49)]);k.mesh('Grimoire shaped boundpagestack',v,faces,'paper',True)
  for j in range(8):
   pts=[]
   for i in range(25):
    t=i/24;pts.append((side*(.12+t*w),-length/2-.025,14+1.6*math.sin(t*math.pi*.7)+j*.078))
   k.tube('Individual curved gildedpageedge',pts,.013,'bronze',5)
  pts=[(side*(.12+i/24*w),0,14.72+1.6*math.sin(i/24*math.pi*.7))for i in range(25)]
  for row in range(10):
   nn=-3.05+row*.62
   for word in range(3):
    a=.65+word*1.65;b=a+1.1;points=[(side*(a+(b-a)*i/8),nn,14.76+1.6*math.sin((a+(b-a)*i/8)/w*math.pi*.7))for i in range(9)]
    k.tube('Engraved arcaneletterline',points,.028,'violet'if row%4==0 else'bronze',5)
  for nn in[-4.05,4.05]:k.tube('Spellbook physicalleathercoverlip',[(side*.15,nn,13.9),(side*3,nn,15.2),(side*6.1,nn,15.45)],.16,'velvet',10)
 k.tube('Book central goldbinding',[(0,-4.1,14.2),(0,4.1,14.2)],.18,'bronze',10)
 k.motion('ICON_ACADEMY_GRIMOIRE',(0,0,14.5),start,'float','y',.8,.35)
 for side in[-1,1]:
  k.tube('Magic ritual flyingarc',[(side*7,1,4),(side*9,1.5,12),(side*8,1.2,21),(side*4,1,27)],[.12,.16,.13,.04],'bronze',12)
  for j in range(5):k.star('Floating grimoirecelestialglyph',(side*(6.7-j*.7),-.5,18+j*2.1),.35+j*.06,'violet',6)
 k.crescent('Grimoire giant moonofknowledge',(0,1,25.3),4.5,.45,'ivory',-.3)
 k.star('Academy moonstar',(1.5,.4,25.7),1,'violet')
 k.text('Grimoire pedestalinscription','MIDNIGHT GRIMOIRE',(0,-6.2,.6),.54,'bronze');k.glow('booklight',(0,-5,15),'violet',4800,40)

def ancient(k):
 for side in[-1,1]:
  k.lathe('Masktower basaltpier',(side*6.7,0,0),[(1.5,0),(1.5,.6),(1.0,1.1),(1.0,15.3),(1.3,15.8)],'stone_dark',16,True)
  k.column('Masktower redcarvedupperpost',(side*6.7,0,15.8),5,.52,'redwood')
  for j in range(8):
   z=1.5+j*1.7;k.torus('Maskpost goldcollar',(side*6.7,0,z),1.05,.09,'bronze','Z',24,8)
 # An actual curved pavilion roof with overhanging eaves and separate ridge tiles.
 for zz,width,depth in[(16,19,6),(20.5,15,5)]:
  v=[]
  for i in range(33):
   x=-width/2+width*i/32;rise=1.7*(1-abs(x)/(width/2))**.65+.6*(abs(x)/(width/2))**5
   for n in[-depth/2,depth/2]:v.append((x,n,zz+rise))
  roof=k.mesh('Masktower upwardcurvedeave',v,[(i*2,i*2+2,i*2+3,i*2+1)for i in range(32)],'slate',True);sol=roof.modifiers.new('Roof physical thickness','SOLIDIFY');sol.thickness=.22
  for side in[-1,1]:k.tube('Pavilion returnedgilt eaverim',[(-width/2,side*depth/2,zz+.6),(-width*.25,side*depth/2,zz+1.1),(0,side*depth/2,zz+1.7),(width*.25,side*depth/2,zz+1.1),(width/2,side*depth/2,zz+.6)],.12,'bronze',10)
  for i in range(25):
   x=-width/2+width*i/24;rise=1.7*(1-abs(x)/(width/2))**.65+.6*(abs(x)/(width/2))**5;k.tube('Pavilion individual tileridge',[(x,-depth/2,zz+rise+.08),(x,depth/2,zz+rise+.08)],.10,'stone_dark',7)
 # A sculptural ceremonial mask with projecting brow, nose, cheeks and fangs.
 k.ellipsoid('Demonmask convex mainface',(0,-.5,11.5),(4.8,1.4,4.5),'redwood',64,40)
 for side in[-1,1]:
  k.ellipsoid('Demonmask recessedblackeye',(side*1.9,-1.72,12.5),(1.25,.17,.48),'charcoal',32,18)
  k.ellipsoid('Demonmask goldeniris',(side*1.9,-1.93,12.5),(.32,.12,.32),'amber',24,16)
  k.tube('Demonmask fiercecurvedbrow',[(side*.5,-1.65,13),(side*1.9,-1.85,13.6),(side*3.3,-1.4,13.8)],[.3,.5,.23],'bronze',12)
  k.tube('Demonmask longcurvedhorn',[(side*3.3,0,14.5),(side*4.8,.1,17),(side*4.1,.25,19.6)],[.72,.45,.03],'bone',14)
  k.tube('Demonmask ivoryfang',[(side*2.4,-1.1,8.2),(side*2.1,-1.9,9.9),(side*1.8,-1.7,10.5)],[.36,.28,.02],'bone',12)
  for j in range(3):k.tube('Demonmask engravedcheekscar',[(side*2.4,-1.55,11.5-j*.6),(side*4.1,-1.0,11.1-j*.6)],.06,'bronze',7)
 k.ellipsoid('Demonmask distinctnose',(0,-1.75,11.3),(.67,.83,1),'bronze',32,20)
 k.ellipsoid('Demonmask mouthrecess',(0,-1.5,9.2),(1.9,.25,.7),'charcoal',32,18)
 for j in range(6):k.box('Mask individualgoldtooth',((j-2.5)*.42,-1.84,9.55),(.31,.25,.47),'bone',.05)
 for side in[-1,1]:
  k.tube('Pavilion lantern suspendedchain',[(side*7.8,-2,16.8),(side*7.8,-2,12.8)],.04,'iron',8)
  k.ellipsoid('Hanging grand pleatedpaperlantern',(side*7.8,-2,11.4),(1.3,1.3,1.7),'amber',40,28)
  for j in range(12):
   a=j/12*TAU;k.tube('Lantern physicalthinbamboorib',[(side*7.8+.4*math.cos(a),-2+.4*math.sin(a),9.8),(side*7.8+1.3*math.cos(a),-2+1.3*math.sin(a),11.4),(side*7.8+.4*math.cos(a),-2+.4*math.sin(a),13)],.025,'bronze',6)
  for j in range(8):k.tube('Lantern hangingtassel',[(side*7.8+(j-3.5)*.1,-2,9.7),(side*7.8+(j-3.5)*.12,-2,8.3)],.027,'cloth',6)
 k.crescent('Masktower rooftopsignet',(0,0,25.7),2.1,.25,'bronze',math.pi/2)
 k.star('Rooftop guardianstar',(0,-.3,26),.6,'amber',6)
 k.text('Masktower ceremonialplaque','LANTERN COURT',(0,-1.5,20),.55,'bronze');k.glow('maskeyes',(0,-3.5,12),'amber',5800,38)

def anime(k):
 # Fragmented seal: distinct radial concrete blades and a broken floating torus.
 k.lathe('Fracturedseal polygonalcivicbase',(0,0,0),[(9.5,0),(9.5,.7),(8.5,1),(8.5,1.5)],'charcoal',12,True)
 for j in range(6):
  a=j/6*TAU;x,n=7.8*math.cos(a),7.8*math.sin(a);hh=12+(j%3)*2.4
  with k.frame((x,n,1.5),a):
   k.mesh('Slanted ritualconcreteblade',[(-.65,-.75,0),(.65,-.75,0),(1.5,-.75,hh),(0,-.75,hh+1),(-.65,.75,0),(.65,.75,0),(1.5,.75,hh),(0,.75,hh+1)],[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],'stone_dark',bevel=.08,solid=True)
   k.tube('Sealblade incisedenergychannel',[(0,-.79,.8),(.7,-.79,hh-1)],.065,'red',7)
 start=len(k.objects);radius=10.5;center=23
 for segment in range(12):
  if segment in[2,8]:continue
  a0=segment/12*TAU+.045;a1=(segment+1)/12*TAU-.045;rr=radius+(.35 if segment in[1,7]else 0);v=[]
  for i in range(13):
   a=a0+(a1-a0)*i/12
   for j in range(8):b=j/8*TAU;v.append(((rr+.47*math.cos(b))*math.cos(a),.62*math.sin(b),center+(rr+.47*math.cos(b))*math.sin(a)))
  f=[(i*8+j,i*8+(j+1)%8,(i+1)*8+(j+1)%8,(i+1)*8+j)for i in range(12)for j in range(8)];f+=[tuple(range(7,-1,-1)),tuple(12*8+j for j in range(8))];k.mesh('Suspended physicalfracturedannulus',v,f,'seal',True)
  a=(a0+a1)/2;k.star('Solid energysealingglyph',(rr*math.cos(a),-.72,center+rr*math.sin(a)),.55,'red',6,angle=-a)
 k.motion('ICON_ANIME_FRACTURED_SEAL',(0,0,23),start,'rotate','z',.12,.1)
 k.star('Seal heart suspendedstar',(0,-.4,23),4,'red',6,.22)
 for side in[-1,1]:k.tube('Fractured seal hangingphysicalchain',[(side*7.8,0,13),(side*6.8,0,17),(side*7.4,0,22)],.09,'iron',8)
 for j in range(18):
  a=j/18*TAU;k.box('Civicradialsealingpaper',(6.8*math.cos(a),6.8*math.sin(a),1.65),(.55,.9,.04),'paper',.008)
 k.text('Fractured monument caption','THE FRACTURED SEAL',(0,-8.8,.7),.54,'bronze');k.glow('sealcore',(0,-4.5,23),'red',6300,45)

BUILDERS={'common':common,'sky':sky,'ocean':ocean,'underground':underground,'forest':forest,'academy':academy,'ancient':ancient,'anime':anime}

def build():
 k=IconKit();before={p:sha(ROOT/p)for p in ['assets/production/world-v1/master/world-v1-lighting-r4.blend','assets/production/world-v1/regions/common/editable.blend']};records=[]
 for s in SPECS:
  k.current=s['id'];idx=len(k.objects);top=base(k,s);x,n,_=s['center'];s['center'][2]=top
  with k.frame((x,n,top)):BUILDERS[s['id']](k)
  bpy.context.view_layer.update()
  objects=k.objects[idx:];points=[o.matrix_world@Vector(v)for o in objects for v in o.bound_box];b={'minX':min(p.x for p in points),'maxX':max(p.x for p in points),'minN':min(p.y for p in points),'maxN':max(p.y for p in points),'minH':min(p.z for p in points),'maxH':max(p.z for p in points)}
  record={**s,'region':s['id'],'position':[x,top,-n],'nativePosition':[x,n,top],'height':b['maxH']-b['minH'],'bounds':b,'sourceMeshObjects':len(objects),'interpretation':'Sculptural park wayfinding and photo landmark; not a completed attraction','visualApproval':'under-review'};records.append(record)
  print('ICON_AUTHORED',s['id'],len(objects),flush=True)
 for image in bpy.data.images:
  if image.source=='FILE':image.pack()
 scene=bpy.context.scene;scene['production_stage']='eight distinct Blender landmarks; runtime/art review pending';scene['landmark_records']=json.dumps(records,ensure_ascii=False)
 # Editable source preserves every independent modeled structural piece.
 source=OUT/'editable.blend';bpy.context.preferences.filepaths.save_version=0
 if source.exists():
  oldsha=sha(source);rep=OUT/'report.json'
  if rep.exists()and json.loads(rep.read_text(encoding='utf-8')).get('sourceSha256')!=oldsha:raise RuntimeError('Manual source changed; preserve it before regenerating')
  hist=OUT/'history';hist.mkdir(exist_ok=True);archive=hist/(oldsha+'-editable.blend')
  if not archive.exists():shutil.copy2(source,archive)
 bpy.ops.wm.save_as_mainfile(filepath=str(source));source_sha=sha(source)
 texture_report=runtime_textures(k.objects,OUT/'runtime-textures')
 # Merge by region/material/moving parent to retain authored pivot motion.
 deps=bpy.context.evaluated_depsgraph_get();buckets={}
 for o in k.objects:
  if o.type!='MESH':continue
  data=bpy.data.meshes.new_from_object(o.evaluated_get(deps),depsgraph=deps);matrix=o.matrix_world.copy();parent=o.parent
  if parent:matrix=parent.matrix_world.inverted()@matrix
  data.transform(matrix);key=(o.get('w1_icon_region','common'),data.materials[0].name,parent.name if parent else'');buckets.setdefault(key,[]).append(data)
 runtime=bpy.data.collections.new('RUNTIME_ICON_BATCHES');scene.collection.children.link(runtime);selection=[];triangles=0
 for(region,material,parent),parts in buckets.items():
  bm=bmesh.new();data=bpy.data.meshes.new('Icon material batch')
  for part in parts:bm.from_mesh(part)
  bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(bpy.data.materials[material]);data.calc_loop_triangles();triangles+=len(data.loop_triangles)
  for p in data.polygons:p.material_index=0
  o=bpy.data.objects.new('ICON_'+region+'_'+material+('_dynamic'if parent else''),data);runtime.objects.link(o);o['w1_icon_region']=region;o['w1_role']='park-landmark';o['authoring']='Blender';o['visual_approval']='under-review'
  if parent:o.parent=bpy.data.objects[parent]
  selection.append(o)
 for animation in k.animations:selection.append(bpy.data.objects[animation['node']])
 bpy.ops.object.select_all(action='DESELECT')
 for o in selection:o.select_set(True)
 bpy.ops.export_scene.gltf(filepath=str(GLB),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False,export_cameras=False,export_lights=False)
 layout={'schemaVersion':1,'id':'icons','collection':k.col.name,'coordinates':'Absolute X,H,-N already applied by glTF export; no second origin translation','source':'assets/production/world-v1/icons/editable.blend','sourceSha256':source_sha,'runtime':'assets/world-v1/icons.glb','runtimeSha256':sha(GLB),'landmarks':records,'colliders':k.solids,'walkSurfaces':k.surfaces,'lightMarkers':k.lights,'animations':k.animations,'nightNodes':[],'sharedTerrainSha256':REFERENCE['sourceSha256'],'sharedSurfaceRulesSha256':REFERENCE['rulesSha256'],'status':'authored, exported, under visual review','userApproved':False}
 write(OUT/'layout.json',layout);runtime_layout=ROOT/'assets/world-v1/icons/layout.json';runtime_layout.parent.mkdir(parents=True,exist_ok=True);write(runtime_layout,layout)
 report={'sourceSha256':source_sha,'runtimeSha256':sha(GLB),'source':layout['source'],'runtime':layout['runtime'],'bytes':GLB.stat().st_size,'landmarkCount':8,'sourceMeshObjects':len(k.objects),'runtimeMeshes':len(buckets),'triangles':triangles,'colliders':len(k.solids),'walkSurfaces':len(k.surfaces),'animations':k.animations,'textures':texture_report,'sourceCredits':['assets/production/entrance-lake-v2/textures/sources.json','assets/production/entrance-lake-v2/textures/baked/material-bake-report.json','assets/production/seven-zones-v3/materials/sources.json'],'frozenSourcesUnchanged':all(sha(ROOT/p)==s for p,s in before.items()),'frozenSources':before,'rendered':[],'visualApproval':False,'runtimeIntegrated':False,'limitations':['Independent sculptural additions; existing regional architecture remains draft','Runtime camera, collision and material checks are independent from Blender renders','Not all landmark bases have flat surrounding terrain; foundations extend below sampled lowest edge']}
 write(OUT/'report.json',report);print('ICONS_EXPORT_READY',json.dumps({'bytes':GLB.stat().st_size,'meshes':len(buckets),'triangles':triangles}),flush=True)

def render():
 bpy.ops.wm.open_mainfile(filepath=str(OUT/'editable.blend'));scene=bpy.context.scene;report=json.loads((OUT/'report.json').read_text(encoding='utf-8'));layout=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));records={x['id']:x for x in layout['landmarks']};selected_views=set(args.views.split(','));report['rendered']=[r for r in report.get('rendered',[])if r['view']not in selected_views]
 scene.render.engine='CYCLES';scene.cycles.samples=args.samples;scene.cycles.use_denoising=True;scene.render.resolution_x=args.width;scene.render.resolution_y=round(args.width*3/4);scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.render.use_persistent_data=True
 try:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for d in prefs.devices:d.use=d.type=='OPTIX'
  scene.cycles.device='GPU'if any(d.use for d in prefs.devices)else'CPU'
 except:scene.cycles.device='CPU'
 world=bpy.data.worlds.new('ICON_REVIEW_WORLD');world.use_nodes=True;scene.world=world;bg=world.node_tree.nodes.get('Background')
 def light(name,type,p,energy,color,size=10):
  data=bpy.data.lights.new(name,type);data.energy=energy;data.color=color
  if type=='AREA':data.shape='DISK';data.size=size
  o=bpy.data.objects.new(name,data);scene.collection.objects.link(o);o.location=p;return o
 sun=light('ICON_REVIEW_SUN','SUN',(0,0,80),2.4,(1,.82,.62));sun.rotation_euler=(math.radians(25),math.radians(-30),math.radians(-25));sun.data.angle=math.radians(10)
 camdata=bpy.data.cameras.new('ICON_REVIEW_CAMERA');camera=bpy.data.objects.new(camdata.name,camdata);scene.collection.objects.link(camera);scene.camera=camera;camdata.lens=46;camdata.clip_end=1000
 renderdir=OUT/'renders';renderdir.mkdir(exist_ok=True)
 fill=light('ICON_REVIEW_MOON','AREA',(0,0,0),1000,(.38,.52,1),25)
 for view in args.views.split(','):
  id=view.removesuffix('-close');close=view.endswith('-close')
  if id not in records:continue
  s=records[id];x,n,z=s['nativePosition'];h=s['height'];center=Vector((x,n,z+h*.48));distance=max(42,h*1.9)
  if close:
   center=Vector((x,n-1,z+h*(.46 if id=='common'else .51)));distance=h*1.05;camera.location=(x+distance*.18,n-distance,z+h*.46);camdata.lens=57
  else:camera.location=(x+distance*.58,n-distance,z+h*.56);camdata.lens=46
  camera.rotation_euler=(center-camera.location).to_track_quat('-Z','Y').to_euler();fill.location=(x+15,n-15,z+h*.7);fill.rotation_euler=(center-fill.location).to_track_quat('-Z','Y').to_euler()
  # Independent icon turntable views: other icons are hidden, not scene composites.
  for o in scene.objects:
   if o.get('w1_icon_region'):o.hide_render=o['w1_icon_region']!=id or any(c.name=='EDITABLE_ICON_CARVING_TOOLS'for c in o.users_collection)
  # Actual shallow photo ground surface supplies readable contact shadows.
  bpy.ops.mesh.primitive_plane_add(size=max(60,s['radius']*5),location=(x,n,s['support']['groundHeightRange'][0]-.1));floor=bpy.context.object;floor.name='ICON_REVIEW_GROUND';floor.data.materials.append(bpy.data.materials.get('E2_paving'))
  for night in[False,True]:
   bg.inputs['Color'].default_value=((.07,.11,.22,1)if night else(.46,.55,.66,1));bg.inputs['Strength'].default_value=.32 if night else .65;sun.data.energy=.12 if night else 2.4;fill.data.energy=1700 if night else 900
   for o in scene.objects:
    if o.get('icon_light'):o.data.energy=o['night_energy']if night else o['day_energy']
   for material in bpy.data.materials:
    if material.get('w1_icon_emission'):material.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=3 if night else .22
   file=renderdir/(view+('-night.png'if night else'-day.png'));scene.render.filepath=str(file);bpy.ops.render.render(write_still=True);report['rendered'].append({'view':view,'night':night,'path':file.relative_to(ROOT).as_posix(),'sha256':sha(file),'width':args.width,'height':scene.render.resolution_y,'kind':'actual Blender isolated-landmark preview; not full-world game capture'})
   write(OUT/'report.json',report)
  bpy.data.objects.remove(floor,do_unlink=True)
 print('ICONS_RENDERS_READY',len(report['rendered']),flush=True)

if not args.render_only:build()
if args.render:render()
