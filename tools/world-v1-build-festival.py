"""Blender-authored Halloween dressing, independent from frozen R4 sources.

Run Blender -b --factory-startup --python this_file -- [--render]
Native authoring is X,N,H metres; glTF export supplies world X,H,-N.
"""
from pathlib import Path
import argparse,bpy,bmesh,hashlib,json,math,random,sys,array
from mathutils import Vector,Matrix

ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'))
import entrance_v2_common as C
from world_v1_common_support import runtime_textures
OUT=ROOT/'assets/production/world-v1/festival';OUT.mkdir(parents=True,exist_ok=True)
RUN=ROOT/'assets/world-v1';(RUN/'festival').mkdir(exist_ok=True)
P=argparse.ArgumentParser();P.add_argument('--render',action='store_true');P.add_argument('--reuse',action='store_true');P.add_argument('--gpu',action='store_true');a=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
T=math.tau;rng=random.Random(137507)
REF=json.loads((ROOT/'assets/production/world-v1/regions/ground-reference.json').read_text(encoding='utf-8'))
TER=json.loads((ROOT/'assets/production/world-v1/terrain/shared-terrain.json').read_text(encoding='utf-8'))
BOX=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
ICONS=[(50,160,12),(165,800,13),(330,68,12),(-325,590,13),(-250,315,14),(-192,663,12),(340,425,12),(300,750,14)]
def sha(p):return hashlib.file_digest(Path(p).open('rb'),'sha256').hexdigest()
def write(p,d):Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def game(p):return [float(p[0]),float(p[2]),float(-p[1])]
def ground(x,n):
 g=REF['grid'];tx=(x-g['minX'])/g['step'];tz=(-n-g['minZ'])/g['step'];ix,iz=math.floor(tx),math.floor(tz);u,v=tx-ix,tz-iz;nx=REF['columns']
 def at(dx,dz):
  i=(iz+dz)*nx+ix+dx
  return REF['heights'][i]if 0<=i<len(REF['heights'])else None
 q=[at(0,0),at(1,0),at(1,1),at(0,1)]
 if None in q:return None
 h0,h1,h2,h3=q
 return h0+(h1-h0)*u+(h3-h0)*v if u+v<=1 else h2+(h3-h2)*(1-u)+(h1-h2)*(1-v)
def reserved(x,n):return any(math.hypot(x-xx,n-nn)<r for xx,nn,r in ICONS)
def roads_clear(p,radius,height):
 """Reserve the full width of every crossing road, not only the placement's road."""
 x,n,z=p
 for road in REF['sampledRoads']:
  for a,b in zip(road['points'],road['points'][1:]):
   dx,dn=b['x']-a['x'],-b['z']+a['z'];t=max(0,min(1,((x-a['x'])*dx+(n+a['z'])*dn)/(dx*dx+dn*dn or 1)));h=a['y']+(b['y']-a['y'])*t
   if z>=h+1.8 or z+height<=h-.02:continue
   if math.hypot(x-a['x']-dx*t,n+a['z']-dn*t)<radius+road['width']/2+.60:return False
 return True

