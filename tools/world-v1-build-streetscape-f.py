"""Human-scale themed street furniture, native X,N,H; no old source edited.

Staged exports use real Blender geometry, embedded original PBR maps and baked
geometric vertex occlusion. Light spill remains a separate engine effect.
"""
from pathlib import Path
from contextlib import contextmanager
import argparse,bpy,bmesh,datetime,hashlib,json,math,random,shutil,struct,sys
from types import SimpleNamespace
import numpy as np
from mathutils import Matrix,Vector
from mathutils.bvhtree import BVHTree
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'))
from world_v1_region_kit import RegionKit,C
OUT=ROOT/'assets/production/world-v1/streetscape-f';OUT.mkdir(exist_ok=True,parents=True)
P=argparse.ArgumentParser();P.add_argument('--render-only',action='store_true');P.add_argument('--export-only',action='store_true');P.add_argument('--gpu',action='store_true');P.add_argument('--samples',type=int,default=16);P.add_argument('--regions',default='common,sky,ocean,underground,forest,academy,ancient,anime');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
read=lambda p:json.loads(Path(p).read_text(encoding='utf-8-sig'))
write=lambda p,v:Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
PLAN=read(OUT/'plan.json');TAU=math.tau
PALETTE={'common':(.46,.20,.08),'sky':(.13,.28,.51),'ocean':(.06,.36,.32),'underground':(.42,.16,.06),'forest':(.16,.32,.13),'academy':(.26,.15,.43),'ancient':(.45,.15,.08),'anime':(.39,.12,.34)}
TITLES={'common':['游园服务','候乘指引','湖畔茶点'],'sky':['观风茶点','飞行装备','云港候乘'],'ocean':['珍珠茶铺','海国导览','珊瑚驿站'],'underground':['矿灯工坊','炉火补给','矿道候乘'],'forest':['林间茶点','慢行观兽','幻兽驿站'],'academy':['学院书市','魔法茶点','飞行课堂'],'ancient':['水街茶铺','纸灯工坊','临水听戏'],'anime':['结界小食','面具工坊','试炼补给']}
NAMES={'common':'月蚀服务街','sky':'翼帆观风街','ocean':'珊瑚贝壳街','underground':'铆钉炉光街','forest':'根叶观兽径','academy':'尖拱书市街','ancient':'瓦檐纸灯巷','anime':'结界面具街'}

