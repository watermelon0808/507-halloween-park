"""Author isolated editable world terrain and three runtime packs in Blender.

No rendering, no old assets modified. Native geometry uses X east/Y north/Z up.
The mesh contract was sampled by the shared game-Y-up physical rules.
"""
from pathlib import Path
import sys,json,math,hashlib,subprocess
import bpy
from mathutils import Vector
R=Path(__file__).resolve().parents[1]
NODE=Path(r'C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/remotion/node-v24.22.1-win-x64/node.exe')
subprocess.run([str(NODE),str(R/'tools/world-v1-terrain-mesh.mjs')],check=True)
P=R/'assets/production/world-v1/terrain';OUT=R/'assets/world-v1';OUT.mkdir(parents=True,exist_ok=True)
D=json.loads((P/'shared-terrain.json').read_text(encoding='utf-8'));S=json.loads((P/'mesh-contract.json').read_text(encoding='utf-8'))
sys.path.insert(0,str(R/'tools'));import entrance_v2_common as C
C.reset('WORLD_V1_TERRAIN');M=C.make_materials(prefer_baked=True)
for m in set(M.values()):m.name='W1_'+m.name;m['authoring_batch']='world-v1 terrain; source materials credited in report'
collections={}
for key in ['base','water','structures']:
 c=bpy.data.collections.new('WORLD_V1_TERRAIN_'+key.upper());bpy.context.scene.collection.children.link(c);collections[key]=c
water=C.pbr('W1_physical_fresh_and_salt_water',(.025,.075,.082),.16);bs=water.node_tree.nodes.get('Principled BSDF');bs.inputs['Transmission Weight'].default_value=.7;bs.inputs['IOR'].default_value=1.333
noise=water.node_tree.nodes.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=1.6;noise.inputs['Detail'].default_value=2
bump=water.node_tree.nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.16;bump.inputs['Distance'].default_value=.055;water.node_tree.links.new(noise.outputs['Fac'],bump.inputs['Height']);water.node_tree.links.new(bump.outputs['Normal'],bs.inputs['Normal']);M['water']=water

def native(v):return(v[0],-v[2],v[1])
def mesh(name,vertices,faces,material,group='structures',game=False,smooth=False):
 data=bpy.data.meshes.new(name);data.from_pydata([native(v)for v in vertices]if game else vertices,[],faces);data.update()
 obj=bpy.data.objects.new(name,data);collections[group].objects.link(obj);data.materials.append(M[material]);obj['authoring']='Blender';obj['batch']='world-v1';obj['visualApproval']='pending'
 for f in data.polygons:f.use_smooth=smooth
 C.uv_project(obj,8 if material=='soil'else 2)
 return obj
def box(name,loc,size,material='stone',bevel=0):
 x,y,z=loc;a,b,c=[v/2 for v in size];v=[(i*a,j*b,k*c)for i,j,k in[(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]]
 o=mesh(name,v,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],material)
 o.location=loc
 if bevel:q=o.modifiers.new('Dressed softened stone edges','BEVEL');q.width=bevel;q.segments=2
 return o
for record in S['objects']:
 name=record['name'];group='base'if name.startswith('terrain-cell-')else'water'if name.startswith('water-')else'structures'
 faces=record['faces'];faces=[tuple(reversed(f))for f in faces]if name=='cave-actual-ceiling'else faces
 obj=mesh(name,record['vertices'],faces,record['material'],group,True,smooth=name.startswith('terrain-')or'rock'in name)
 for field in ['roadId','waterId','water_id','waterLevel','variableWaterLevel','navigable','layer']:
  if field in record and record[field]is not None:obj[field]=record[field]
 if record.get('solidThickness'):
  s=obj.modifiers.new('Actual load-bearing thickness','SOLIDIFY');s.thickness=record['solidThickness'];s.offset=-1
 # Terrain cliffs and banks use true relief, not a colored flat route overlay.

