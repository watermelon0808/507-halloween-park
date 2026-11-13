"""Blender-authored daytime garden carnival / Halloween scenery derivative.

Preserves the frozen festival and icon masters. Source classification happens
before spatial batching or GPU instancing; no runtime-generated replacements.
"""
from pathlib import Path
import argparse,bpy,bmesh,datetime,hashlib,json,math,random,sys,shutil
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'))
import entrance_v2_common as C
from world_v1_common_support import runtime_textures
OUT=ROOT/'assets/production/world-v1/seasonal';RUN=ROOT/'assets/world-v1';OUT.mkdir(parents=True,exist_ok=True);(RUN/'seasonal').mkdir(exist_ok=True)
P=argparse.ArgumentParser();P.add_argument('--render',action='store_true');P.add_argument('--reuse',action='store_true');P.add_argument('--gpu',action='store_true');P.add_argument('--views',default='boulevard,flower-close,landmark');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
TAU=math.tau
def sha(p):return hashlib.file_digest(Path(p).open('rb'),'sha256').hexdigest()
def read(p):return json.loads(Path(p).read_text(encoding='utf-8'))
def write(p,v):Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def game(p):return [float(p[0]),float(p[2]),float(-p[1])]
fpath=ROOT/'assets/production/world-v1/festival/editable.blend';ipath=ROOT/'assets/production/world-v1/icons/editable.blend'
fl=read(fpath.parent/'layout.json');il=read(ipath.parent/'layout.json');frozen={str(p.relative_to(ROOT)):sha(p)for p in[fpath,ipath]}
assert frozen[str(fpath.relative_to(ROOT))]==fl['sourceSha256'];assert frozen[str(ipath.relative_to(ROOT))]==il['sourceSha256']