if not a.reuse:
 bpy.ops.wm.read_factory_settings(use_empty=True);scene=bpy.context.scene;scene.unit_settings.system='METRIC';scene.unit_settings.scale_length=1
 col=bpy.data.collections.new('WORLD_V1_FESTIVAL_DRESSING');scene.collection.children.link(col)
 library=bpy.data.collections.new('EDITABLE_FESTIVAL_TEMPLATES');scene.collection.children.link(library);library.hide_render=True
 objects=[];static=[];templates={};animations=[];night_nodes=[];lights=[];colliders=[];placements=[];counts={};relocations=[];frame=Matrix.Identity(4);region='common';active=col;template_mode=False
 M=C.make_materials(prefer_baked=True)
 for key,color in [('purple',(.17,.035,.28)),('orange_cloth',(.74,.16,.012)),('gold_cloth',(.72,.42,.07)),('ivory_cloth',(.69,.71,.65)),('ghost_cloth',(.44,.65,.63)),('red_paper',(.55,.018,.025))]:
  M[key]=M['cloth'].copy();M[key].name='FESTIVAL_'+key;bs=M[key].node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(*color,1)
 M['ghost_cloth'].node_tree.nodes.get('Principled BSDF').inputs['Emission Color'].default_value=(.20,.42,.38,1);M['ghost_cloth'].node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=.38
 M['cavity']=C.pbr('FESTIVAL_real_unlit_cavity',(.004,.0025,.002),.97)
 M['ember']=C.pbr('FESTIVAL_pumpkin_wick_glow',(1,.17,.005),.35,emission=4.5)
 M['spirit_eye']=C.pbr('FESTIVAL_spirit_eyes',(.18,.85,.53),.40,emission=3.0)
 M['bat_leather']=C.pbr('FESTIVAL_bat_membrane',(.035,.009,.035),.69)
 M['hay']=C.pbr('FESTIVAL_real_harvest_straw',(.48,.25,.055),.93)
 M['wax']=C.pbr('FESTIVAL_worn_candle_wax',(.59,.48,.28),.65)
 M['pumpkin']=C.pbr('FESTIVAL_ribbed_pumpkin_skin',(.72,.17,.018),.49)
 # Authored UV surface maps: mottled rind pores, ridges and roughness, not an unsupported shader.
 import numpy as np
 for suffix,space in [('basecolor','sRGB'),('roughness','Non-Color'),('normal','Non-Color')]:
  w,h=256,128;y,x=np.mgrid[0:h,0:w];u=x/w;v=y/h;grain=np.random.default_rng(2507).random((h,w));ribs=.88+.12*np.cos(u*T*10);speck=.90+.1*grain
  pixels=np.ones((h,w,4),np.float32)
  if suffix=='basecolor':
   pixels[:,:,0]=.88*ribs*speck;pixels[:,:,1]=.255*ribs*speck+.024*np.sin(v*math.pi);pixels[:,:,2]=.009+.009*grain
  elif suffix=='roughness':pixels[:,:,:3]=(.46+.16*grain)[:,:,None]
  else:pixels[:,:,0]=.5+.014*np.sin(u*T*10);pixels[:,:,1]=.5+.012*np.cos(v*T*18);pixels[:,:,2]=1
  im=bpy.data.images.new('FESTIVAL_pumpkin_'+suffix,width=w,height=h);im.colorspace_settings.name=space;im.pixels.foreach_set(pixels.ravel());im.filepath_raw=str(OUT/('pumpkin-'+suffix+'.png'));im.file_format='PNG';im.save();im.pack();nt=M['pumpkin'].node_tree;tx=nt.nodes.new('ShaderNodeTexImage');tx.image=im;bs=nt.nodes.get('Principled BSDF')
  if suffix=='normal':nm=nt.nodes.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=.35;nt.links.new(tx.outputs['Color'],nm.inputs['Color']);nt.links.new(nm.outputs['Normal'],bs.inputs['Normal'])
  else:nt.links.new(tx.outputs['Color'],bs.inputs['Base Color'if suffix=='basecolor'else'Roughness'])

 def mesh(name,vs,fs,mat='wood',smooth=False,bevel=0):
  data=bpy.data.meshes.new(name);data.from_pydata([tuple(v)for v in vs],[],fs);data.update();data.materials.append(M[mat]if isinstance(mat,str)else mat)
  bm=bmesh.new();bm.from_mesh(data)
  if bm.faces and not any(e.is_boundary for e in bm.edges):
   bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
   if bm.calc_volume(signed=True)<0:bmesh.ops.reverse_faces(bm,faces=list(bm.faces))
   bm.to_mesh(data)
  bm.free();o=bpy.data.objects.new(name,data);active.objects.link(o);o.matrix_world=frame.copy();o['authoring']='Blender';o['w1_region']=region;o['w1_role']='festival-dressing';o['visual_approval']='under-review';o['runtime_cast_shadow']=True;C.uv_project(o,1.2)
  for f in data.polygons:f.use_smooth=smooth
  if bevel:mod=o.modifiers.new('Physical rounded prop edges','BEVEL');mod.width=bevel;mod.segments=2
  if not template_mode:objects.append(o);static.append(o)
  return o
 def box(name,p,s,mat='wood',bevel=.015):
  x,n,h=p;dx,dn,dh=[q/2 for q in s]
  return mesh(name,[(x+i*dx,n+j*dn,h+k*dh)for i,j,k in[(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]],BOX,mat,bevel=bevel)
 def tube(name,pts,r,mat='iron',sides=7):
  ps=[Vector(v)for v in pts];rs=[r]*len(ps)if isinstance(r,(float,int))else r;vs=[];fs=[]
  for i,p in enumerate(ps):
   d=(ps[min(i+1,len(ps)-1)]-ps[max(0,i-1)]).normalized();ref=Vector((0,0,1))if abs(d.z)<.9 else Vector((0,1,0));u=d.cross(ref).normalized();v=d.cross(u).normalized()
   for j in range(sides):vs.append(p+rs[i]*(u*math.cos(j/sides*T)+v*math.sin(j/sides*T)))
  for i in range(len(ps)-1):
   for j in range(sides):q=i*sides+j;b=i*sides+(j+1)%sides;fs.append((q,b,b+sides,q+sides))
  fs.extend([tuple(range(sides-1,-1,-1)),tuple((len(ps)-1)*sides+j for j in range(sides))]);return mesh(name,vs,fs,mat,True)
 def ellipsoid(name,p,s,mat='ivory',rows=12,sides=20):
  vs=[];fs=[]
  for i in range(rows+1):
   a=i/rows*math.pi
   for j in range(sides):b=j/sides*T;vs.append((p[0]+s[0]*math.sin(a)*math.cos(b),p[1]+s[1]*math.sin(a)*math.sin(b),p[2]+s[2]*math.cos(a)))
  for i in range(rows):
   for j in range(sides):q=i*sides+j;b=i*sides+(j+1)%sides;fs.append((q,b,b+sides,q+sides))
  return mesh(name,vs,fs,mat,True)
 def lathe(name,p,profile,mat='bronze',sides=20,rib=0):
  vs=[];fs=[]
  for r,h in profile:
   for j in range(sides):b=j/sides*T;rr=r*(1+rib*math.cos(b*10));vs.append((p[0]+rr*math.cos(b),p[1]+rr*math.sin(b),p[2]+h))
  for i in range(len(profile)-1):
   for j in range(sides):q=i*sides+j;b=i*sides+(j+1)%sides;fs.append((q,b,b+sides,q+sides))
  fs.extend([tuple(range(sides-1,-1,-1)),tuple((len(profile)-1)*sides+j for j in range(sides))]);return mesh(name,vs,fs,mat,True)
 def text(name,body,p,size=.25,mat='ivory'):
  c=bpy.data.curves.new(name,'FONT');c.body=body;c.align_x='CENTER';c.size=size;c.extrude=.009;c.bevel_depth=.003;c.resolution_u=3;o=bpy.data.objects.new(name,c);active.objects.link(o);o.matrix_world=frame@Matrix.Translation(Vector(p))@Matrix.Rotation(math.pi/2,4,'X');o.data.materials.append(M[mat]);bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get();d=bpy.data.meshes.new_from_object(o.evaluated_get(dg),depsgraph=dg);ob=bpy.data.objects.new(name+' solid lettering',d);active.objects.link(ob);ob.matrix_world=o.matrix_world.copy();bpy.data.objects.remove(o,do_unlink=True);C.uv_project(ob);objects.append(ob);static.append(ob);ob['w1_region']=region;ob['authoring']='Blender';return ob
 def join_local(parts,name):
  bpy.ops.object.select_all(action='DESELECT')
  for o in parts:o.select_set(True)
  bpy.context.view_layer.objects.active=parts[0];bpy.ops.object.convert(target='MESH');bpy.ops.object.join();o=bpy.context.object;o.name=name;templates[name]=o;return o
 def template(build,name):
  global active,template_mode,frame
  old=(active,template_mode,frame);active=library;template_mode=True;frame=Matrix.Identity(4);before=set(library.objects);build();parts=[o for o in library.objects if o not in before];o=join_local(parts,name);active,template_mode,frame=old;return o
 def inst(name,p,scale=1,yaw=0,kind=None,parent=None):
  src=templates[name];ob=bpy.data.objects.new('FEST_'+name+'_'+str(len(objects)),src.data);col.objects.link(ob);ob.matrix_world=Matrix.Translation(Vector(p))@Matrix.Rotation(yaw,4,'Z')@Matrix.Diagonal((scale,scale,scale,1));ob['authoring']='Blender';ob['w1_region']=region;ob['w1_role']='festival-dressing';ob['template']=name
  if parent:ob.parent=parent
  objects.append(ob);placements.append({'node':ob.name,'template':name,'region':region,'native':list(p),'game':game(p),'scale':scale});counts[name]=counts.get(name,0)+1
  if not parent:static.append(ob)
  if kind:ob['prop_kind']=kind
  return ob
 def newroot(name,p,night=False):
  o=bpy.data.objects.new(name,None);col.objects.link(o);o.location=p;o['w1_region']=region;o['authoring']='Blender';o['w1_festival_night_only']=night
  if night:night_nodes.append(o.name)
  return o
 def lamp(p,color='#ff8b22',power=48,day=0,range=7,name='pumpkin'):
  lights.append({'id':'festival-'+name+'-'+str(len(lights)),'game':game(p),'color':color,'candela':power,'dayCandela':day,'range':range,'sourceKind':'Blender-authored wick or light diffuser','region':region})
 def solid(name,p,r=.5,height=1):
  colliders.append({'id':'festival:'+name+':'+str(len(colliders)),'gameBounds':{'minX':p[0]-r,'maxX':p[0]+r,'minY':p[2],'maxY':p[2]+height,'minZ':-p[1]-r,'maxZ':-p[1]+r}})
 def pumpkin_template(index):
  # Thick rind is actually opened with three boolean apertures and an unlit cavity.
  body=lathe('Pumpkin hand-shaped ten-lobed rind',(0,0,0),[(.14,.035),(.40,.10),(.58,.30),(.64,.55),(.60,.79),(.42,.99),(.15,1.04)],'pumpkin',64,.085)
  solidify=body.modifiers.new('Real hollow pumpkin rind thickness','SOLIDIFY');solidify.thickness=.055;solidify.offset=-1
  bpy.context.view_layer.objects.active=body;body.select_set(True);bpy.ops.object.modifier_apply(modifier=solidify.name)
  def cutter(label,poly):
   vs=[(x,n,z)for n in[-1.1,.08]for x,z in poly];L=len(poly);fs=[tuple(range(L-1,-1,-1)),tuple(range(L,2*L))]+[(i,(i+1)%L,(i+1)%L+L,i+L)for i in range(L)]
   o=mesh(label,vs,fs,'cavity');m=body.modifiers.new('Actual carved '+label,'BOOLEAN');m.operation='DIFFERENCE';m.solver='EXACT';m.object=o;bpy.context.view_layer.objects.active=body;bpy.ops.object.modifier_apply(modifier=m.name);bpy.data.objects.remove(o,do_unlink=True)
  if index==0:
   cutter('left triangular eye',[(-.43,.71),(-.10,.72),(-.28,.93)]);cutter('right triangular eye',[(.10,.72),(.43,.71),(.28,.93)])
   cutter('jagged tooth mouth',[(-.45,.43),(-.30,.48),(-.27,.38),(-.12,.39),(-.08,.49),(.10,.48),(.13,.39),(.28,.40),(.31,.47),(.45,.43),(.32,.21),(.17,.18),(.14,.28),(-.04,.28),(-.08,.18),(-.27,.22)])
  elif index==1:
   cutter('left slanted eye',[(-.46,.83),(-.09,.66),(-.39,.62)]);cutter('right slanted eye',[(.46,.83),(.09,.66),(.39,.62)])
   cutter('crooked smile',[(-.45,.44),(-.21,.37),(0,.39),(.26,.47),(.44,.53),(.29,.24),(.05,.18),(-.20,.23)])
  else:
   cutter('left diamond eye',[(-.28,.91),(-.11,.75),(-.26,.58),(-.42,.75)]);cutter('right diamond eye',[(.28,.91),(.11,.75),(.26,.58),(.42,.75)])
   cutter('surprised mouth',[(-.12,.46),(.10,.46),(.18,.31),(.10,.14),(-.10,.14),(-.19,.31)])
  ellipsoid('Deep dark pumpkin cavity',(0,.055,.54),(.52,.44,.43),'cavity',16,24)
  ellipsoid('Small visible amber wick',(0,-.24,.25),(.065,.055,.13),'ember',8,12)
  for dx in[-.25,.25]:ellipsoid('Warm interior behind actual eye opening',(dx,-.40,.74),(.12,.075,.12),'ember',8,12)
  # Mouth inner light is behind the open rind, preserving thickness and hollow outline.
  ellipsoid('Warm cavity candle bounce',(0,-.39,.32),(.30,.045,.13),'ember',10,20)
  tube('Bent woody pumpkin stem',[(0,0,1.0),(.04,.01,1.16),(.16,.04,1.28),(.18,.03,1.37)],[.10,.08,.057,.035],'wood_dark',10)
  tube('Curled harvest vine',[(.09,.02,1.12),(.27,.10,1.10),(.39,.17,1.16),(.43,.10,1.22),(.36,.05,1.23)],[.025,.022,.019,.015,.004],'leaf_green',6)
 for i in range(3):template(lambda i=i:pumpkin_template(i),'pumpkin-'+str(i))
 def ghost_template(index):
  vs=[];fs=[];rows=18;sides=40
  def radius(t,b):
   r=(.57*math.sin(min(1,t*1.55)*math.pi*.83)+.12)*(1-.48*t)
   if t>.70:r=.32*math.sqrt(max(.0025,1-((t-.70)/.30)**2))
   return r*(1+.14*math.sin(b*7+t*2))
  def face_n(x,z):
   t=z/2.25;choices=[(radius(t,b)*math.cos(b),radius(t,b)*math.sin(b))for b in[-math.pi+j/360*math.pi for j in range(361)]]
   return min(choices,key=lambda q:abs(q[0]-x))[1]-.006
  for i in range(rows+1):
   t=i/rows;h=t*2.25
   for j in range(sides):
    b=j/sides*T;r=radius(t,b);z=h+(.14*math.cos(b*7)if i==0 else 0);vs.append((r*math.cos(b)+.20*(1-t)**3,r*math.sin(b),z))
  for i in range(rows):
   for j in range(sides):q=i*sides+j;b=i*sides+(j+1)%sides;fs.append((q,b,b+sides,q+sides))
  fs.append(tuple(rows*sides+j for j in range(sides)));o=mesh('Draped seven-fold ghost shroud',vs,fs,'ghost_cloth',True);o.modifiers.new('True cloth edge thickness','SOLIDIFY').thickness=.013
  for side in[-1,1]:
   tube('Flowing raised shroud arm',[(side*.36,0,1.25),(side*.72,-.03,1.35+index*.12),(side*.95,-.06,1.75)],[.20,.14,.015],'ghost_cloth',10)
   ellipsoid('Shroud embroidered oval spirit eye',(side*.16,face_n(side*.16,1.79),1.79),(.07,.018,.12),'cavity',10,14)
  ellipsoid('Shroud embroidered open oval mouth',(.015,face_n(.015,1.47),1.47),(.075,.014,.13),'cavity',10,14)
 template(lambda:ghost_template(0),'ghost-shroud');template(lambda:ghost_template(1),'ghost-raised')
 def bat_body():
  ellipsoid('Bat tapered fur torso',(0,0,0),(.11,.10,.24),'bat_leather',10,16);ellipsoid('Bat true small head',(0,-.025,.23),(.14,.115,.12),'bat_leather',10,16)
  for side in[-1,1]:
   mesh('Tall folded bat ear',[(side*.06,-.04,.28),(side*.17,.0,.52),(side*.18,.03,.22),(side*.07,.06,.27)],[(0,1,2),(0,2,3)],'bat_leather');ellipsoid('Bat small luminous eye',(side*.065,-.12,.245),(.018,.012,.018),'ember',6,8)
 def wing(side):
  # Two true membrane panels draped between five anatomically inspired bent fingers.
  roots=[(0,0,0),(side*.31,-.01,.25),(side*.66,.02,.36),(side*.98,.04,.21),(side*1.13,.03,-.02),(side*.82,.04,-.15),(side*.57,.03,-.36),(side*.30,.0,-.25),(side*.10,-.01,-.28)]
  mesh('Scalloped bat wing membrane',roots,[tuple(range(len(roots)))],'bat_leather',True).modifiers.new('Leathery membrane thickness','SOLIDIFY').thickness=.012
  for tip in[2,4,6,8]:tube('Bent wing finger bones',[(0,0,.02),(side*.31,-.025,.20),roots[tip]],[.022,.015,.004],'iron',6)
 template(bat_body,'bat-body');template(lambda:wing(-1),'bat-left-wing');template(lambda:wing(1),'bat-right-wing')
 def skull():
  ellipsoid('Carved skull cranium',(0,0,.42),(.34,.22,.35),'ivory',14,24);ellipsoid('Skull maxilla',(0,-.04,.20),(.25,.20,.18),'ivory',10,20)
  for side in[-1,1]:ellipsoid('Real dark recessed eye bowl',(side*.13,-.205,.47),(.102,.033,.103),'cavity',10,16)
  mesh('Inset triangular nasal cavity',[(-.045,-.236,.33),(.045,-.236,.33),(0,-.248,.41)],[(0,1,2)],'cavity')
  for i in range(7):box('Separate carved maxillary tooth',((i-3)*.048,-.19,.135),(.039,.08,.09),'ivory',.009)
 template(skull,'skull-mask')
 def hat():
  lathe('Witch floppy broad brim',(0,0,.07),[(.02,0),(.72,.015),(.82,.06),(.74,.13),(.29,.17)],'purple',40)
  lathe('Witch creased pointed crown',(0,0,.14),[(.30,0),(.25,.25),(.19,.55),(.12,.85),(.07,1.04),(0,1.20)],'purple',32)
  lathe('Orange woven hat band',(0,0,.15),[(.306,.02),(.30,.15),(.27,.19)],'orange_cloth',32);box('Witch true brass buckle',(0,-.30,.25),(.19,.055,.14),'bronze',.015)
 template(hat,'witch-hat')
 def barrel():
  lathe('Individual stave curved wooden barrel',(0,0,0),[(.38,0),(.43,.10),(.48,.48),(.45,.88),(.37,1.02)],'wood',24)
  for z,r in[(.10,.435),(.30,.48),(.79,.48),(.95,.41)]:lathe('Real forged barrel hoop',(0,0,z),[(r,0),(r+.022,.02),(r+.022,.07),(r,.09)],'iron',24)
  box('Barrel bung',(0,-.475,.53),(.09,.025,.09),'wood_dark',.012)
 template(barrel,'harvest-barrel')
 def bale():
  box('Compressed harvest straw bale',(0,0,.34),(1.15,.65,.68),'hay',.07)
  for x in[-.34,.34]:
   tube('Real binding twine',[(x,-.345,.05),(x,-.345,.67),(x,.345,.67),(x,.345,.05),(x,-.345,.05)],.018,'wood_dark',6)
  for j in range(37):
   x=-.54+j/36*1.08;z=.09+.47*(j%7)/7;tube('Individual visible straw fibres',[(x,-.336,.06),(x+.03,-.345,z),(x-.02,-.337,.64)],.006,'gold_cloth',4)
 template(bale,'straw-bale')
 def lantern():
  lathe('Ribbed paper festival lantern',(0,0,0),[(.12,0),(.25,.05),(.38,.25),(.41,.47),(.36,.70),(.23,.86),(.11,.9)],'red_paper',32,.025)
  for z,r in[(.08,.25),(.20,.36),(.34,.40),(.48,.42),(.62,.39),(.76,.32),(.85,.22)]:lathe('Paper lantern bamboo ribs',(0,0,z),[(r,0),(r,.012)],'wood_dark',32)
  for z in[-.04,.9]:box('Paper lantern dark cap',(0,0,z),(.22,.22,.05),'wood_dark',.01)
  tube('Hanging lantern tassel',[(0,0,-.02),(0,0,-.40)],[.04,.015],'gold_cloth',8)
 template(lantern,'paper-lantern')
 def candle():
  lathe('Hand melted taper candle',(0,0,0),[(.10,0),(.10,.42),(.09,.46),(.06,.43),(.02,.43)],'wax',16)
  for j in range(4):
   aa=j/4*T;tube('Hardened wax drip',[(.09*math.cos(aa),.09*math.sin(aa),.43),(.10*math.cos(aa),.10*math.sin(aa),.29+j*.025)],[.023,.01],'wax',6)
  ellipsoid('Candle actual luminous flame',(0,0,.56),(.035,.035,.10),'ember',8,12)
 template(candle,'candle')

 def garland(p,width=7,yaw=0,tint='purple',flags=True,web=False):
  global frame
  old=frame;frame=Matrix.Translation(Vector(p))@Matrix.Rotation(yaw,4,'Z')
  pts=[(-width/2+width*j/24,0,-.85*math.sin(j/24*math.pi))for j in range(25)];tube('Festival real suspended cord',pts,.018,'iron',6)
  for j in range(max(5,round(width/.50))):
   t=(j+.5)/max(5,round(width/.50));x=-width/2+width*t;z=-.85*math.sin(t*math.pi);mat=[tint,'orange_cloth','gold_cloth'][j%3]
   if flags:
    vs=[(x-.22,-.012,z),(x+.22,-.012,z),(x+.16,-.045,z-.38),(x-.05,-.10,z-.63),(x-.22,-.012,z)];o=mesh('Sewn swallowtail carnival pennant',vs,[(0,1,2,3)],mat);o.modifiers.new('Real stitched flag thickness','SOLIDIFY').thickness=.007
   if j%3==1:
    wp=frame@Vector((x,0,z-.14));inst('pumpkin-'+str(j%3),wp,.20,yaw);lamp(wp+Vector((0,-.12,.14)),power=5,range=2,name='hanging-pumpkin')
  frame=old
 def web(p,size=1.5,yaw=0):
  global frame
  old=frame;frame=Matrix.Translation(Vector(p))@Matrix.Rotation(yaw,4,'Z')
  for j in range(9):
   aa=j/8*math.pi/2;tube('Actual radial cobweb thread',[(0,0,0),(math.cos(aa)*size,0,-math.sin(aa)*size)],.0065,'ivory_cloth',5)
  for r in[.22,.42,.65,.9]:
   pts=[(math.cos(j/24*math.pi/2)*size*r,-.01,-math.sin(j/24*math.pi/2)*size*r)for j in range(25)];tube('Scalloped curved cobweb silk ring',pts,.0055,'ivory_cloth',5)
  ellipsoid('Small cobweb spider',(size*.49,-.025,-size*.42),(.045,.045,.07),'cavity',8,12)
  frame=old
 def cluster(x,n,h,index=0,scale=1,hay=True,yaw=0,nightlight=True):
  if reserved(x,n):return
  if not roads_clear((x,n,h),1.22*scale,1.8*scale):
   original=(x,n,h);found=None
   # Keep each harvest display and all of its visible parts together when a junction needs room.
   for distance in[3,6,9,12]:
    for dx,dn in[(0,1),(0,-1),(1,0),(-1,0),(.707,.707),(-.707,.707),(.707,-.707),(-.707,-.707)]:
     xx,nn=x+dx*distance,n+dn*distance
     hh=h if region in['sky','ocean','underground']else ground(xx,nn)
     if hh is None or reserved(xx,nn):continue
     if region=='common'and abs(xx)<17.5 and -38<nn<202:hh=max(hh,4.06)
     if abs(hh-h)>1.5 or not roads_clear((xx,nn,hh),1.22*scale,1.8*scale):continue
     found=(xx,nn,hh);break
    if found:break
   if found is None:return
   x,n,h=found;relocations.append({'kind':'whole-harvest-display','fromNative':original,'toNative':found,'reason':'Clear every intersecting public road including edge lanes'})
  before=len(placements)
  if hay:inst('straw-bale',(x,n,h),scale,yaw)
  for j,(dx,dn,s,z)in enumerate([(-.54,-.30,.62,0),(.36,-.38,.82,0),(.0,.06,.66,.68),(.87,.20,.42,0)]):
   co=Vector((x+dx*scale,n+dn*scale,h+z*scale));inst('pumpkin-'+str((index+j)%3),co,s*scale,yaw+.11*j)
   if nightlight and j==1:lamp(co+Vector((0,-.35*s*scale,.55*s*scale)),power=35*scale,range=6*scale)
  solid('harvest-display',(x,n,h),.95*scale,1.6*scale)
  return len(placements)-before
 def ghost(p,index=0,scale=1):
  root=newroot('FEST_GHOST_'+str(len(animations)),p,True);inst('ghost-shroud'if index%2==0 else'ghost-raised',(0,0,0),scale,0,parent=root)
  animations.append({'node':root.name,'type':'ghost','nightOnly':True,'phase':index*1.753,'speed':.60+index%4*.13,'amplitude':.30+index%3*.12,'radius':.45+index%4*.18,'region':region})
 def bat(p,index=0,scale=1):
  root=newroot('FEST_BAT_'+str(len(animations)),p,True);inst('bat-body',(0,0,0),scale,0,parent=root);left=inst('bat-left-wing',(-.05*scale,0,.03*scale),scale,0,parent=root);right=inst('bat-right-wing',(.05*scale,0,.03*scale),scale,0,parent=root)
  animations.append({'node':root.name,'type':'bat','nightOnly':True,'phase':index*2.39996,'speed':1.2+index%3*.24,'amplitude':.25+index%3*.15,'radius':2.8+index%3*.7,'wingNodes':[{'node':left.name,'side':-1,'axis':'y'},{'node':right.name,'side':1,'axis':'y'}],'region':region})
 def lantern_support(x,n,floor,base,scale,stand=False):
  global frame
  old=frame;frame=Matrix.Identity(4);top=base+.9*scale
  if stand:
   px,pn=x-.65,n+.15;lathe('Procession lantern real grounded turned foot',(px,pn,floor),[(.24,0),(.24,.08),(.12,.20),(.075,.30)],'wood_dark',16)
   tube('Procession lantern physical upright',[(px,pn,floor+.10),(px,pn,top+.48)],.060,'wood_dark',8);solid('procession-lantern-support',(px,pn,floor),.12,top+.48-floor)
   start=(px,pn,top+.48)
  else:
   # Clamp to an actual corner cage rail at H2.78, not empty lamp-center air.
   start=(x+.205,n+.205,floor+2.78)
   tube('Existing cage attached lantern support bracket',[start,(x-.55,n+.15,floor+3.18),(x-.55,n+.15,top+.48)],.026,'bronze',7)
   start=(x-.55,n+.15,top+.48)
  tube('Lantern bracket connected horizontal return',[start,(x,n,top+.48),(x,n,top+.36)],.028,'bronze',7)
  tube('Real paper lantern suspension cord',[(x,n,top+.36),(x,n,top+.012)],.011,'wood_dark',5)
  frame=old

 # Arrival procession: sizeable planted harvest displays and complete overhead decorations.
 for side in[-1,1]:
  for i,n in enumerate([13,31,49,68,85,105,124,145,165,185]):cluster(side*(10.15+(i%2)*.20),n,4.06,i,1.0+.18*(i%3),True,-side*math.pi/2)
  for i,n in enumerate([25,58,95,131,174]):
   inst('harvest-barrel',(side*14.8,n,4.06),1.05,-side*math.pi/2);inst('witch-hat',(side*14.8,n,5.13),.66);inst('candle',(side*14.5,n-.35,5.14),.75)
  for i,n in enumerate([20,65,113,164]):ghost((side*(7.1+i%2*1.2),n,7.1+i%2*.6),i+10*side,1.0+(i%2)*.15)
 for i,n in enumerate([18,59,100,144,184]):
  for side in[-1,1]:
   frame=Matrix.Identity(4);tube('Real festival festoon support pole',[(side*11.4,n,4.06),(side*11.4,n,11.5)],[.12,.08],'iron',10)
   lathe('Festoon post turned anchor collar',(side*11.4,n,4.06),[(.33,0),(.33,.14),(.18,.28),(.14,.46)],'bronze',16)
  garland((0,n,11.25),22.8)
  for b in range(3):bat((-5+b*5,n+4,12+b*.8),i*3+b,.8+(b%2)*.2)
 # Six actual shopfronts, dressed relative to their authored inward-facing facades.
 shops=[(-1,45,'APOTHECARY'),(-1,90,'CLOCKWORK'),(-1,135,'LANTERNS'),(1,55,'CURIOS'),(1,110,'BOOKS'),(1,150,'TAILOR')]
 for side,n,name in shops:
  yaw=-side*math.pi/2;p=(side*17.76,n,9.5);garland(p,7.5,yaw)
  web((side*17.70,n-3.55,11.10),2.2,yaw)
  frame=Matrix.Translation(Vector((side*17.66,n,4)))@Matrix.Rotation(yaw,4,'Z')
  for dx in[-3.3,3.3]:
   tube('Facade banner physical curled hanger',[(dx,.20,5.7),(dx,-.34,5.7),(dx,-.52,5.4)],.035,'bronze',7)
   mesh('Long stitched Halloween house banner',[(dx-.34,-.35,5.3),(dx+.34,-.35,5.3),(dx+.31,-.39,3.1),(dx,-.42,2.75),(dx-.31,-.39,3.1)],[(0,1,2,3,4)],'purple'if side<0 else'orange_cloth').modifiers.new('Real banner cloth edge','SOLIDIFY').thickness=.01
   # Bone crossed crest made as actual geometry on each banner.
   for sign in[-1,1]:tube('Banner stitched crossbone emblem',[(dx-.20,-.44,4.5+sign*.15),(dx+.20,-.44,4.5-sign*.15)],.030,'ivory',7)
  frame=Matrix.Identity(4)
 # Ticket gate pumpkins are architectural hanging pieces, clear of the entry opening.
 for side in[-1,1]:
  inst('pumpkin-0',(side*6.2,-.40,11.75),1.08,-side*.10);lamp((side*6.2,-.95,12.35),power=110,range=10,name='gate-crown')
  web((side*5.7,-.93,10.6),2.0,0)
 # Hand-built confectionery carts give the boulevard an operating amusement-park purpose.
 for cartx,n,title in[(-14.6,76,'MIDNIGHT CANDY'),(14.6,124,'MASKS & TRICKS')]:
  frame=Matrix.Translation(Vector((cartx,n,4.06)))@Matrix.Rotation(math.pi/2 if cartx<0 else-math.pi/2,4,'Z')
  box('Carved festival cart body',(0,0,.91),(2.35,1.22,.86),'wood',.055);box('Returned polished concession counter',(0,-.10,1.38),(2.65,1.48,.14),'wood_dark',.04)
  for x in[-1.11,1.11]:
   for y in[-.55,.55]:tube('Cart connected canopy post',[(x,y,.65),(x,y,3.05)],.046,'bronze',8)
  for j in range(10):
   x=-1.35+j*.27;mesh('Stitched striped cart canopy',[(x,-.9,2.86),(x+.27,-.9,2.86),(x+.27,.0,3.25),(x,.0,3.25),(x,.9,2.86),(x+.27,.9,2.86)],[(0,1,2,3),(3,2,5,4)],'purple'if j%2 else'orange_cloth').modifiers.new('Sewn canopy thickness','SOLIDIFY').thickness=.014
  box('Cart signboard',(0,-.82,2.55),(2.50,.09,.40),'wood_dark',.022);text('Concession clear actual lettering',title,(0,-.885,2.44),.19,'gold_cloth')
  for x in[-.95,.95]:
   center=Vector((x,-.71,.42));wheel=lathe('Real cart wheel dark tire',center,[(.03,0),(.34,0),(.38,.08),(.34,.15),(.03,.15)],'iron',24)
   turn=Matrix.Rotation(math.pi/2,3,'X')
   for vert in wheel.data.vertices:vert.co=center+turn@(vert.co-center)
   for j in range(8):
    aa=j/8*T;tube('Concession cart actual wheel spoke',[(x,-.80,.42),(x+.30*math.cos(aa),-.80,.42+.30*math.sin(aa))],.017,'bronze',6)
  for j in range(8):
   x=-1.03+j*.295;lathe('Confectionery glass jar',(x,-.30,1.46),[(.105,0),(.135,.05),(.135,.40),(.10,.46)],'glass',16);lathe('Separate jar metal lid',(x,-.30,1.90),[(.13,0),(.13,.04),(.11,.07)],'bronze',16)
   for k in range(5):ellipsoid('Individual wrapped candy',(x+(.035 if k%2 else-.035),-.31,1.53+k*.06),(.045,.04,.045),['orange_cloth','purple','gold_cloth'][k%3],6,8)
  frame=Matrix.Identity(4);solid('festival-vendor-cart',(cartx,n,4.06),1.35,3.25)
 # Road network: grounded displays are distributed along the real sampled edges.
 road_sites=0
 for road in REF['sampledRoads']:
  if road.get('layer')in['cave','ramp']:continue
  points=road['points'];distance=0;nextsite=20
  for pa,pb in zip(points,points[1:]):
   va=Vector((pa['x'],-pa['z'],pa['y']));vb=Vector((pb['x'],-pb['z'],pb['y']));d=vb-va;length=math.hypot(d.x,d.y)
   while distance+length>=nextsite:
    t=(nextsite-distance)/(length or 1);q=va.lerp(vb,t);normal=Vector((-d.y,d.x,0)).normalized();x=q.x;n=q.y
    if abs(x)<22 and n<205:nextsite+=34;continue
    for side in[-1,1]:
     p=q+normal*side*(road['width']/2+1.7);h=ground(p.x,p.y)
     if h is None or h<q.z-.85 or h>q.z+.45 or reserved(p.x,p.y):continue
     if not roads_clear((p.x,p.y,h),.70,1.35):
      original=list(p);placed=False
      for extra in[1.5,3,4.5,6]:
       qq=p+normal*side*extra;hh=ground(qq.x,qq.y)
       if hh is not None and abs(hh-h)<.8 and not reserved(qq.x,qq.y)and roads_clear((qq.x,qq.y,hh),.70,1.35):p=qq;h=hh;placed=True;relocations.append({'kind':'roadside-pumpkin','fromNative':original,'toNative':[p.x,p.y,h],'reason':'Clear all crossing roads'});break
      if not placed:continue
     # Keep decorations off wet banks and source route's reserved clear width.
     if any(w['layer']=='ground'and math.hypot((p.x-w['center']['x'])/(w['radii']['x']+1.2),(p.y+w['center']['z'])/(w['radii']['z']+1.2))<1 for w in TER['waters']):continue
     region=min(TER['zones'],key=lambda z:math.hypot(p.x-z['origin']['x'],p.y+z['origin']['z']))['id']
     if region in['sky','ocean','underground']:region='common'
     inst('pumpkin-'+str(road_sites%3),(p.x,p.y,h),.75+(road_sites%3)*.18,math.atan2(-normal.x*side,normal.y*side));solid('road-edge-pumpkin',(p.x,p.y,h),.64,.99);lamp((p.x,p.y,h+.5),power=24,range=5);road_sites+=1
    nextsite+=34
   distance+=length
 # Each ride receives its own coherent scenic forecourt, without changing seats or boarding paths.
 repair=json.loads((ROOT/'assets/production/world-v1/corrections/layout.json').read_text(encoding='utf-8'))
 for ri,r in enumerate(q for q in repair['repairs']if q['kind']=='queue-ground-contact'):
  region='common';bb=r['actualFootprint'];h=r['newHeightRange'][0];x=(bb['minX']+bb['maxX'])/2;n=bb['minN']+2.0;rid=r['ride'];frame=Matrix.Translation(Vector((x,n,h)))
  for side in[-1,1]:
   tube('Ride '+rid+' theatrical entrance mast',[(side*6.2,0,0),(side*6.2,0,5.7)],[.13,.08],'wood_dark',10)
   wp=frame@Vector((side*6.15,0,4.55));inst('pumpkin-'+str(ri%3),wp,.64);lamp(wp+Vector((0,-.2,.4)),power=45,range=7,name=rid)
  frame=Matrix.Identity(4);garland((x,n,h+5.65),12.4,0,'purple'if rid in['carousel','ferris']else'orange_cloth')
  frame=Matrix.Translation(Vector((x,n,h)))
  box('Ride '+rid+' carved show-title',(0,0,5.82),(6.8,.20,.62),'wood_dark',.045)
  title={'carousel':'WITCHES CAROUSEL','ferris':'ECLIPSE WHEEL','pirate':'GHOST GALLEON','coaster':'BANSHEE EXPRESS'}[rid];text('Ride readable themed show title',title,(0,-.14,5.64),.35,'gold_cloth')
  if rid=='pirate':
   for side in[-1,1]:
    p=frame@Vector((side*6.2,0,1.0));inst('skull-mask',p,1.1);inst('harvest-barrel',frame@Vector((side*6.15,5,0)),.66)
    for s in[-1,1]:tube('Pirate sign actual crossed oars',[(side*6.2-.35,-.12,1.2+s*.4),(side*6.2+.35,-.12,1.2-s*.4)],.065,'ivory',8)
  elif rid=='carousel':
   for side in[-1,1]:inst('witch-hat',frame@Vector((side*6.2,0,5.1)),1.08)
  elif rid=='ferris':
   for side in[-1,1]:
    p=frame@Vector((side*6.2,0,5.9));vs=[]
    for i in range(33):
     t=i/32*math.pi;vs.extend([(p.x+.55*math.sin(t),p.y-.12,p.z+.55*math.cos(t)),(p.x+.30*math.sin(t)+.17,p.y-.13,p.z+.55*math.cos(t))])
    old=frame;frame=Matrix.Identity(4);mesh('Actual sculpted crescent wheel crest',vs,[(i*2,i*2+1,i*2+3,i*2+2)for i in range(32)],'bronze');frame=old
  else:
   for side in[-1,1]:
    for j in range(5):tube('Banshee thorn entrance branch',[(side*6.2,0,2+j*.65),(side*(5.6+j%2*.3),-.10,2.6+j*.65),(side*(5.8+j%2*.3),-.11,2.86+j*.65)],[.07,.04,.004],'wood_dark',8)
  frame=Matrix.Identity(4);web((x-6.15,n-.06,h+5.4),2.1);ghost((x+4.4,n+3,h+7.4),ri+30,1.15);bat((x-1.7,n+1,h+8.9),ri+30,1.12)
 # Region arrivals: distinct local dress and actual supported lamps/facades, no repeated blank plaza.
 region_details={}
 for zid in['sky','ocean','underground','forest','academy','ancient','anime']:
  region=zid;layout=json.loads((ROOT/f'assets/production/world-v1/regions/{zid}/layout.json').read_text(encoding='utf-8'));ox,on,oh=layout['nativeOrigin'];start=len(placements);starta=len(animations)
  for i,l in enumerate(layout['lightMarkers'][:8]):
   q=l.get('native');
   if not q or reserved(q[0],q[1]):continue
   h=oh if zid in['sky','ocean','underground']else ground(q[0],q[1])
   if h is None:continue
   if zid in['forest','underground']:inst('pumpkin-'+str(i%3),(q[0]+.7,q[1],h),.7+i%2*.22);lamp((q[0]+.7,q[1]-.3,h+.5),power=36,range=6)
   elif zid=='ancient':inst('paper-lantern',(q[0],q[1],h+3.45),.85);lantern_support(q[0],q[1],h,h+3.45,.85);lamp((q[0],q[1],h+3.8),'#ef3c20',64,0,7,'ancient-paper')
   elif zid=='academy':inst('witch-hat',(q[0],q[1],h+2.96),.66)
   elif zid=='ocean':inst('skull-mask',(q[0]+.5,q[1],h-.014),.7);inst('candle',(q[0]+.55,q[1]-.03,h+.525),.80)
   elif zid=='sky':inst('paper-lantern',(q[0],q[1],h+3.3),.66);lantern_support(q[0],q[1],h,h+3.3,.66)
  # Forecourt edge displays keep the arrival itself and task markers clear.
  for side in[-1,1]:
   x=ox+side*14;n=on-14;h=oh if zid in['sky','ocean','underground']else ground(x,n)
   if h is None or reserved(x,n):continue
   if zid in['forest','academy','underground']:cluster(x,n,h,5+side,.9,True,-side*math.pi/3)
   elif zid=='ancient':
    for j in range(3):inst('paper-lantern',(x,n+j*1.35,h+2.9),.75);lantern_support(x,n+j*1.35,h,h+2.9,.75,True);lamp((x,n+j*1.35,h+3.2),'#ef3c20',48,0,7,'paper-procession')
   elif zid=='ocean':
    inst('harvest-barrel',(x,n,h),.90);inst('skull-mask',(x,n-.20,h+.95),1.1)
   elif zid=='sky':
    inst('harvest-barrel',(x,n,h),.85);inst('pumpkin-2',(x,n,h+.89),.85)
   elif zid=='anime':
    for j in range(5):
     p=(x+(j-2)*.30,n,h+1.65+j*.13);old=frame;frame=Matrix.Identity(4)
     box('City barrier paper talisman backing',p,(.20,.035,.65),'ivory_cloth',.004)
     for k in range(4):tube('Hand-authored red ward stroke',[(p[0]-.06,p[1]-.023,p[2]-.20+k*.12),(p[0]+.06,p[1]-.024,p[2]-.14+k*.12)],.012,'red_paper',5)
     frame=old
  # Suspended regional spectacle: clear height keeps foot/flight access available.
  if zid in['sky','academy','forest','ancient','anime']:
   for side in[-1,1]:
    x=ox+side*8;n=on-8;h=oh if zid=='sky'else ground(x,n)
    if h is not None:
     ghost((x,n,h+5.2),20+side+(len(region_details)*2),.86 if zid=='ancient'else 1.0)
     if zid!='ancient':bat((x+side*2,n+8,h+8.3),40+side+len(region_details)*2,.93)
  elif zid=='ocean':
   ghost((ox-9,on-9,oh+8),66,1.15);ghost((ox+12,on+2,oh+10),67,1.0)
  elif zid=='underground':ghost((ox-12,on-2,oh+5.2),70,1.2);bat((ox+15,on+4,oh+9),71,1.05)
  region_details[zid]={'placedMeshTemplates':len(placements)-start,'nightAnimatedGroups':len(animations)-starta,'motif':{'sky':'Silver carnival pennants and suspended spirit lanterns','ocean':'Shipwreck barrels, marine skull shrines and floating drowned spirits','underground':'Harvest mine-lamps and haunted inspection tunnel','forest':'Witch harvest offerings, crooked shrouds and bat canopy','academy':'Witch hats, candles and enchanted homework shrouds','ancient':'Red bamboo-ribbed paper lantern procession','anime':'Hand-drawn paper wards, barrier-red crests and city ghosts'}[zid]}
 # Banners are tied to existing supports/solid facade points instead of floating decorations.
 for zid,pos,w,yaw in[('academy',(-130,710,16.8),23,0),('ancient',(300,403,11.4),14,0),('anime',(230,680,10.6),15,0),('sky',(100,785,107),36,0)]:
  region=zid;garland(pos,w,yaw,'purple'if zid!='ancient'else'red_paper')
  layout=json.loads((ROOT/f'assets/production/world-v1/regions/{zid}/layout.json').read_text(encoding='utf-8'));oh=layout['nativeOrigin'][2]
  for side in[-1,1]:
   x,n=pos[0]+side*w/2,pos[1];floor=oh if zid=='sky'else max(oh+.045,ground(x,n)or oh)
   lathe('Regional carnival canopy grounded flared foot',(x,n,floor),[(.30,0),(.30,.12),(.16,.30)],'bronze',16)
   tube('Regional carnival canopy actual connected end pole',[(x,n,floor+.12),(x,n,pos[2]+.15)],[.085,.055],'iron',10)
   solid('regional-canopy-support',(x,n,floor),.18,pos[2]+.15-floor)
 region='common';frame=Matrix.Identity(4)
 # Clear metadata and sources are saved before runtime batching or resizing any texture derivative.
 for image in bpy.data.images:
  if image.source=='FILE'and not image.packed_file:image.pack()
 bpy.context.view_layer.update();bpy.context.preferences.filepaths.save_version=0
 source=OUT/'editable.blend'
 if source.exists():
  previous=sha(source);reportpath=OUT/'report.json'
  if not reportpath.exists()or json.loads(reportpath.read_text(encoding='utf-8')).get('sourceSha256')!=previous:raise RuntimeError('Festival source manually modified; refusing overwrite')
  (OUT/'history').mkdir(exist_ok=True);import shutil;archive=OUT/'history'/(previous+'-editable.blend')
  if not archive.exists():shutil.copy2(source,archive)
 bpy.ops.wm.save_as_mainfile(filepath=str(source))
 # Static unique geometry is merged by material +64m cell. Shared assets use glTF GPU instances.
 textures=runtime_textures(objects,OUT/'runtime-textures');runtime=bpy.data.collections.new('RUNTIME_FESTIVAL_DRESSING');scene.collection.children.link(runtime)
 template_static=[o for o in static if o.get('template')];unique=[o for o in static if not o.get('template')];dg=bpy.context.evaluated_depsgraph_get();buckets={};selections=[];tris=0
 for o in unique:
  d=bpy.data.meshes.new_from_object(o.evaluated_get(dg),depsgraph=dg);d.transform(o.matrix_world)
  for slot,mat in enumerate(d.materials):
   if not mat:continue
   b=bmesh.new();b.from_mesh(d);bmesh.ops.delete(b,geom=[f for f in b.faces if f.material_index!=slot],context='FACES');part=bpy.data.meshes.new('Festival runtime material slice');b.to_mesh(part);b.free()
   if not part.polygons:continue
   center=sum((v.co for v in part.vertices),Vector())/len(part.vertices);key=(o.get('w1_region','common'),mat.name,math.floor(center.x/64),math.floor(center.y/64));buckets.setdefault(key,{'material':mat,'parts':[]})['parts'].append(part)
 for key,bucket in buckets.items():
  d=bpy.data.meshes.new('Festival spatial material batch');b=bmesh.new()
  for part in bucket['parts']:b.from_mesh(part)
  bmesh.ops.recalc_face_normals(b,faces=list(b.faces));b.to_mesh(d);b.free();d.materials.clear();d.materials.append(bucket['material'])
  for f in d.polygons:f.material_index=0
  o=bpy.data.objects.new('FEST_STATIC_'+key[0]+'_'+str(key[2])+'_'+str(key[3])+'_'+key[1],d);runtime.objects.link(o);o['w1_region']=key[0];o['w1_role']='festival-dressing';o['runtime_cast_shadow']=True;selections.append(o);d.calc_loop_triangles();tris+=len(d.loop_triangles)
 instanced={}
 for o in template_static:
  # Shared mesh parents are per-region: meaningful visibility and bounds for streamed areas.
  key=(o.get('w1_region','common'),o['template']);instanced.setdefault(key,[]).append(o)
 for key,items in instanced.items():
  par=bpy.data.objects.new('FEST_GPU_'+key[0]+'_'+key[1],None);runtime.objects.link(par);par['w1_region']=key[0];par['w1_role']='festival-dressing';selections.append(par)
  # Apply any template modifiers once, shared by all authored placements.
  d=bpy.data.meshes.new_from_object(templates[key[1]].evaluated_get(dg),depsgraph=dg);d.calc_loop_triangles();tris+=len(d.loop_triangles)*len(items)
  for src in items:
   o=bpy.data.objects.new(src.name,d);runtime.objects.link(o);o.parent=par;o.matrix_world=src.matrix_world.copy();o['w1_region']=key[0];o['template']=key[1];selections.append(o)
 for an in animations:
  root=bpy.data.objects[an['node']];selections.append(root)
  for o in root.children:
   if o.type=='MESH':
    data=bpy.data.meshes.new_from_object(templates[o['template']].evaluated_get(dg),depsgraph=dg);o.data=data;data.calc_loop_triangles();tris+=len(data.loop_triangles)
   selections.append(o)
 bpy.ops.object.select_all(action='DESELECT')
 for o in selections:o.select_set(True)
 target=RUN/'festival.glb';bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_cameras=False,export_lights=False,export_animations=False,export_gpu_instances=True)
 layout={'schemaVersion':1,'id':'festival','revision':'halloween-dressing-r5-physical-supports','status':'authored/exported, runtime and user review pending','userApproved':False,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':sha(source),'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'coordinates':'Absolute Blender X,N,H; glTF world X,H,-N. No additional regional transform.','animations':animations,'nightNodes':night_nodes,'lightMarkers':lights,'colliders':colliders,'walkSurfaces':[],'regionDetails':region_details,'templateCounts':counts,'placements':placements,'groundSampling':{'source':'assets/production/world-v1/regions/ground-reference.json','sha256':sha(ROOT/'assets/production/world-v1/regions/ground-reference.json'),'roadSites':road_sites,'staticPropsOnRoadCenters':0,'mainPromenadeTop':4.06,'queueSupports':'Exact R4 corrected queue top heights; no seat/boarding/track modifications','junctionRelocations':relocations,'roadClearancePolicy':'A physical prop must clear the complete width and avatar radius of every sampled public route, not only the route that placed it.'},'sources':[{'path':'assets/production/entrance-lake-v2/textures/sources.json','use':'Existing credited PBR wood/metal/cloth maps, unchanged originals'},{'path':'tools/world-v1-build-festival.py','use':'Original Blender modeling and deterministic authored rind maps; no external model download'}]}
 write(OUT/'layout.json',layout);write(RUN/'festival/layout.json',layout)
 report={'sourceSha256':layout['sourceSha256'],'runtimeSha256':layout['runtimeSha256'],'runtimeBytes':target.stat().st_size,'sourceMeshObjects':len(objects),'uniqueAuthoredTemplates':len(templates),'placedTemplateObjects':len(placements),'nightAnimatedGroups':len(animations),'nightGhosts':sum(x['type']=='ghost'for x in animations),'nightBats':sum(x['type']=='bat'for x in animations),'templateCounts':counts,'staticSpatialBatches':len(buckets),'gpuInstanceGroups':len(instanced),'runtimeTriangleOccurrences':tris,'colliders':len(colliders),'lightCandidates':len(lights),'regions':region_details,'uvMappedSourceMeshes':sum(bool(o.data.uv_layers)for o in objects),'textures':textures,'rendered':[],'artApproved':False,'limitations':['Authored atmospheric dressing; ambient spirits do not yet have NPC conversation or combat AI','Full detailed facades and remaining rides still need their separate production passes','20-device performance not tested']}
 write(OUT/'report.json',report);print('FESTIVAL_AUTHORED '+json.dumps({k:report[k]for k in['runtimeBytes','sourceMeshObjects','placedTemplateObjects','nightGhosts','nightBats','staticSpatialBatches','gpuInstanceGroups','runtimeTriangleOccurrences']}),flush=True)