# Actual bridges: stone barrel vault, separate flat deck, piers outside opening,
# stone copings and open baluster panels. No cross-member below the6.25m opening.
bridge_reports=[];extra_colliders=[]
for b in S['bridges']:
 path=b['path'];half=b['span']/2;width=b['width'];n=len(path)-1;v=[]
 for i,f in enumerate(path):
  before=path[max(0,i-1)];after=path[min(len(path)-1,i+1)];dx=after['x']-before['x'];dz=after['z']-before['z'];l=math.hypot(dx,dz)or 1
  f['dx']=dx/l;f['dz']=dz/l
 def at(s):
  j=next((j for j in range(len(path)-1)if s<=path[j+1]['s']),len(path)-2);a=path[j];c=path[j+1];t=max(0,min(1,(s-a['s'])/(c['s']-a['s']or 1)))
  center=Vector((a['x']+(c['x']-a['x'])*t,-a['z']-(c['z']-a['z'])*t,b['deck']));along=Vector((a['dx']+(c['dx']-a['dx'])*t,-a['dz']-(c['dz']-a['dz'])*t,0)).normalized();across=Vector((-along.y,along.x,0))
  return center,along,across,a if t<.5 else c
 for f in path:
  center,along,across,_=at(f['s']);under=b['archMin']+(b['archCrown']-b['archMin'])*math.sqrt(max(0,1-(f['s']/half)**2))
  for side,h in[(-1,under),(1,under),(-1,b['deck']-.35),(1,b['deck']-.35)]:
   p=center+across*width/2*side;p.z=h;v.append(tuple(p))
 faces=[]
 for i in range(n):
  a=i*4;c=(i+1)*4;faces.extend([(a,a+1,c+1,c),(a+2,c+2,c+3,a+3),(a,c,c+2,a+2),(a+1,a+3,c+3,c+1)])
 faces.extend([(0,2,3,1),(n*4,n*4+1,n*4+3,n*4+2)])
 timber=b.get('structure')=='timber-boardwalk'
 vault=mesh(b['id']+'-curved-load-bearing-vault',v,faces,'wood_dark'if timber else'stone');vault['minimum_arch_intrados']=b['archMin'];vault['navigable_crossing']=b.get('navigableCrossing',True)
 dv=[];df=[]
 for f in path:
  center,along,across,_=at(f['s'])
  for side,h in[(-1,b['deck']-.35),(1,b['deck']-.35),(-1,b['deck']),(1,b['deck'])]:
   q=center+across*width/2*side;q.z=h;dv.append(tuple(q))
 for i in range(n):
  a=i*4;c=(i+1)*4;df.extend([(a,a+1,c+1,c),(a+2,c+2,c+3,a+3),(a,c,c+2,a+2),(a+1,a+3,c+3,c+1)])
 df.extend([(0,2,3,1),(n*4,n*4+1,n*4+3,n*4+2)])
 mesh(b['id']+'-curved-solid-deck',dv,df,'wood'if timber else'paving')
 for support in b['supports']:
  h=support['maxY']-support['minY'];o=box(b['id']+'-foundation-pier',(support['x'],-support['z'],(support['maxY']+support['minY'])/2),(support['halfAlong']*2,support['halfAcross']*2,h),'wood_dark'if timber else'stone_dark',.04);o.rotation_euler.z=math.atan2(-support['dz'],support['dx'])
 if timber:
  # Short8m structural bays, rather than pretending a124m timber slab floats.
  for k in range(1,math.ceil(b['span']/8)):
   center,along,across,_=at(-half+k*b['span']/math.ceil(b['span']/8))
   for side in(-1,1):
    q=center+across*side*(width/2-.35);o=box('W1-timber-boardwalk-intermediate-pile',(q.x,q.y,(b['deck']-14)/2),(.38,.38,b['deck']+14),'wood_dark',.025)
    collider={'id':o.name,'minX':q.x-.19,'maxX':q.x+.19,'minZ':-q.y-.19,'maxZ':-q.y+.19,'minY':-14,'maxY':b['deck']};o['terrain_collider']=json.dumps(collider);extra_colliders.append(collider)
 sections=max(2,math.ceil(b['span']/2.0))
 for side in(-1,1):
  openKey='openRight'if side<0 else'openLeft'
  for j in range(sections+1):
   center,along,across,f=at(-half+b['span']*j/sections)
   if f[openKey]:continue
   q=center+across*side*(width/2-.1);box(b['id']+'-parapet-post',tuple(q+Vector((0,0,.50))),(.22,.30,1.0),'wood_dark'if timber else'trim',.02)
  for j in range(sections):
   start=-half+b['span']*j/sections;end=-half+b['span']*(j+1)/sections;center,along,across,f=at((start+end)/2)
   if f[openKey]:continue
   q=center+across*side*(width/2-.1)
   for h in(.16,.95):
    bar=box(b['id']+'-open-balustrade',tuple(q+Vector((0,0,h))),(end-start,.23,.12),'wood_dark'if timber else'trim',.015);bar.rotation_euler.z=math.atan2(along.y,along.x)
 datum=b.get('waterLevelAtCrossing',0)
 bridge_reports.append({'id':b['id'],'physicalIntradosMin':b['archMin'],'waterDatum':datum,'clearanceMetres':b['archMin']-datum,'navigable':b.get('navigableCrossing',True),'deck':b['deck'],'span':b['span'],'roadId':b['roadId']})