def material_atlas():
 size=512;tile=128;yy,xx=np.mgrid[0:size,0:size];u=(xx%tile)/tile;v=(yy%tile)/tile
 colors=np.array([(.73,.63,.48),(.23,.12,.06),(.48,.29,.10),(.25,.29,.29),(.10,.23,.09),(.85,.77,.61),(.48,.50,.49),(.15,.18,.22),(.84,.45,.17),(.40,.56,.66),(.14,.42,.36),(.38,.17,.09),(.22,.40,.19),(.38,.25,.51),(.49,.14,.12),(.48,.17,.40)],dtype=np.float32)
 index=yy//tile*4+xx//tile;grain=.014*np.sin(xx*.69)*np.cos(yy*.83)+.01*np.sin(xx*.12+np.cos(yy*.08)*2)
 # Stone joints, timber fibres, canvas weave and fine metal brushing are
 # original painted mathematical fields; exported maps contain actual pixels.
 masonry=(np.mod(u*5,1)<.035)|(np.mod(v*4,1)<.025);fiber=np.sin(xx*.19+np.sin(yy*.07))* .017
 pixels=np.ones((size,size,4),np.float32);pixels[:,:,:3]=np.clip(colors[index]+grain[:,:,None]+fiber[:,:,None]*(index==1)[:,:,None]-.1*masonry[:,:,None]*(index==0)[:,:,None],0,1)
 rough=np.ones_like(pixels);roughval=np.where(index==2,.36,np.where(index==3,.49,np.where(index==4,.92,.71)))+grain*.4;rough[:,:,:3]=roughval[:,:,None]
 normal=np.ones_like(pixels);normal[:,:,0]=.5+np.cos(xx*.41)*.017;normal[:,:,1]=.5+np.sin(yy*.38)*.017;normal[:,:,2]=.9994
 imgs={}
 for name,values,space in [('basecolor',pixels,'sRGB'),('roughness',rough,'Non-Color'),('normal',normal,'Non-Color')]:
  img=bpy.data.images.new('STREET_F_original_'+name,width=size,height=size,alpha=True);img.colorspace_settings.name=space;img.pixels.foreach_set(values.ravel());img.update();img.filepath_raw=str(OUT/(name+'.png'));img.file_format='PNG';img.save();img.pack();imgs[name]=img
 def make(name,metal=0):
  m=C.pbr('STREET_F_'+name,(1,1,1),.7);bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Metallic'].default_value=metal;nodes=m.node_tree.nodes;links=m.node_tree.links
  for n,socket in [('basecolor','Base Color'),('roughness','Roughness'),('normal','Normal')]:
   node=nodes.new('ShaderNodeTexImage');node.image=imgs[n]
   if n=='normal':normalNode=nodes.new('ShaderNodeNormalMap');normalNode.inputs['Strength'].default_value=.55;links.new(node.outputs['Color'],normalNode.inputs['Color']);links.new(normalNode.outputs['Normal'],bs.inputs[socket])
   elif n=='basecolor':
    ao=nodes.new('ShaderNodeVertexColor');ao.layer_name='STREET_OCCLUSION';multiply=nodes.new('ShaderNodeMixRGB');multiply.blend_type='MULTIPLY';multiply.inputs[0].default_value=1;links.new(node.outputs['Color'],multiply.inputs[1]);links.new(ao.outputs['Color'],multiply.inputs[2]);links.new(multiply.outputs[0],bs.inputs['Base Color'])
   else:links.new(node.outputs['Color'],bs.inputs[socket])
  m['source']='Original locally painted atlas; BVH ray-cast geometric vertex AO is retained as glTF COLOR_0';return m
 return {'surface':make('textured_surfaces'),'metal':make('brushed_and_cast_metals',.68)}