else:
 report=json.loads((OUT/'report.json').read_text(encoding='utf-8'));assert sha(OUT/'editable.blend')==report['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(OUT/'editable.blend'));scene=bpy.context.scene

if a.render:
 # Context is appended for review only, never exported in festival.glb or written into editable source.
 with bpy.data.libraries.load(str(ROOT/'assets/production/world-v1/regions/common/editable.blend'),link=False)as(src,dst):dst.collections=['ASSET_W1_REGION_COMMON']
 for c in dst.collections:scene.collection.children.link(c)
 with bpy.data.libraries.load(str(ROOT/'assets/production/world-v1/terrain/editable-visual-v2.blend'),link=False)as(src,dst):dst.collections=[n for n in src.collections if n.startswith('WORLD_V1_TERRAIN_')]
 for c in dst.collections:scene.collection.children.link(c)
 with bpy.data.libraries.load(str(ROOT/'assets/production/world-v1/landscape/editable.blend'),link=False)as(src,dst):dst.collections=['WORLD_V1_PUBLIC_LANDSCAPE']
 for c in dst.collections:scene.collection.children.link(c)
 floor=bpy.data.meshes.new('Review-only floor');floor.from_pydata([(-65,-25,4.01),(65,-25,4.01),(65,205,4.01),(-65,205,4.01)],[],[(0,1,2,3)]);o=bpy.data.objects.new('REVIEW_ONLY_promenade_support',floor);scene.collection.objects.link(o);floor.materials.append(bpy.data.materials.get('E2_paving'));C.uv_project(o,2)
 scene.render.engine='CYCLES';scene.cycles.samples=24;scene.cycles.use_denoising=True;scene.render.resolution_x=1400;scene.render.resolution_y=900;scene.render.resolution_percentage=100
 if a.gpu:
  pref=bpy.context.preferences.addons['cycles'].preferences;pref.compute_device_type='OPTIX';pref.get_devices()
  for device in pref.devices:device.use=device.type!='CPU'
  scene.cycles.device='GPU'
 else:scene.cycles.device='CPU'
 scene.world=bpy.data.worlds.new('Festival review atmosphere');scene.world.use_nodes=True;worldbg=scene.world.node_tree.nodes.get('Background')
 sun=bpy.data.lights.new('Review sun moon','SUN');so=bpy.data.objects.new('Review sun moon',sun);scene.collection.objects.link(so);so.rotation_euler=(.45,-.35,-.4);sun.angle=.08
 camd=bpy.data.cameras.new('FEST_REVIEW_CAMERA');cam=bpy.data.objects.new('FEST_REVIEW_CAMERA',camd);scene.collection.objects.link(cam);scene.camera=cam;camd.lens=30
 fills=[]
 for l in json.loads((OUT/'layout.json').read_text(encoding='utf-8'))['lightMarkers']:
  x,h,z=l['game']
  if l['region']!='common'or not(-25<x<25 and -190<z<5):continue
  ld=bpy.data.lights.new('Review_'+l['id'],'POINT');ld.color=(1,.32,.045);ld.energy=l['candela']*6;ld.shadow_soft_size=.12;ob=bpy.data.objects.new('Review_'+l['id'],ld);scene.collection.objects.link(ob);ob.location=(x,-z,h);fills.append(ld)
 for n in[20,60,100,144,184]:
  ld=bpy.data.lights.new('Review overhead festive bulbs','AREA');ld.energy=400;ld.color=(1,.46,.12);ld.shape='RECTANGLE';ld.size=16;ld.size_y=2;ob=bpy.data.objects.new('Review overhead festive bulbs',ld);scene.collection.objects.link(ob);ob.location=(0,n,10.0);fills.append(ld)
 # Review only the entrance district: distant ornaments require their streamed terrain context.
 for ob in bpy.data.objects:
  if ob.type=='MESH'and ob.get('w1_region')not in[None,'common']:ob.hide_render=True
 views={'boulevard':((0,8,6.6),(0,105,9.1),24),'street-close':((3,62,6.1),(-10.2,69,5.6),42),'facade':((3,87,7.4),(-17.5,90,9.4),36)}
 for view,(p,target,lens)in views.items():
  cam.location=p;cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler();camd.lens=lens
  for mode in['day','night']:
   night=mode=='night';worldbg.inputs['Color'].default_value=(.025,.045,.10,1)if night else(.38,.48,.62,1);worldbg.inputs['Strength'].default_value=.40 if night else .75;sun.energy=.35 if night else 2.2;sun.color=(.43,.57,1)if night else(1,.82,.65)
   for name in json.loads((OUT/'layout.json').read_text(encoding='utf-8'))['nightNodes']:
    root=bpy.data.objects[name];root.hide_render=not night
    for child in root.children_recursive:child.hide_render=not night or child.get('w1_region')!='common'
   for light in fills:light.energy*=1 if night else .25
   for m in bpy.data.materials:
    if not m.use_nodes:continue
    bs=m.node_tree.nodes.get('Principled BSDF')
    if bs and 'Emission Strength'in bs.inputs and m.name.startswith('FESTIVAL_'):
     if not m.get('authored_emission'):m['authored_emission']=float(bs.inputs['Emission Strength'].default_value)
     bs.inputs['Emission Strength'].default_value=m['authored_emission']*(1 if night else .12)
   dest=OUT/(view+'-'+mode+'.png');scene.render.filepath=str(dest);bpy.ops.render.render(write_still=True);report['rendered'].append({'view':view,'mode':mode,'path':dest.relative_to(ROOT).as_posix(),'sha256':sha(dest),'actualBlenderRender':True})
   for light in fills:
    if not night:light.energy*=4
   write(OUT/'report.json',report)
 print('FESTIVAL_REVIEW_RENDERED',len(report['rendered']),flush=True)