# A closed cavern shell with its own real floor and ceiling, not black houses.
cave=S['cave'];cx,cz=cave['center']['x'],-cave['center']['z'];rx,ry=cave['radii']['x'],cave['radii']['z'];v=[];n=128
for i in range(n):
 a=i/n*math.tau;x=cx+rx*math.cos(a);y=cz+ry*math.sin(a);top=cave['ceiling']+1.2*math.sin(x*.025)*math.cos(-y*.035)
 for r,z in[(0,cave['floor']),(0,top),(2,top+2),(2,cave['floor']-2)]:v.append((x+r*math.cos(a),y+r*math.sin(a),z))
faces=[]
for i in range(n):
 a=i*4;b=((i+1)%n)*4
 for j in range(4):faces.append((a+j,b+j,b+(j+1)%4,a+(j+1)%4))
mesh('cavern-real-rock-walls',v,faces,'stone_dark',smooth=True)
# The switchback corridor has real side rock walls and selectively covered roof.
ps=S['caveRamp'];vleft=[];vright=[];roofv=[];rooff=[]
for i,p in enumerate(ps):
 a=ps[max(0,i-1)];b=ps[min(len(ps)-1,i+1)];dx=b['x']-a['x'];dy=-(b['z']-a['z']);l=math.hypot(dx,dy)or 1;nx,ny=-dy/l,dx/l
 for side,arr in[(-1,vleft),(1,vright)]:
  x=p['x']+side*nx*6;y=-p['z']+side*ny*6
  arr.extend([(x,y,p['y']-.4),(x,y,p['y']+10.6)])
 for side in(-1,1):roofv.append((p['x']+side*nx*7,-p['z']+side*ny*7,p['y']+10))
 if i and p.get('roofVisible'):
  a=(i-1)*2;rooff.append((a,a+1,a+3,a+2))
for label,vertices in[('left',vleft),('right',vright)]:
 faces=[(i*2,i*2+2,i*2+3,i*2+1)for i in range(len(ps)-1)if ps[i]['s']>120];o=mesh('switchback-tunnel-'+label+'-rock',vertices,faces,'stone_dark');q=o.modifiers.new('True rock wall thickness','SOLIDIFY');q.thickness=2