class Kit(RegionKit):
 def __init__(self,street,base):
  self.id=street['id'];self.region=street['regionId'];self.street=street;self.out=OUT;self.origin=Vector((0,0,0));self.frames=[Matrix.Identity(4)];self.col=bpy.data.collections.new('STREET_'+self.region.upper()+'_EDITABLE');bpy.context.scene.collection.children.link(self.col);self.active=self.col;self.library=None
  self.objects=[];self.solids=[];self.surfaces=[];self.markers=[];self.lights=[];self.paths=[];self.phase='shared';self.tile=0;self.cell=0;self.mat=base.copy();self.current=None
  light=C.pbr('STREET_F_'+self.region+'_glass_diffusers',(1,.74,.38),.32,emission=2.1);self.mat['light']=light
  self.roots={}
  for phase in ['shared','day','night']:
   root=bpy.data.objects.new('STREET_'+self.region.upper()+'_'+phase.upper()+'_ROOT',None);self.col.objects.link(root);self.roots[phase]=root
 @contextmanager
 def paint(self,tile,metal=False):
  old=self.tile;self.tile=tile
  try:yield 'metal'if metal else'surface'
  finally:self.tile=old
 @contextmanager
 def mode(self,phase):
  old=self.phase;self.phase=phase
  try:yield
  finally:self.phase=old
 def mesh(self,name,vertices,faces,mat='surface',smooth=False,bevel=0,solid=False):
  o=super().mesh(name,vertices,faces,mat,smooth,bevel,solid);o['streetPhase']=self.phase;o['streetCell']=self.cell;o['runtime_camera_occluder']=mat!='light';o['runtime_cast_shadow']=mat!='light';o['streetItem']=self.current['id']if self.current else self.id
  uv=o.data.uv_layers.active
  if uv:
   for loop in uv.data:
    a,b=loop.uv;loop.uv=((self.tile%4+.03+(a%1)*.94)/4,(self.tile//4+.03+(b%1)*.94)/4)
  return o
 def text(self,title,p,size=.26):
  curve=bpy.data.curves.new(title,'FONT');curve.body=title;curve.font=bpy.data.fonts.load('C:/Windows/Fonts/msyh.ttc',check_existing=True);curve.size=size;curve.align_x='CENTER';curve.extrude=.008;curve.bevel_depth=.003;curve.bevel_resolution=1;curve.resolution_u=3
  temp=bpy.data.objects.new(title,curve);self.col.objects.link(temp);temp.matrix_world=Matrix.Translation(self.origin)@self.frames[-1]@Matrix.Translation(Vector(p))@Matrix.Rotation(math.pi/2,4,'X');bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get();data=bpy.data.meshes.new_from_object(temp.evaluated_get(deps),depsgraph=deps);o=bpy.data.objects.new(title+' true Chinese bronze relief',data);self.col.objects.link(o);o.matrix_world=temp.matrix_world.copy();data.materials.append(self.mat['surface']);C.uv_project(o,1)
  uv=data.uv_layers.active
  for loop in uv.data:loop.uv=((5%4+.1+(loop.uv.x%1)*.8)/4,(5//4+.1+(loop.uv.y%1)*.8)/4)
  o['w1_region']=self.id;o['streetPhase']=self.phase;o['streetCell']=self.cell;o['streetItem']=self.current['id'];o['runtime_camera_occluder']=False;o['runtime_cast_shadow']=False;self.objects.append(o);bpy.data.objects.remove(temp,do_unlink=True);return o
 def light_marker(self,p,radius=3):
  q=self.point(p);g=[q.x,q.z,-q.y];self.lights.append({'id':self.id+'-warm-'+str(len(self.lights)),'game':g,'position':g,'color':'#ffc789','candela':45,'dayCandela':0,'range':8,'mode':'night','ordinaryLamp':True})
  foot=self.point((p[0],p[1],0));self.markers.append({'id':self.id+'-spill-'+str(len(self.markers)),'kind':'ground-light-spill','game':[foot.x,foot.z+.035,-foot.y],'color':'#ffc58b','radius':radius,'intensity':.34,'engineEffect':True})
 def sign(self,title,p=(0,-1.38,2.7),width=3):
  with self.paint(1):self.box(title+' thick rounded returned sign',p,(width,.13,.62),'surface',.045)
  with self.paint(2,True):
   for side in[-1,1]:self.box('Separate edge beading',(p[0],p[1]-.08,p[2]+side*.275),(width-.08,.045,.035),'metal',.01)
  self.text(title,(p[0],p[1]-.1,p[2]-.1),.26)

def lamp(k,p,height=3.5):
 x,n,z=p
 with k.paint(3,True):
  k.lathe('Weighted cast lamp foot',(x,n,z),[(.28,0),(.28,.14),(.15,.25),(.085,height-.7),(.14,height-.64)],'metal',16,True)
  k.tube('Swept lantern neck',[(x,n,z+height-.7),(x,n-.15,z+height-.3),(x,n-.5,z+height-.24),(x,n-.58,z+height-.6)],.045,'metal',10)
  for h in[height-.7,height-.05]:k.lathe('Domed cage cap',(x,n-.58,z+h),[(.24,0),(.27,.05),(.15,.14),(.04,.18)],'metal',20)
  for side in[-1,1]:k.tube('Fine protective cage',[(x+side*.21,n-.58,z+height-.6),(x+side*.21,n-.58,z+height-.1)],.02,'metal',7)
 with k.mode('night'):k.lathe('Opaque frosted warm diffuser',(x,n-.58,z+height-.61),[(.16,0),(.19,.08),(.19,.43),(.14,.5)],'light',20)
 k.light_marker((x,n-.58,z+height-.4),3.0)

def bench(k):
 with k.paint(1):
  for i in range(5):k.box('Rounded independent bench slat',(0,(i-2)*.11,.5),(2.6,.09,.07),'surface',.025)
  for i in range(3):k.box('Usable bench back slat',(0,.27,.78+i*.14),(2.6,.07,.1),'surface',.025)
 with k.paint(3,True):
  for side in[-1,1]:k.tube('Curved bench end casting',[(side*1.05,-.32,0),(side*1.05,-.22,.47),(side*1.05,.26,.47),(side*1.05,.35,1.18)],.045,'metal',9,True)

def planter(k,p):
 x,n,z=p
 with k.paint(0):k.lathe('Real hollow planter with returned lip',p,[(.42,0),(.5,.08),(.58,.65),(.62,.7),(.48,.75),(.43,.17)],'surface',24,True)
 with k.paint(4):
  for i in range(18):
   a=i*2.39996;h=.45+(i%5)*.1;tip=Vector((x+.6*math.cos(a),n+.6*math.sin(a),z+.7+h));base=Vector((x,n,z+.7));side=Vector((-.12*math.sin(a),.12*math.cos(a),0));mid=base.lerp(tip,.5)+Vector((0,0,.12));k.mesh('Folded solid leaf',[base,mid-side,tip,mid+side,mid+Vector((0,0,.035))],[(0,1,4),(1,2,4),(2,3,4),(3,0,4)],'surface')

def canopy(k):
 reg=k.region;tile=8+list(PALETTE).index(reg)
 # Four bearing legs are all behind the street edge. Projection of the
 # awning is overhead, never a waist-high obstacle across the walking lane.
 with k.paint(1):
  for x in[-1.8,1.8]:
   for n in[-.65,1.0]:k.lathe('Carved human-scale structural upright',(x,n,0),[(.12,0),(.12,.15),(.075,.22),(.065,2.55),(.12,2.68)],'surface',12,True)
  k.box('Counter with true thickness',(0,-.6,1.02),(3.7,.72,.14),'surface',.045,True)
  k.box('Counter recessed front panels',(0,-.35,.52),(3.4,.12,.95),'surface',.035,True)
  k.box('Rear service counter',(0,.85,1.1),(3.4,.65,.14),'surface',.035,True)
 with k.paint(tile):
  verts=[];faces=[];steps=18
  for j in range(steps+1):
   x=-2.1+4.2*j/steps
   for n in[-1.5,.4,1.4]:
    h=2.72+.25*(1-(x/2.1)**2)+(.22 if n==.4 else 0)
    if reg=='sky':h+=.35*abs(x/2.1)**2
    if reg=='ancient':h+=.35*abs(x/2.1)**3
    if reg=='forest':h+=.10*math.sin(x*2)
    if reg=='ocean':h+=.30*math.sqrt(max(0,1-(x/2.1)**2))
    verts.append((x,n,h))
  for j in range(steps):
   for q in range(2):a=j*3+q;faces.append((a,a+3,a+4,a+1))
  o=k.mesh('Curved double-layer woven '+reg+' canopy',verts,faces,'surface',True);solid=o.modifiers.new('Real textile thickness','SOLIDIFY');solid.thickness=.035
 with k.paint(2,True):
  for side in[-1,1]:k.tube('Canopy bearing rib',[(side*1.8,-1.4,2.8),(side*1.8,.4,3.1),(side*1.8,1.4,2.8)],.035,'metal',9)
  for i in range(8):k.lathe('Visible counter cup and saucer',(-1.3+i*.36,-.6,1.13),[(.11,0),(.11,.04),(.07,.05),(.09,.22),(.07,.24),(.055,.08)],'metal',12)
 k.sign(TITLES[reg][k.current['index']%3],(0,-1.52,2.38),3.5)
 # Roof silhouettes differ in actual geometry, not only a material tint.
 with k.paint(2,True):
  if reg=='sky':
   for side in[-1,1]:k.tube('Swept wingtip mast',[(side*1.9,.4,2.9),(side*2.1,.4,3.3),(side*2.4,.4,3.5)],.035,'metal',8)
   k.torus('Open lunar wind emblem',(0,.3,3.35),.26,.035,'metal','Y',32,8)
  elif reg=='ocean':
   for i in range(9):a=(i/8)*math.pi;k.tube('Shell fan rib',[(0,.3,3.0),(.8*math.cos(a),.4,3.0+.7*math.sin(a))],.025,'metal',8)
  elif reg=='underground':
   k.tube('Steam pipe with elbow',[(1.3,1.1,0),(1.3,1.1,3.4),(.4,1.1,3.4)],.12,'metal',16)
   for h in[.4,1.5,2.8]:k.torus('Bolted raised flange',(1.3,1.1,h),.18,.025,'metal','Z',24,7)
  elif reg=='forest':
   for side in[-1,1]:k.tube('Curved root arch growth',[(side*2,1,0),(side*2.1,1,1.8),(side*1.4,1,3.2),(0,1,3.5)],[.15,.12,.08,.035],'metal',11)
  elif reg=='academy':
   k.tube('Pointed collegiate arch ridge',[(-1.6,1,2.8),(0,1,3.8),(1.6,1,2.8)],.07,'metal',11)
   k.torus('Open astral bookseal',(0,1,3.38),.22,.025,'metal','Y',28,7)
  elif reg=='ancient':
   for side in[-1,1]:k.tube('Upturned tiled eave finial',[(side*1.7,.4,3.0),(side*2.05,.4,3.2),(side*2.3,.4,3.5)],.055,'metal',10)
  elif reg=='anime':
   for side in[-1,1]:k.tube('Offset barrier lightframe',[(side*1.7,1,2.7),(side*1.7,1,3.7),(side*.3,1,3.7)],.045,'metal',9)
  else:k.tube('Victorian ogee roof crest',[(-1.5,.5,3.0),(-.65,.5,3.45),(0,.5,3.25),(.65,.5,3.45),(1.5,.5,3.0)],.045,'metal',10)
 lamp(k,(1.9,-.7,0),3.5)
 for side in[-1,1]:planter(k,(side*1.8,1.0,0))

def rest(k):
 bench(k)
 for side in[-1,1]:planter(k,(side*1.75,0,0))
 lamp(k,(1.95,.75,0),3.5)
 with k.paint(3,True):
  k.lathe('Litter bin with actual opening',(-1.85,.8,0),[(.25,0),(.30,.1),(.30,.84),(.34,.88),(.34,.95),(.22,.99),(.20,.82)],'metal',20,True)
  for i in range(12):a=i/12*TAU;k.tube('Individual cast bin grille', [(-1.85+.305*math.cos(a),.8+.305*math.sin(a),.2),(-1.85+.305*math.cos(a),.8+.305*math.sin(a),.74)],.016,'metal',6)

def wayfinding(k):
 lamp(k,(-1.4,.2,0),3.5)
 with k.paint(1):
  for side in[-1,1]:k.lathe('Queue rail bearing post',(side*1.7,.8,0),[(.14,0),(.14,.08),(.06,.15),(.055,1.14),(.09,1.2)],'surface',12,True)
  for h in[.45,1.05]:k.tube('Human-scale queue railing',[(-1.7,.8,h),(1.7,.8,h)],.045,'surface',10)
  for x in[-.7,.7]:k.box('Direction frame post',(x,-.2,1.1),(.09,.1,2.2),'surface',.02,True)
 k.sign('游玩入口',(0,-.28,2.15),2.6);k.sign('请沿线排队',(0,-.28,1.45),2.6)
 with k.mode('day'):
  with k.paint(8+list(PALETTE).index(k.region)):
   for i in range(5):x=-1.7+i*.85;k.mesh('Daytime cut cloth pennant',[(x,.78,1.07),(x+.55,.78,1.07),(x+.28,.78,.58)],[(0,1,2)],'surface')

def bake_ao(k):
 verts=[];faces=[]
 for obj in k.objects:
  if obj.type!='MESH' or obj.data.materials[0]==k.mat['light']:continue
  off=len(verts);verts.extend(obj.matrix_world@v.co for v in obj.data.vertices);faces.extend(tuple(off+i for i in f.vertices)for f in obj.data.polygons)
 tree=BVHTree.FromPolygons(verts,faces,all_triangles=False);samples=8;counts=[]
 for obj in k.objects:
  if obj.type!='MESH':continue
  data=obj.data;ao=data.color_attributes.new(name='STREET_OCCLUSION',type='BYTE_COLOR',domain='POINT');data.color_attributes.active_color=ao;normalMatrix=obj.matrix_world.to_3x3().inverted().transposed();values=[]
  for vertex in data.vertices:
   pos=obj.matrix_world@vertex.co;n=(normalMatrix@vertex.normal).normalized();t=n.cross(Vector((0,0,1))if abs(n.z)<.9 else Vector((0,1,0))).normalized();b=n.cross(t);blocked=0
   for i in range(samples):
    angle=i*2.39996;r=math.sqrt((i+.5)/samples);direction=(t*math.cos(angle)*r+b*math.sin(angle)*r+n*math.sqrt(1-r*r)).normalized();hit,_,_,distance=tree.ray_cast(pos+n*.018,direction,1.5)
    if hit:blocked+=.5+.5*max(0,1-distance/1.5)
   value=max(.50,1-blocked/samples*.48);ao.data[vertex.index].color=(value,value,value,1);values.append(value)
  counts.append({'object':obj.name,'min':min(values)if values else 1,'mean':sum(values)/len(values)if values else 1,'vertices':len(values)})
 return {'method':'8 cosine-hemisphere BVH rays per source vertex; true geometric occlusion exported as glTF COLOR_0','objects':len(counts),'vertices':sum(c['vertices']for c in counts),'minimum':min(c['min']for c in counts),'mean':sum(c['mean']*c['vertices']for c in counts)/max(1,sum(c['vertices']for c in counts))}

def build():
 for f in PLAN['frozen']:assert sha(ROOT/f['file'])==f['sha256']
 bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0;bpy.context.scene.unit_settings.system='METRIC';base=material_atlas();kits=[]
 for street in PLAN['streets']:
  if street['regionId']not in args.regions.split(','):continue
  k=Kit(street,base)
  for item in street['items']:
   k.current=item;k.cell=int(item['along']//32);native=(item['x'],-item['z'],item['y']);yaw=-item['yaw']+(math.pi if item['side']>0 else 0)
   with k.frame(native,yaw):
    # Foundation leg pads meet terrain; no invented traversable deck.
    with k.paint(0):k.box('Low chamfered bearing shoe',(0,0,-.09),(4.4,2.5,.18),'surface',.035)
    if item['kind']=='canopy-stall':canopy(k)
    elif item['kind']=='rest-and-planter':rest(k)
    else:wayfinding(k)
   k.markers.append({'id':item['id'],'kind':'themed-human-scale-street-item','game':[item['x'],item['y'],item['z']],'type':item['kind'],'heightReference':{'counter':1.02,'canopy':2.72,'lamp':3.5,'queueRail':1.2}})
  k.ao=bake_ao(k)
  for obj in k.objects:m=obj.matrix_world.copy();obj.parent=k.roots[obj['streetPhase']];obj.matrix_world=m
  kits.append(k);print('STREET_MODELED',k.region,len(k.objects),json.dumps(k.ao),flush=True)
 source=OUT/'editable.blend'
 if source.exists():
  previous=read(OUT/'index.json')if(OUT/'index.json').exists()else{};assert previous.get('sourceSha256')==sha(source),'Manual source retained; do not overwrite';history=OUT/'history';history.mkdir(exist_ok=True);shutil.copy2(source,history/(sha(source)+'.blend'))
 bpy.ops.wm.save_as_mainfile(filepath=str(source));export(kits)

def export(kits):
 source=OUT/'editable.blend';source_sha=sha(source);staging=OUT/'staging';staging.mkdir(exist_ok=True);reports=[]
 for k in kits:
  deps=bpy.context.evaluated_depsgraph_get();buckets={};selection=list(k.roots.values())
  for obj in k.objects:
   data=bpy.data.meshes.new_from_object(obj.evaluated_get(deps),preserve_all_data_layers=True,depsgraph=deps);data.transform(obj.matrix_world);key=(obj['streetPhase'],obj['streetCell'],data.materials[0].name,obj.get('runtime_camera_occluder',False),obj.get('runtime_cast_shadow',True));buckets.setdefault(key,[]).append(data)
  for index,(key,parts)in enumerate(buckets.items()):
   bm=bmesh.new();data=bpy.data.meshes.new('Merged authored street geometry')
   for part in parts:bm.from_mesh(part)
   bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(bpy.data.materials[key[2]])
   # bmesh retains the values but clears the active/render color indices.
   # Restore both; otherwise glTF ACTIVE silently drops the baked occlusion.
   color=data.color_attributes.get('STREET_OCCLUSION');assert color is not None
   data.color_attributes.active_color=color;data.color_attributes.render_color_index=0
   obj=bpy.data.objects.new('STREET_BATCH_'+k.region+'_'+str(index),data);k.col.objects.link(obj);obj.parent=k.roots[key[0]];obj.matrix_world=Matrix.Identity(4);obj['runtime_camera_occluder']=key[3];obj['runtime_cast_shadow']=key[4];selection.append(obj)
  bpy.ops.object.select_all(action='DESELECT')
  for o in selection:o.select_set(True)
  target=staging/(k.id+'.glb');bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False,export_cameras=False,export_lights=False,export_vertex_color='ACTIVE',export_all_vertex_colors=False)
  raw=target.read_bytes();g=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]]);triangles=sum(g['accessors'][p['indices']]['count']//3 for mesh in g['meshes']for p in mesh['primitives']);colorMeshes=sum('COLOR_0'in p['attributes']for mesh in g['meshes']for p in mesh['primitives'])
  assert colorMeshes==sum(len(m['primitives'])for m in g['meshes']),'Baked source vertex AO must survive every exported batch'
  layout={'schemaVersion':1,'id':k.id,'regionId':k.region,'name':NAMES[k.region],'source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'sharedNodes':[k.roots['shared'].name],'dayNodes':[k.roots['day'].name],'nightNodes':[k.roots['night'].name],'colliders':k.solids,'walkSurfaces':[],'featureMarkers':k.markers,'lightMarkers':k.lights,'authoredPaths':[{'id':k.id+'-existing-street-axis','gamePoints':k.street['path'],'clearWidth':5,'status':'Axis is existing terrain, no new floor; whole-width validation in verification report'}],'coordinateContract':PLAN['coordinateContract'],'triangles':triangles,'meshes':len(g['meshes']),'materials':len(g['materials']),'colorAttributePrimitives':colorMeshes,'ambientOcclusion':k.ao,'humanScale':{'counter':1.02,'canopy':2.72,'lamps':3.5,'queueRail':1.2},'materialRoles':{'STREET_F_textured_surfaces':'vertex-AO-textured-surface','STREET_F_brushed_and_cast_metals':'vertex-AO-textured-metal','STREET_F_'+k.region+'_glass_diffusers':'ordinary-lamp'},'runtimeIntegrated':False,'userApproved':False,'rendered':[],'credits':['Original Blender geometry, locally painted PBR atlas and geometric vertex-AO bake. Existing frozen scenery and sources retained.','Microsoft YaHei glyphs converted to mesh using local installed font; no font file redistributed.']}
  reports.append(layout);print('STREET_EXPORT',k.id,json.dumps({'bytes':len(raw),'triangles':triangles,'meshes':len(g['meshes']),'colorMeshes':colorMeshes}),flush=True)
  layout['authoredComponents']=[{'id':i['id'],'kind':i['kind'],'catalogReferenceIds':['A01']+(['E01','E03']if i['kind']=='rest-and-planter'else['A04','A09','D03','D07']if i['kind']=='lantern-wayfinding'else['E03']),'note':'Adapted functional reference categories; dimensions and regional silhouettes authored for this park. Single litter bins are not claimed as the CSV multi-sort C08.'}for i in k.street['items']]
  for light in layout['lightMarkers']:light['candela']=45
  write(staging/(k.id+'-layout.json'),layout)
 write(OUT/'index.json',{'source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'packs':[{'id':l['id'],'layout':str((staging/(l['id']+'-layout.json')).relative_to(ROOT)).replace('\\','/'),'runtime':l['runtime'],'runtimeSha256':l['runtimeSha256']}for l in reports],'runtimeIntegrated':False,'userApproved':False})

def export_existing():
 index=read(OUT/'index.json');assert sha(ROOT/index['source'])==index['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/index['source']));kits=[]
 for street in PLAN['streets']:
  region=street['regionId'];layout=read(OUT/'staging'/('street-'+region+'-layout.json'))
  kits.append(SimpleNamespace(id=street['id'],region=region,street=street,objects=[o for o in bpy.data.objects if o.type=='MESH'and o.get('w1_region')==street['id']],roots={p:bpy.data.objects['STREET_'+region.upper()+'_'+p.upper()+'_ROOT']for p in['shared','day','night']},col=bpy.data.collections['STREET_'+region.upper()+'_EDITABLE'],solids=layout['colliders'],markers=layout['featureMarkers'],lights=layout['lightMarkers'],ao=layout['ambientOcclusion']))
 export(kits)

def render():
 index=read(OUT/'index.json');assert sha(ROOT/index['source'])==index['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/index['source']));scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=args.samples;scene.cycles.use_denoising=True;scene.render.resolution_x=960;scene.render.resolution_y=640;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX'
 if args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for device in prefs.devices:device.use=device.type!='CPU'
  scene.cycles.device='GPU'
 world=bpy.data.worlds.new('Street F isolated source review');world.use_nodes=True;scene.world=world;bg=world.node_tree.nodes.get('Background')
 sunData=bpy.data.lights.new('STREET_REVIEW_SUN','SUN');sun=bpy.data.objects.new(sunData.name,sunData);scene.collection.objects.link(sun);sun.rotation_euler=(.5,-.5,-.6);sunData.angle=.15
 fillData=bpy.data.lights.new('STREET_REVIEW_FRONT','AREA');fill=bpy.data.objects.new(fillData.name,fillData);scene.collection.objects.link(fill);fillData.shape='DISK';fillData.size=12
 camData=bpy.data.cameras.new('STREET_REVIEW_CAMERA');cam=bpy.data.objects.new(camData.name,camData);scene.collection.objects.link(cam);scene.camera=cam;camData.lens=34;camData.clip_end=2000
 for region in args.regions.split(','):
  street=next(s for s in PLAN['streets']if s['regionId']==region);items=street['items'];featured=next((i for i in items if i['kind']=='canopy-stall'),items[0]);origin=Vector((featured['x'],-featured['z'],featured['y']));yaw=-featured['yaw']+(math.pi if featured['side']>0 else 0);rot=Matrix.Rotation(yaw,4,'Z');target=origin+Vector((0,0,1.5));cam.location=origin+rot@Vector((8,-12,6.7));cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();fill.location=origin+rot@Vector((2,-6,7));fill.rotation_euler=(target-fill.location).to_track_quat('-Z','Y').to_euler()
  layoutPath=OUT/'staging'/('street-'+region+'-layout.json');layout=read(layoutPath);records=[]
  for mode in['day','night']:
   night=mode=='night'
   for o in bpy.data.objects:
    if o.type=='MESH':o.hide_render=o.get('w1_region')!='street-'+region or o.get('streetItem')!=featured['id']or o.get('streetPhase')==('day'if night else'night')or o.name.startswith('STREET_BATCH_')
   bg.inputs['Color'].default_value=(.025,.04,.08,1)if night else(.35,.46,.56,1);bg.inputs['Strength'].default_value=.25 if night else .65;sunData.energy=.4 if night else 2.1;sunData.color=(.5,.63,1)if night else(1,.88,.72);fillData.energy=250 if night else 100;fillData.color=(1,.67,.35)if night else(1,.94,.83)
   floorMat=C.pbr('Review neutral ground_'+region,(.16,.18,.20),.62);bpy.ops.mesh.primitive_plane_add(size=30,location=origin+Vector((0,0,-.04)));floor=bpy.context.object;floor.data.materials.append(floorMat)
   scene.render.filepath=str(OUT/(region+'-'+mode+'.png'));bpy.ops.render.render(write_still=True);bpy.data.objects.remove(floor,do_unlink=True);records.append({'path':str(Path(scene.render.filepath).relative_to(ROOT)).replace('\\','/'),'sha256':sha(scene.render.filepath),'sourceSha256':index['sourceSha256'],'mode':mode,'actualBlenderRender':True,'scope':'Isolated actual source furniture; review fill differs from runtime light pool; not whole-game footage.'})
  layout['rendered']=records;write(layoutPath,layout)
if args.render_only:render()
elif args.export_only:export_existing()
else:build()