if not args.reuse:
 bpy.ops.wm.open_mainfile(filepath=str(fpath));scene=bpy.context.scene
 fest=bpy.data.collections['WORLD_V1_FESTIVAL_DRESSING'];festival_objects=list(fest.all_objects)
 with bpy.data.libraries.load(str(ipath),link=False)as(src,dst):dst.collections=[n for n in src.collections if n in ['WORLD_V1_ICONS','EDITABLE_ICON_CARVING_TOOLS']]
 for col in dst.collections:
  if col and col.name not in scene.collection.children:scene.collection.children.link(col)
 # Appended datablocks initially expose stale identity matrix_world caches.
 # Update before preserving transforms, especially the three moving pivots
 # and authored light objects whose geometry is not already world-baked.
 bpy.context.view_layer.update()
 iconcol=bpy.data.collections['WORLD_V1_ICONS'];icon_objects=list(iconcol.all_objects)
 collections={};roots={}
 for mode in ['shared','day','night']:
  col=bpy.data.collections.new('SEASONAL_'+mode.upper());scene.collection.children.link(col);collections[mode]=col
  o=bpy.data.objects.new('SEASONAL_'+mode.upper()+'_ROOT',None);col.objects.link(o);o['seasonalMode']=mode;roots[mode]=o
 templates=bpy.data.collections.new('EDITABLE_DAYTIME_TEMPLATES');scene.collection.children.link(templates);templates.hide_render=True
 generated=[];day_templates={};mode_objects={m:[]for m in roots};classifications=[];replacement_records=[];day_solids=[]
 def put(o,mode,reason):
  world=o.matrix_world.copy()
  for col in list(o.users_collection):col.objects.unlink(o)
  collections[mode].objects.link(o)
  if not o.parent:o.parent=roots[mode];o.matrix_parent_inverse=Matrix.Identity(4);o.matrix_basis=world
  o['seasonalMode']=mode;o['seasonalReason']=reason
  if o.type=='MESH':o['runtime_camera_occluder']=bool(o.get('w1_icon_region'))
  mode_objects[mode].append(o);classifications.append({'object':o.name,'type':o.type,'mode':mode,'reason':reason,'region':o.get('w1_icon_region',o.get('w1_region','common')),'template':o.get('template','')})
 night_templates={'pumpkin-0','pumpkin-1','pumpkin-2','ghost-shroud','ghost-raised','bat-body','bat-left-wing','bat-right-wing','skull-mask','witch-hat','candle'}
 night_words=['cobweb','spider','halloween','crossbone','paper talisman','ward stroke','banshee thorn','themed show title','concession clear actual lettering']
 def festival_mode(o):
  if o.name in fl['nightNodes'] or o.get('template')in night_templates:return 'night'
  return 'night'if any(w in o.name.lower()for w in night_words)else'shared'
 def icon_is_night(name):
  s=name.lower()
  return any(w in s for w in ['great lantern','demonmask','mask individualgoldtooth','hollow furnace skull','sunken furnace eye','skull projecting','separate upper carved tooth','separate lower carved tooth','skull curved','iron reliquaryhorn','watching tree sunkeneye','tree wrinkledbrow','witch heartglow','tree pendantbonecharm'])
 for o in festival_objects:put(o,festival_mode(o),'Halloween temporary dressing'if festival_mode(o)=='night'else'Permanent supports, concessions and neutral carnival fabric')
 for o in icon_objects:put(o,'night'if icon_is_night(o.name)else'shared','Sculptural Halloween transformation'if icon_is_night(o.name)else'Permanent themed landmark architecture')
 bpy.context.view_layer.update()
 # New daytime surfaces reuse licensed normal/roughness maps, with distinct cloth
 # and ceramic albedo. Existing source materials and packed photographs survive.
 def material(name,color,source='E2_cloth',metal=0,rough=.72):
  src=bpy.data.materials.get(source);m=src.copy()if src else C.pbr(name,color,rough,metal);m.name=name
  bs=m.node_tree.nodes.get('Principled BSDF');sock=bs.inputs['Base Color']
  for link in list(sock.links):m.node_tree.links.remove(link)
  sock.default_value=(*color,1);bs.inputs['Metallic'].default_value=metal;bs.inputs['Roughness'].default_value=rough;bs.inputs['Emission Strength'].default_value=0;m.diffuse_color=(*color,1);return m
 M={'wicker':material('DAY_handwoven_willow',(.36,.21,.085),'E2_wood'), 'ceramic':material('DAY_glazed_ivory_ceramic',(.70,.65,.49),'E2_bronze',.08,.34), 'azure':material('DAY_azure_stitched_canvas',(.035,.24,.44)), 'cream':material('DAY_cream_stitched_canvas',(.76,.69,.49)), 'mint':material('DAY_mint_stitched_canvas',(.12,.39,.24)), 'rose':material('DAY_rose_silk',(.52,.075,.13)), 'gold':material('DAY_marigold_silk',(.80,.39,.028)), 'white':material('DAY_ivory_petal',(.85,.78,.61)), 'leaf':material('DAY_waxy_leaf',(.07,.23,.055),'E2_bark',0,.72),'bronze':bpy.data.materials['E2_bronze'],'iron':bpy.data.materials['E2_iron'],'wood':bpy.data.materials['E2_wood'],'glass':bpy.data.materials['E2_glass']}
 active=collections['day'];frame=Matrix.Identity(4);region='common';building_template=False;building_icon=False
 def mesh(name,vs,fs,mat='wicker',smooth=False):
  d=bpy.data.meshes.new(name);d.from_pydata([tuple(v)for v in vs],[],fs);d.update();d.materials.append(M[mat]);o=bpy.data.objects.new('DAY_'+name,d);active.objects.link(o);o.matrix_world=frame.copy();o['authoring']='Blender';o['w1_region']=region;o['seasonalMode']='day';o['runtime_cast_shadow']=True;o['runtime_camera_occluder']=building_icon
  for p in d.polygons:p.use_smooth=smooth
  C.uv_project(o,1.3)
  if not building_template:generated.append(o);mode_objects['day'].append(o)
  return o
 def tube(name,pts,r,mat='wicker',sides=6):
  pts=[Vector(p)for p in pts];rr=[r]*len(pts)if isinstance(r,(float,int))else r;v=[];f=[]
  for i,p in enumerate(pts):
   direction=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized();ref=Vector((0,0,1))if abs(direction.z)<.9 else Vector((0,1,0));a=direction.cross(ref).normalized();b=direction.cross(a).normalized()
   for j in range(sides):v.append(p+rr[i]*(a*math.cos(j/sides*TAU)+b*math.sin(j/sides*TAU)))
  for i in range(len(pts)-1):
   for j in range(sides):q=i*sides+j;k=i*sides+(j+1)%sides;f.append((q,k,k+sides,q+sides))
  f.extend([tuple(range(sides-1,-1,-1)),tuple((len(pts)-1)*sides+j for j in range(sides))]);return mesh(name,v,f,mat,True)
 def lathe(name,p,profile,mat='wicker',sides=32):
  v=[(p[0]+r*math.cos(j/sides*TAU),p[1]+r*math.sin(j/sides*TAU),p[2]+h)for r,h in profile for j in range(sides)];f=[]
  for i in range(len(profile)-1):
   for j in range(sides):q=i*sides+j;k=i*sides+(j+1)%sides;f.append((q,k,k+sides,q+sides))
  f.extend([tuple(range(sides-1,-1,-1)),tuple((len(profile)-1)*sides+j for j in range(sides))]);return mesh(name,v,f,mat,True)
 def ellipsoid(name,p,r,mat='ceramic',rows=12,sides=24):
  v=[(p[0]+r[0]*math.sin(i/rows*math.pi)*math.cos(j/sides*TAU),p[1]+r[1]*math.sin(i/rows*math.pi)*math.sin(j/sides*TAU),p[2]+r[2]*math.cos(i/rows*math.pi))for i in range(rows+1)for j in range(sides)];f=[]
  for i in range(rows):
   for j in range(sides):q=i*sides+j;k=i*sides+(j+1)%sides;f.append((q,k,k+sides,q+sides))
  return mesh(name,v,f,mat,True)
 def petal(name,p,length,width,angle,mat='rose',rise=.06):
  p=Vector(p);a=Vector((math.cos(angle),math.sin(angle),0));b=Vector((-math.sin(angle),math.cos(angle),0));v=[];f=[]
  for i in range(6):
   t=i/5;w=width*math.sin(math.pi*t)**.65
   for side in[-1,0,1]:v.append(p+a*(t*length)+b*(side*w)+Vector((0,0,rise*math.sin(t*math.pi)+abs(side)*.025)))
  for i in range(5):
   for j in range(2):q=i*3+j;f.append((q,q+1,q+4,q+3))
  o=mesh(name,v,f,mat,True);o.modifiers.new('Actual petal thickness','SOLIDIFY').thickness=.008;return o
 def flower(p,r=.17,color='rose',seed=0):
  p=Vector(p);tube('real flower curved stem',[p-Vector((.03,0,.36)),p-Vector((.025,0,.17)),p],.018,'leaf',5)
  for j in range(7):petal('folded volumetric flower petal',p,r,r*.32,j/7*TAU+seed*.31,color,r*.32)
  ellipsoid('flower pollen head',p+Vector((0,0,.025)),(r*.27,r*.27,.042),'gold',6,12)
 def basket(index):
  lathe('woven flower basket',(0,0,0),[(.36,0),(.43,.10),(.52,.45),(.58,.84),(.60,.91),(.53,.96)],'wicker',36)
  for z in[.12,.23,.34,.45,.56,.67,.78,.88]:
   rr=.42+z*.19;lathe('individual woven willow band',(0,0,z),[(rr,0),(rr+.025,.015),(rr+.022,.047),(rr,.055)],'wicker',36)
  for j in range(18):
   aa=j/18*TAU;pts=[]
   for k in range(9):z=.07+k*.11;rad=.41+z*.2;theta=aa+(.015 if k%2 else-.015);pts.append((rad*math.cos(theta),rad*math.sin(theta),z))
   tube('actual crossed willow upright',pts,.018,'wicker',5)
  for j in range(9):
   aa=j/9*TAU;rr=.38 if j<7 else .10;h=1.12+(j%3)*.06;flower((rr*math.cos(aa),rr*math.sin(aa),h),.18,['rose','gold','white'][(j+index)%3],j)
   petal('tapered waxy foliage',(.25*math.cos(aa),.25*math.sin(aa),.98),.40,.105,aa,'leaf',.16)
 def hanging_lantern(index):
  lathe('daytime pleated paper globe',(0,0,0),[(.10,.02),(.28,.10),(.39,.38),(.34,.69),(.15,.84),(.10,.90)],['azure','cream','mint'][index],32)
  for j in range(12):
   a=j/12*TAU;tube('fine paper lantern bamboo meridian',[(.10*math.cos(a),.10*math.sin(a),.03),(.33*math.cos(a),.33*math.sin(a),.25),(.39*math.cos(a),.39*math.sin(a),.42),(.27*math.cos(a),.27*math.sin(a),.75),(.1*math.cos(a),.1*math.sin(a),.90)],.009,'wicker',5)
  tube('connected lantern top loop',[(.10*math.cos(j/16*TAU),0,.98+.10*math.sin(j/16*TAU))for j in range(17)],.014,'bronze',6)
 def pinwheel():
  tube('carnival pinwheel real mast',[(0,0,0),(0,0,1.05)],.033,'wood',8)
  for j in range(6):
   a=j/6*TAU;mesh('folded pinwheel sail',[(0,-.035,1.04),(.42*math.cos(a),-.045,1.04+.42*math.sin(a)),(.37*math.cos(a+.55),-.13,1.04+.37*math.sin(a+.55)),(.10*math.cos(a+.8),-.04,1.04+.10*math.sin(a+.8))],[(0,1,2,3)],['azure','cream','rose'][j%3])
  ellipsoid('pinwheel brass hub',(0,-.08,1.04),(.075,.06,.075),'bronze',8,12)
 def shell():
  for j in range(13):
   a=-math.pi*.85+j/12*math.pi*.70;r=.45;petal('scalloped marine souvenir shell',(.0,.0,.15),r,.07,a,'ceramic',.08)
  lathe('shell souvenir mountedbase',(0,0,0),[(.26,0),(.29,.06),(.18,.12)],'bronze',24)
 def rose_jar():
  lathe('daytime ceramic flower jar',(0,0,0),[(.11,0),(.14,.08),(.14,.30),(.08,.39)],'ceramic',20);flower((0,0,.47),.11,'rose',1)
 def template(name,builder):
  global active,frame,building_template
  old=(active,frame,building_template);active=templates;frame=Matrix.Identity(4);building_template=True;before=set(templates.objects);builder();parts=[o for o in templates.objects if o not in before]
  bpy.ops.object.select_all(action='DESELECT')
  for o in parts:o.select_set(True)
  bpy.context.view_layer.objects.active=parts[0];bpy.ops.object.convert(target='MESH');bpy.ops.object.join();o=bpy.context.object;o.name='DAY_TEMPLATE_'+name;o['template']=name;day_templates[name]=o;active,frame,building_template=old
 for i in range(3):template('flower-basket-'+str(i),lambda i=i:basket(i));template('paper-lantern-'+str(i),lambda i=i:hanging_lantern(i))
 template('pinwheel',pinwheel);template('shell-medallion',shell);template('rose-jar',rose_jar)
 def place_template(name,src):
  o=bpy.data.objects.new('DAY_REPLACEMENT_'+str(len(replacement_records))+'_'+name,day_templates[name].data);collections['day'].objects.link(o);o.parent=roots['day'];o.matrix_basis=src.matrix_world.copy();o['template']=name;o['w1_region']=src.get('w1_region','common');o['seasonalMode']='day';o['runtime_cast_shadow']=True;o['runtime_camera_occluder']=False;generated.append(o);mode_objects['day'].append(o);replacement_records.append({'nightObject':src.name,'dayObject':o.name,'template':name,'nightTemplate':src.get('template'),'positionNative':list(src.matrix_world.translation),'scale':list(src.matrix_world.to_scale())})
 for o in festival_objects:
  t=o.get('template','')
  if t.startswith('pumpkin-'):
   scale=o.matrix_world.to_scale().x;name=('paper-lantern-'if scale<=.35 else'flower-basket-')+t[-1];place_template(name,o)
  elif t=='witch-hat':place_template('pinwheel',o)
  elif t=='skull-mask':place_template('shell-medallion',o)
  elif t=='candle':place_template('rose-jar',o)
  elif o.type=='MESH'and any(w in o.name.lower()for w in ['sewn swallowtail carnival pennant','stitched striped cart canopy','long stitched halloween house banner']):
   # Cloth swaps are real authored objects, not a shader tint on a jack-o-lantern.
   if o in mode_objects['shared']:
    mode_objects['shared'].remove(o);collections['shared'].objects.unlink(o);collections['night'].objects.link(o);mode_objects['night'].append(o);o.parent=roots['night'];o['seasonalMode']='night'
    next(c for c in classifications if c['object']==o.name)['mode']='night'
   ob=o.copy();ob.data=o.data.copy();ob.name='DAY_STITCHED_CARNIVAL_FABRIC_'+str(len(generated));collections['day'].objects.link(ob);ob.parent=roots['day'];ob.matrix_basis=o.matrix_world.copy();ob['seasonalMode']='day';ob.data.name=ob.name;ob.data.materials.clear();ob.data.materials.append(M[['azure','cream','mint'][len(generated)%3]]);generated.append(ob);mode_objects['day'].append(ob)
 # Readable daytime operating titles replace Halloween show names.
 def sign_like(src,body,size):
  bpy.ops.object.select_all(action='DESELECT')
  c=bpy.data.curves.new('DAY_concession_sign','FONT');c.body=body;c.align_x='CENTER';c.size=size;c.extrude=.009;c.bevel_depth=.003;c.resolution_u=3;o=bpy.data.objects.new('DAY_operating_sign_'+body,c);collections['day'].objects.link(o);o.parent=roots['day'];o.matrix_basis=src.matrix_world.copy();c.materials.append(M['cream']);bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.convert(target='MESH');o=bpy.context.object;C.uv_project(o);o['seasonalMode']='day';o['w1_region']='common';generated.append(o);mode_objects['day'].append(o);return o
 for o in festival_objects:
  if 'concession clear actual lettering'in o.name.lower():sign_like(o,'PARK CANDY'if o.matrix_world.translation.x<0 else'PARK GIFTS',.19)
  elif 'themed show title'in o.name.lower():
   x=o.matrix_world.translation.x;sign_like(o,'FOREST EXPRESS'if x< -100 else'GRAND CAROUSEL'if x<0 else'SKYLINE WHEEL'if x<180 else'OCEAN GALLEON',.35)
 # Elaborate neutral daytime counterparts for the three explicitly horror icons.
 active=collections['day'];frame=Matrix.Identity(4);new_icon_groups={}
 def icon_begin(id):
  global frame,region,building_icon
  building_icon=True
  r=next(r for r in il['landmarks']if r['region']==id);frame=Matrix.Translation(Vector(r['nativePosition']));region=id;new_icon_groups[id]=len(generated)
 def icon_end(id):
  global building_icon
  bpy.context.view_layer.update()
  for o in generated[new_icon_groups[id]:]:
   if o.type!='MESH':continue
   # Only actual rigid surfaces, not petals or a hanging rope's huge bbox.
   if not o.get('physicalSolid'):continue
   vs=[o.matrix_world@Vector(p)for p in o.bound_box];bb={'minX':min(v.x for v in vs),'maxX':max(v.x for v in vs),'minY':min(v.z for v in vs),'maxY':max(v.z for v in vs),'minZ':-max(v.y for v in vs),'maxZ':-min(v.y for v in vs)};day_solids.append({'id':'seasonal:day:'+o.name,'gameBounds':bb})
  building_icon=False
 icon_begin('common')
 profile=[(1.1,7.0),(2.3,8.3),(4.5,10.0),(6.4,12.7),(7.1,15.7),(6.6,18.8),(5.3,21.2),(3.0,23.0),(0.6,23.7)]
 for panel in range(24):
  v=[]
  for r,h in profile:
   for j in range(5):a=(panel+j/4)/24*TAU;v.append((r*math.cos(a),r*math.sin(a),h))
  o=mesh('grand tethered balloon stitched gore '+str(panel),v,[(i*5+j,i*5+j+1,(i+1)*5+j+1,(i+1)*5+j)for i in range(len(profile)-1)for j in range(4)],['azure','cream','gold','cream'][panel%4],True);o.modifiers.new('Balloon cloth wall','SOLIDIFY').thickness=.025;o['physicalSolid']=True
 for panel in range(24):
  aa=panel/24*TAU;tube('actual balloon stitched meridian',[(r*math.cos(aa),r*math.sin(aa),h)for r,h in profile],.035,'cream',6)
 lathe('balloon basket woven lower capsule',(0,0,6.2),[(1.45,0),(1.55,.2),(1.5,1.2),(1.3,1.5)],'wicker',32)['physicalSolid']=True
 for j in range(16):
  aa=j/16*TAU;tube('balloon basket individual upright',[(1.45*math.cos(aa),1.45*math.sin(aa),6.3),(1.5*math.cos(aa),1.5*math.sin(aa),7.55)],.035,'wicker',6)
 for side in[-1,1]:
  for front in[-1,1]:tube('balloon physically anchored steel tether',[(side*4.4,front*1.0,5.4),(side*2.0,front*1.4,7.0),(side*2.5,front*1.6,9.0)],.065,'bronze',8)
 lathe('balloon top brass valve',(0,0,23.7),[(.65,0),(.50,.20),(.15,.55)],'bronze',32)
 icon_end('common')
 icon_begin('underground')
 ellipsoid('foundry daytime riveted pressure vessel',(0,0,12),(7.0,4.8,7.3),'iron',32,64)['physicalSolid']=True
 for h in[6.4,9.0,12,15,18.6]:
  # Match the actual ellipsoidal vessel instead of floating a circular hoop
  # across its gauge. Each edge follows its own height cross-section.
  band=[(7*math.sqrt(1-((h+dz-12)/7.3)**2)+offset,dz)for dz,offset in[(0,.025),(.035,.13),(.22,.13),(.255,.025)]]
  hoop=lathe('pressure vessel riveted reinforcement hoop',(0,0,h),band,'bronze',48);hoop.scale.y=4.8/7.0
 # The daylight furnace has one real pressure gauge and ducts, no teeth or eyes.
 tube('gauge connected mountingduct',[(0,-3.7,11),(0,-5.0,11)],.42,'bronze',16)
 frame_saved=frame.copy();frame=frame@Matrix.Translation(Vector((0,-5.05,12)))@Matrix.Rotation(math.pi/2,4,'X')
 lathe('large foundry manometer brass bezel',(0,0,0),[(2.7,0),(2.8,.12),(2.6,.30)],'bronze',64);ellipsoid('manometer ivory dial',(0,0,.32),(2.45,2.45,.09),'ceramic',16,48)
 for j in range(16):a=j/16*TAU;tube('manometer engraved radial tick',[(2.15*math.cos(a),2.15*math.sin(a),.44),(2.35*math.cos(a),2.35*math.sin(a),.44)],.033,'iron',6)
 tube('manometer mechanical needle',[(0,0,.5),(1.4,1.4,.5)],[.11,.035],'rose',8);frame=frame_saved
 for side in[-1,1]:tube('pressure vessel real relief pipe',[(side*4.4,0,16),(side*5.8,0,20),(side*4.8,0,21.5)],[.34,.32,.22],'bronze',12)
 icon_end('underground')
 icon_begin('ancient')
 # Lotus medallion stays within the original face opening in the shared pavilion.
 for ring,(rad,length,count)in enumerate([(1.5,2.8,12),(2.4,2.0,16)]):
  for j in range(count):
   aa=j/count*TAU;old=frame;frame=old@Matrix.Translation(Vector((0,-1.0,11.5)))@Matrix.Rotation(math.pi/2,4,'X');petal('carved daylight lotus petal',(rad*math.cos(aa),rad*math.sin(aa),.0),length,.55,aa,'ceramic'if ring==0 else'bronze',.4);frame=old
 ellipsoid('daytime sun medallion central boss',(0,-1.30,11.5),(1.7,.50,1.7),'bronze',24,48)['physicalSolid']=True
 icon_end('ancient')
 icon_begin('forest')
 lathe('hollow tree public flower garden vessel',(0,-.3,2.6),[(1.3,0),(1.4,.5),(1.35,.8),(1.18,.85)],'ceramic',32)['physicalSolid']=True
 for j in range(16):aa=j/16*TAU;flower((1.0*math.cos(aa),-.3+1.0*math.sin(aa),3.65+(j%3)*.18),.34,['rose','gold','white'][j%3],j)
 icon_end('forest')
 frame=Matrix.Identity(4);region='common'
 # Parent new day objects after their world matrices have been evaluated.
 bpy.context.view_layer.update()
 for o in generated:
  if o.parent is None:
   m=o.matrix_world.copy();o.parent=roots['day'];o.matrix_parent_inverse=Matrix.Identity(4);o.matrix_basis=m
 for image in bpy.data.images:
  if image.source=='FILE'and not image.packed_file:image.pack()
 bpy.context.view_layer.update();bpy.context.preferences.filepaths.save_version=0
 source=OUT/'editable.blend'
 if source.exists():
  prior=sha(source);rep=OUT/'report.json';assert rep.exists()and read(rep)['sourceSha256']==prior,'Manual source changed; preserving it'
  hist=OUT/'history';hist.mkdir(exist_ok=True);shutil.copy2(source,hist/(prior+'.blend'))
 # Start the editable review in day mode; both collections remain editable.
 collections['night'].hide_render=True;collections['day'].hide_render=False
 bpy.ops.wm.save_as_mainfile(filepath=str(source));source_sha=sha(source)
 write(OUT/'classification.json',{'sourceInputs':frozen,'objects':classifications,'dayReplacements':replacement_records,'counts':{m:sum(o.type=='MESH'for o in oo)for m,oo in mode_objects.items()},'explicitDayPumpkinMeshes':0,'modeParents':{m:o.name for m,o in roots.items()}})
 # Runtime derivatives use the same mapped surfaces. Group mode is part of
 # every merge/instance key, preventing Halloween parts leaking into day batches.
 objects=[o for mode in roots for o in mode_objects[mode]if o.type=='MESH'];tex=runtime_textures(objects,OUT/'runtime-textures');runtime=bpy.data.collections.new('RUNTIME_SEASONAL_BATCHES');scene.collection.children.link(runtime);selected=list(roots.values());dg=bpy.context.evaluated_depsgraph_get();buckets={};instances={};animated_names={a['node']for a in fl['animations']+il['animations']};animated_objects=set()
 for mode,items in mode_objects.items():
  for o in items:
   p=o
   while p and p.name not in animated_names:p=p.parent
   if p:
    animated_objects.add(o);selected.append(o);continue
   if o.type!='MESH':continue
   if o.get('template'):
    instances.setdefault((mode,o.get('w1_region','common'),o['template']),[]).append(o);continue
   data=bpy.data.meshes.new_from_object(o.evaluated_get(dg),depsgraph=dg);data.transform(o.matrix_world)
   for slot,mat in enumerate(data.materials):
    if not mat:continue
    bm=bmesh.new();bm.from_mesh(data);bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index!=slot],context='FACES');part=bpy.data.meshes.new('Seasonal material slice');bm.to_mesh(part);bm.free()
    if not part.polygons:continue
    center=sum((v.co for v in part.vertices),Vector())/len(part.vertices);key=(mode,o.get('w1_icon_region',o.get('w1_region','common')),mat.name,math.floor(center.x/64),math.floor(center.y/64),bool(o.get('runtime_camera_occluder')));buckets.setdefault(key,{'material':mat,'parts':[]})['parts'].append(part)
 triangles=0
 for index,(key,b)in enumerate(buckets.items()):
  data=bpy.data.meshes.new('Seasonal actual spatial batch');bm=bmesh.new()
  for p in b['parts']:bm.from_mesh(p)
  bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(b['material'])
  for p in data.polygons:p.material_index=0
  o=bpy.data.objects.new('SEASONAL_BATCH_'+key[0]+'_'+str(index),data);runtime.objects.link(o);o.parent=roots[key[0]];o['seasonalMode']=key[0];o['w1_region']=key[1];o['runtime_cast_shadow']=True;o['runtime_camera_occluder']=key[5];selected.append(o);data.calc_loop_triangles();triangles+=len(data.loop_triangles)
 for index,(key,items)in enumerate(instances.items()):
  parent=bpy.data.objects.new('SEASONAL_GPU_'+key[0]+'_'+key[1]+'_'+key[2],None);runtime.objects.link(parent);parent.parent=roots[key[0]];parent['seasonalMode']=key[0];parent['w1_region']=key[1];parent['template']=key[2];parent['runtime_camera_occluder']=False;selected.append(parent)
  data=bpy.data.meshes.new_from_object(items[0].evaluated_get(dg),depsgraph=dg);data.calc_loop_triangles();triangles+=len(data.loop_triangles)*len(items)
  for src in items:
   o=bpy.data.objects.new('SINST_'+src.name,data);runtime.objects.link(o);o.parent=parent;o.matrix_basis=src.matrix_world.copy();o['seasonalMode']=key[0];o['w1_region']=key[1];o['template']=key[2];o['runtime_camera_occluder']=False;selected.append(o)
 for o in animated_objects:
  if o.type=='MESH':o.data.calc_loop_triangles();triangles+=len(o.data.loop_triangles)
 bpy.ops.object.select_all(action='DESELECT')
 for o in selected:o.select_set(True)
 target=RUN/'seasonal.glb';bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_cameras=False,export_lights=False,export_animations=False,export_gpu_instances=True)
 shared_solids=[];night_solids=[];festival_shared=[]
 for c in il['colliders']:(night_solids if icon_is_night(c['id'])else shared_solids).append(c)
 for c in fl['colliders']:
  if ':road-edge-pumpkin:' not in c['id']:festival_shared.append(c);continue
  night_solids.append(c);b=c['gameBounds'];cx=(b['minX']+b['maxX'])/2;cn=-(b['minZ']+b['maxZ'])/2
  match=min((o for o in generated if str(o.get('template','')).startswith('flower-basket-')),key=lambda o:(o.matrix_world.translation.x-cx)**2+(o.matrix_world.translation.y-cn)**2)
  assert math.hypot(match.matrix_world.translation.x-cx,match.matrix_world.translation.y-cn)<.02,'Missing physically matching day basket'
  # The rigid woven vessel ends below the flower petals. Its true authored
  # radius/profile, local transform and source scale determine this proxy.
  points=[match.matrix_world@Vector((r*math.cos(j/36*TAU),r*math.sin(j/36*TAU),h))for r,h in[(.36,0),(.43,.1),(.52,.45),(.58,.84),(.60,.91),(.53,.96)]for j in range(36)]
  bb={'minX':min(v.x for v in points),'maxX':max(v.x for v in points),'minY':min(v.z for v in points),'maxY':max(v.z for v in points),'minZ':-max(v.y for v in points),'maxZ':-min(v.y for v in points)}
  day_solids.append({'id':'seasonal:day-basket:'+match.name,'gameBounds':bb,'sourceObject':match.name,'nightCounterpartId':c['id'],'proxy':'Actual scaled woven-vessel body; excludes flexible petals'})
 lights=[]
 for l in fl['lightMarkers']:lights.append({**l,'mode':'shared'if 'ancient-paper'in l['id']or'paper-procession'in l['id']else'night'})
 for l in il['lightMarkers']:lights.append({**l,'mode':'night'if l['id'].startswith(('icon-common-','icon-underground-','icon-ancient-','icon-forest-'))else'shared'})
 layout={'schemaVersion':1,'id':'seasonal','revision':'day-garden-night-halloween-r1','status':'authored-exported; runtime and art review pending','userApproved':False,'replaces':['festival','icons'],'source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'coordinates':'Absolute Blender X,N,H; GLB X,H,-N once only','sharedNodes':[roots['shared'].name],'dayNodes':[roots['day'].name],'nightNodes':[roots['night'].name],'modeRoots':[o.name for o in roots.values()],'animations':fl['animations']+il['animations'],'lightMarkers':lights,'colliders':festival_shared+shared_solids,'nightColliders':night_solids,'dayColliders':day_solids,'walkSurfaces':il['walkSurfaces'],'landmarks':il['landmarks'],'modeCounts':{m:sum(o.type=='MESH'for o in oo)for m,oo in mode_objects.items()},'semanticClassification':'Classification before batching. All pumpkins, witch hats, skull props, webs, ghost/bat actors and explicit scary icon faces are night-only. Day counterparts are actual Blender meshes.','sourceInputs':frozen,'dayReplacementCount':len(replacement_records),'legacyHalloweenPumpkins':408,'dayHalloweenPumpkins':0,'nightGhosts':25,'nightBats':28}
 write(OUT/'layout.json',layout);write(RUN/'seasonal/layout.json',layout)
 report={'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'source':layout['source'],'sourceSha256':source_sha,'runtime':layout['runtime'],'runtimeSha256':layout['runtimeSha256'],'runtimeBytes':target.stat().st_size,'sourceInputs':frozen,'modeCounts':layout['modeCounts'],'dayReplacementCount':len(replacement_records),'staticBatches':len(buckets),'gpuGroups':len(instances),'runtimeTriangleOccurrences':triangles,'textures':tex,'rendered':[],'visualApproval':False,'sourceMetadataPreserved':True,'limitations':['Day/night scenery derivative only. Seven regions and deep gameplay remain production drafts.','Day asset counterparts and mode-aware collisions need actual runtime verification.']}
 write(OUT/'report.json',report);print('SEASONAL_AUTHORED '+json.dumps({k:report[k]for k in ['runtimeBytes','modeCounts','dayReplacementCount','staticBatches','gpuGroups','runtimeTriangleOccurrences']}),flush=True)
else:
 report=read(OUT/'report.json');assert sha(OUT/'editable.blend')==report['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(OUT/'editable.blend'));scene=bpy.context.scene;collections={m:bpy.data.collections['SEASONAL_'+m.upper()]for m in ['shared','day','night']}

assert all(sha(ROOT/p)==h for p,h in frozen.items()),'Frozen masters changed'
if args.render:
 # Context is append-only for review, and never exported into seasonal.glb.
 # Reopen the frozen source after an export: runtime spatial batches otherwise
 # duplicate the editable meshes and bypass their collection mode visibility.
 bpy.ops.wm.open_mainfile(filepath=str(OUT/'editable.blend'));scene=bpy.context.scene;collections={m:bpy.data.collections['SEASONAL_'+m.upper()]for m in ['shared','day','night']}
 with bpy.data.libraries.load(str(ROOT/'assets/production/world-v1/regions/common/editable.blend'),link=False)as(src,dst):dst.collections=['ASSET_W1_REGION_COMMON']
 for col in dst.collections:scene.collection.children.link(col)
 with bpy.data.libraries.load(str(ROOT/'assets/production/world-v1/terrain/editable-visual-v2.blend'),link=False)as(src,dst):dst.collections=[n for n in src.collections if n.startswith('WORLD_V1_TERRAIN_')]
 review_terrain=list(dst.collections)
 for col in review_terrain:scene.collection.children.link(col)
 scene.render.engine='CYCLES';scene.cycles.samples=20;scene.cycles.use_denoising=True;scene.render.resolution_x=1400;scene.render.resolution_y=900;scene.render.resolution_percentage=100
 if args.gpu:
  pref=bpy.context.preferences.addons['cycles'].preferences;pref.compute_device_type='OPTIX';pref.get_devices()
  for d in pref.devices:d.use=d.type!='CPU'
  scene.cycles.device='GPU'
 scene.world=bpy.data.worlds.new('Seasonal day and night review');scene.world.use_nodes=True;background=scene.world.node_tree.nodes.get('Background')
 sun=bpy.data.lights.new('Seasonal review sun','SUN');so=bpy.data.objects.new(sun.name,sun);scene.collection.objects.link(so);so.rotation_euler=(.45,-.35,-.4);sun.angle=.08
 for n in[20,60,100,144,184]:
  ld=bpy.data.lights.new('Seasonal review park lamp','AREA');ld.energy=160;ld.color=(1,.46,.12);ld.shape='RECTANGLE';ld.size=16;ld.size_y=2;ob=bpy.data.objects.new(ld.name,ld);scene.collection.objects.link(ob);ob.location=(0,n,10)
 cd=bpy.data.cameras.new('SEASONAL_REVIEW_CAMERA');cam=bpy.data.objects.new(cd.name,cd);scene.collection.objects.link(cam);scene.camera=cam
 views={'boulevard':((0,8,6.6),(0,105,9.1),24),'flower-close':((3,62,6.1),(-10.2,69,5.6),42),'landmark':((85,92,21),(50,160,17),32)}
 for region in ['underground','forest','ancient']:
  pos=next(l['nativePosition']for l in il['landmarks']if l['region']==region);x,n,h=pos;views[region]=((x+21,n-41,h+15),(x,n,h+12),42)
 report['rendered']=[r for r in report.get('rendered',[])if r['view']not in args.views.split(',')]
 for view,(p,t,lens)in views.items():
  if view not in args.views.split(','):continue
  # This buried icon's geometry review needs its cave roof isolated, otherwise
  # the above-ground terrain correctly blocks every external light ray.
  for col in review_terrain:col.hide_render=view=='underground'
  cam.location=p;cam.rotation_euler=(Vector(t)-cam.location).to_track_quat('-Z','Y').to_euler();cd.lens=lens
  for mode in['day','night']:
   night=mode=='night';collections['night'].hide_render=not night;collections['day'].hide_render=night;background.inputs['Color'].default_value=(.025,.045,.10,1)if night else(.38,.48,.62,1);background.inputs['Strength'].default_value=.4 if night else .75;sun.energy=.35 if night else 2.2;sun.color=(.43,.57,1)if night else(1,.82,.65)
   for ob in bpy.data.objects:
    if ob.type=='LIGHT'and ob.get('icon_light'):ob.data.energy=ob.get('night_energy',0)if night else ob.get('day_energy',0)
   dest=OUT/(view+'-'+mode+'.png');scene.render.filepath=str(dest);bpy.ops.render.render(write_still=True);report['rendered'].append({'view':view,'mode':mode,'path':dest.relative_to(ROOT).as_posix(),'sha256':sha(dest),'actualBlenderRender':True,'captureSourceSha256':report['sourceSha256'],'isolatedTerrainForGeometryReview':view=='underground'});write(OUT/'report.json',report)
 print('SEASONAL_RENDERED '+str(len(report['rendered'])),flush=True)