o=mesh('switchback-tunnel-actual-roof',roofv,rooff,'stone_dark');q=o.modifiers.new('Rock overburden','SOLIDIFY');q.thickness=2;q.offset=-1
# Lift shaft is physically open to the surface and connected at its base.
lift=cave['lift'];lp=lift['top'];r=lift['radius'];verts=[];faces=[]
angle=math.atan2(-cave['center']['z']+lift['bottom']['z'],cave['center']['x']-lift['bottom']['x'])
for lo,hi in[(-50,-46),(-46,10)]:
 for i in range(64):
  a=i/64*math.tau;c=(i+1)/64*math.tau;mid=(a+c)/2;delta=math.atan2(math.sin(mid-angle),math.cos(mid-angle))
  if lo==-50 and abs(delta)<.5:continue
  off=len(verts)
  for h in(lo,hi):
   for rr,t in[(r,a),(r,c),(r+1,c),(r+1,a)]:verts.append((lp['x']+rr*math.cos(t),-lp['z']+rr*math.sin(t),h))
  faces.extend(tuple(off+j for j in face)for face in[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
mesh('open-lift-shaft-rock-casing-with-bottom-door',verts,faces,'stone_dark')
# Close the floating island rim between the precise upper terrace and underside.
sky=S['sky'];v=[];f=[]
for i in range(128):
 a=i/128*math.tau;x=sky['center']['x']+sky['radii']['x']*math.cos(a);y=-sky['center']['z']-sky['radii']['z']*math.sin(a)
 v.extend([(x,y,sky['floor']-.5),(x,y,sky['floor'])])
for i in range(128):a=i*2;b=((i+1)%128)*2;f.append((a,b,b+1,a+1))
mesh('sky-island-closed-cliff-rim',v,f,'stone_dark')

# Pack source images while keeping all old source bytes untouched.
for image in bpy.data.images:
 if image.source=='FILE':
  _=image.pixels[0];image.pack();assert image.packed_file
scene=bpy.context.scene;scene.unit_settings.system='METRIC';scene.unit_settings.scale_length=1
scene['shared_physics_contract']='shared-terrain.json; generated samples from src/world-v1/terrain-rules.js'
scene['planning_source_sha256']=D['planningSHA256'];scene['game_integration']='pending; old0.17 untouched'
(P/'extra-colliders.json').write_text(json.dumps({'schemaVersion':1,'coordinateContract':'game X,H,-N','scope':'Additional actual timber pile solids; merge with terrain rules and region architectural colliders.','boxes':extra_colliders},indent=2)+'\n',encoding='utf-8')
(OUT/'terrain-extra-colliders.json').write_text((P/'extra-colliders.json').read_text(),encoding='utf-8')
bpy.ops.wm.save_as_mainfile(filepath=str(P/'editable.blend'))
source_meshes=[o for c in collections.values()for o in c.all_objects if o.type=='MESH'];source_objects=len(source_meshes)
# Source retains its verified2K photos. Derivative runtime maps use1K repeats
# for classroom memory/transfer; never resize or write the original photos.
runtime_images={};runtime_tex=P/'runtime-textures';runtime_tex.mkdir(exist_ok=True)
for material in set(M.values()):
 if not material.use_nodes:continue
 for node in material.node_tree.nodes:
  if node.type!='TEX_IMAGE'or not node.image:continue
  old=node.image
  if old not in runtime_images:
   copy=old.copy();copy.name='W1_runtime_1k_'+old.name
   # PNG packed-byte fast paths otherwise retain the original2K payload even
   # after Image.scale. Remove only this derivative's inherited packed copy.
   if copy.packed_file:copy.unpack(method='REMOVE')
   limit=512 if 'roughness'in old.name.lower()else 1024
   if max(copy.size)>limit:
    factor=limit/max(copy.size);copy.scale(max(1,round(copy.size[0]*factor)),max(1,round(copy.size[1]*factor)))
   color='basecolor'in old.name.lower();fmt='JPEG'if color else'PNG';suffix='.jpg'if color else'.png'
   copy.filepath_raw=str(runtime_tex/(copy.name.replace('/','_').replace('\\','_')+suffix));copy.file_format=fmt;copy.save();copy.pack();runtime_images[old]=copy
  node.image=runtime_images[old]
# Keep all individual editable pieces in the saved source; batch only derived
# export geometry. Semantics and128m locality remain separate for culling.
groups={};deps=bpy.context.evaluated_depsgraph_get()
for o in list(collections['structures'].all_objects):
 if o.type!='MESH':continue
 if o.modifiers:
  new=bpy.data.meshes.new_from_object(o.evaluated_get(deps));o.modifiers.clear();o.data=new
 center=o.matrix_world@sum((Vector(p)for p in o.bound_box),Vector())/8
 semantic='bridge'if'bridge'in o.name else'road'if o.get('roadId')else o.name
 key=(math.floor(center.x/128),math.floor(center.y/128),o.data.materials[0].name,semantic)
 groups.setdefault(key,[]).append(o)
for key,items in groups.items():
 if len(items)<2:continue
 bpy.ops.object.select_all(action='DESELECT')
 for o in items:o.select_set(True)
 bpy.context.view_layer.objects.active=items[0];bpy.ops.object.join();items[0].name='W1-batched-'+str(key)
exports=[]
for kind,collection in collections.items():
 bpy.ops.object.select_all(action='DESELECT')
 for o in collection.all_objects:o.select_set(True)
 path=OUT/f'terrain-{kind}.glb'
 bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,export_apply=True,export_extras=True,export_materials='EXPORT',export_yup=True)
 exports.append({'id':kind,'path':path.relative_to(R).as_posix(),'bytes':path.stat().st_size,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
meshes=[o for c in collections.values()for o in c.all_objects if o.type=='MESH'];deps=bpy.context.evaluated_depsgraph_get();tris=0
for o in meshes:
 e=o.evaluated_get(deps);m=e.to_mesh();m.calc_loop_triangles();tris+=len(m.loop_triangles);e.to_mesh_clear()
report={'status':'Blender-authored-first-build; export and geometry QA pending','source':'assets/production/world-v1/terrain/editable.blend','sourceSHA256':hashlib.sha256((P/'editable.blend').read_bytes()).hexdigest(),'planningSHA256':D['planningSHA256'],'coordinateContract':'NativeX,N,H exports gameX,H,-N','exports':exports,'editableMeshObjects':source_objects,'exportMeshObjects':len(meshes),'evaluatedTriangles':tris,'runtimeTextureMaxDimension':1024,'sourcePhotosRetainedAtOriginalResolution':True,'bridges':bridge_reports,'physicalRules':'src/world-v1/terrain-rules.js','sourceMaterialCredits':'Existing verified CC0 surfaces: assets/production/entrance-lake-v2/textures/sources.json; source authors/licenses retained. No photo originals modified.','userApprovedAssets':False,'gameIntegrated':False,'rendered':False}
(P/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print('WORLD_V1_TERRAIN_BUILT',json.dumps(report),flush=True)
