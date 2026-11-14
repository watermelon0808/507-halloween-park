"""H08: irregular playable sky plateaus, three inverted peaks and real links."""
from pathlib import Path
import bpy,bmesh,json,hashlib,ast,math,random,re,sys
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/sky-world-H-08';OUT.mkdir(parents=True,exist_ok=True);(OUT/'textures').mkdir(exist_ok=True);TAU=math.tau;ROOTS={};M={};PARTS=[];EXTRA=[];RNG=random.Random(81014)
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,v):Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
names={'node','mesh','box','tube','lathe','image','material','photographed_rock','retained_building_pbr','ground_finish','skyline','open_gothic_gate','select_root','merge','export'}
tree=ast.parse((ROOT/'tools/world-v1-build-sky-world-H.py').read_text(encoding='utf8'));exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name in names],type_ignores=[]),'shared H authored primitives','exec'),globals())
POLYS={
'west':[(-59,788),(-55,778),(-45,773),(-24,759),(-8,742),(7,738),(34,743),(49,764),(39,790),(45,804),(24,820),(18,841),(-8,845),(-18,838),(-40,858),(-56,850),(-62,819)],
'core':[(64,797),(95,790),(114,795),(142,801),(168,794),(197,812),(210,832),(205,857),(185,881),(158,882),(141,872),(128,895),(96,891),(78,875),(55,869),(28,850),(31,832),(58,821)],
'front':[(94,748),(111,735),(136,739),(151,758),(145,777),(125,787),(105,779),(93,763)]}
FLOORS=[];SUPPORT=[]
def clip(points,a,b,sign):
 out=[]
 for p,q in zip(points,points[1:]+points[:1]):
  d1=sign*((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]));d2=sign*((b[0]-a[0])*(q[1]-a[1])-(b[1]-a[1])*(q[0]-a[0]));inside1=d1>=-1e-7;inside2=d2>=-1e-7
  if inside1:out.append(p)
  if inside1!=inside2:
   t=d1/(d1-d2);out.append(tuple(p[k]+(q[k]-p[k])*t for k in range(3)))
 return out

def plateau(name,polygon,oldtris,offset):
 masks=tessellate_polygon([[Vector((x,n,0))for x,n in polygon]]);masks=[[polygon[k]for k in tri]if isinstance(tri[0],int)else[(p.x,p.y)for p in tri]for tri in masks];v=[];f=[]
 for mask in masks:
  a,b,c=mask;sign=1 if(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])>0 else-1;mb=(min(p[0]for p in mask),max(p[0]for p in mask),min(p[1]for p in mask),max(p[1]for p in mask))
  for tri,tb in oldtris:
   if tb[1]<mb[0]or tb[0]>mb[1]or tb[3]<mb[2]or tb[2]>mb[3]:continue
   ps=list(tri)
   for edge in[(a,b),(b,c),(c,a)]:
    if not ps:break
    ps=clip(ps,*edge,sign)
   if len(ps)<3:continue
   start=len(v);v.extend((p[0],p[1],p[2]+offset)for p in ps)
   for k in range(1,len(ps)-1):f.append((start,start+k,start+k+1))
 o=mesh('H08 actual clipped '+name+' support',v,f,'stone');bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.0002);bmesh.ops.dissolve_degenerate(bm,edges=list(bm.edges),dist=.00001);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(o.data);bm.free();o.data.update();o['H_support_surface']=True;FLOORS.append(o)
 return o

def add_support(o):
 o.data.calc_loop_triangles()
 for i,tri in enumerate(o.data.loop_triangles):
  pts=[o.matrix_world@o.data.vertices[k].co for k in tri.vertices];normal=(pts[1]-pts[0]).cross(pts[2]-pts[0])
  if normal.z<=.00001:continue
  SUPPORT.append({'id':'H08:floor:'+o.name+':'+str(i),'sourceNode':o.name,'gameVertices':[[p.x,p.z,-p.y]for p in pts]})

def inverted_peak(o,name,tip):
 # Reuse the actual clipped support boundary, not an analytic ellipse. The
 # clipped top cap follows the preserved pond and old playable surface exactly.
 counts={};directions={}
 for face in o.data.polygons:
  for a,b in zip(face.vertices,tuple(face.vertices[1:])+tuple(face.vertices[:1])):
   key=tuple(sorted((a,b)));counts[key]=counts.get(key,0)+1;directions[key]=(a,b)
 edges=[directions[k]for k,c in counts.items()if c==1];nexts={a:b for a,b in edges};start=min(nexts);loop=[start]
 while nexts[loop[-1]]!=start:
  loop.append(nexts[loop[-1]])
  if len(loop)>len(edges)+2:raise RuntimeError('Open support boundary '+name)
 assert len(loop)==len(edges),('Multiple boundary loops',name,len(loop),len(edges));base=[o.data.vertices[i].co.copy()-Vector((0,0,.18))for i in loop];cx,cn,low=tip;top=np.mean([p.z for p in base]);v=[tuple(q.co-Vector((0,0,.18)))for q in o.data.vertices];f=[tuple(p.vertices)for p in o.data.polygons];previous=loop
 for ring,(scale,drop)in enumerate([(.95,.10),(.78,.33),(.49,.62),(.18,.88)]):
  current=[]
  for j,p in enumerate(base):
   jitter=1+.025*math.sin(j*.73+ring*.81);x=cx+(p.x-cx)*scale*jitter;n=cn+(p.y-cn)*scale*jitter;z=top+(low-top)*drop+1.5*math.sin(j*.37+ring)*math.sin(drop*math.pi);current.append(len(v));v.append((x,n,z))
  for j in range(len(base)):k=(j+1)%len(base);f.append((previous[j],current[j],current[k],previous[k]))
  previous=current
 apex=len(v);v.append((cx+3,cn-2,low))
 for j in range(len(base)):f.append((previous[j],apex,previous[(j+1)%len(base)]))
 rock=mesh('H08 inverted rock-peak '+name,v,f,'rock');rock['H_terrain_rock']=True
 # 12m mineral UV scale, controlled cleavage tint, no repeating contour bands.
 for uv in rock.data.uv_layers.active.data:uv.uv*=5/12
 rock.data.materials.append(M['fracture'])
 for face in rock.data.polygons:face.material_index=int(face.normal.x>.72 and math.sin(face.center.y*.031)>.45)
 return rock

def deck_bridge(name,a,b,width):
 a=Vector(a);b=Vector(b);d=b-a;normal=Vector((-d.y,d.x,0)).normalized()*width/2;top=[tuple(a-normal),tuple(b-normal),tuple(b+normal),tuple(a+normal)];o=mesh('H08 real '+name+' deck',top,[(0,1,2,3)],'stone')
 # The shared mesh helper may recalculate an open ramp facing downward.
 # A support slab must have its top facing up before support extraction and
 # downward solidification. Existing H08 is preserved as editable-ramp01.
 if o.data.polygons[0].normal.z<0:
  bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.reverse_faces(bm,faces=list(bm.faces));bm.to_mesh(o.data);bm.free();o.data.update()
 assert o.data.polygons[0].normal.z>0
 o['H_support_surface']=True;add_support(o);mod=o.modifiers.new('Visible actual bridge deck thickness','SOLIDIFY');mod.thickness=.65;mod.offset=-1;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier=mod.name)
 for side in[-1,1]:
  line=[a+normal*side,b+normal*side];tube('H08 '+name+' structural edge beam '+str(side),[tuple(p-Vector((0,0,.4)))for p in line],.24,'metal','island')
  posts=[]
  for j in range(9):
   p=line[0].lerp(line[1],j/8);tube('H08 '+name+' railing post '+str(side)+str(j),[tuple(p),tuple(p+Vector((0,0,1.15)))],.06,'metal','island',8);posts.append(tuple(p+Vector((0,0,1.15))))
  tube('H08 '+name+' continuous open rail '+str(side),posts,.055,'metal','island',8)
  for j in range(8):p=line[0].lerp(line[1],j/8);q=line[0].lerp(line[1],(j+1)/8);tube('H08 '+name+' visible truss '+str(side)+str(j),[tuple(p-Vector((0,0,.45))),tuple(p.lerp(q,.5)-Vector((0,0,1.8))),tuple(q-Vector((0,0,.45)))],.10,'metal','island',8)
 return o

def finish_other_floor(o,mat):
 o.data.materials.clear();o.data.materials.append(mat);attr=o.data.color_attributes.new(name='H_climate_tint',type='FLOAT_COLOR',domain='CORNER');o.data.color_attributes.active_color=attr
 for loop in o.data.loops:
  p=o.data.vertices[loop.vertex_index].co;patch=.80+.12*math.sin(p.x*.04+p.y*.023)**2;attr.data[loop.index].color=(patch,patch*.97,patch*.91,1);o.data.uv_layers.active.data[loop.index].uv=(p.x/4.8,p.y/4.8)

def main():
 if(OUT/'editable.blend').exists():raise RuntimeError('Preserve H08 source; increment source revision.')
 protected={p:sha(ROOT/p)for p in['assets/world-v1/terrain-structures.glb','assets/world-v1/landmark-sky.glb','assets/world-v1/regions/sky.glb','src/world-v1/terrain-rules.js']};bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0
 for key,name in[('island','H_ISLAND_SHARED'),('landmark','H_AIRCASTLE_SHARED'),('night','H_ISLAND_NIGHT')]:ROOTS[key]=node(name)
 for key,rgb,rough,metal,emission in[('stone',(.5,.55,.6),.8,0,0),('metal',(.22,.28,.33),.45,.7,0),('slate',(.1,.14,.2),.7,.1,0),('glow',(.25,.5,.75),.4,0,1),('water',(.3,.5,.6),.2,0,0),('clock',(.72,.57,.31),.62,.1,.3)]:M[key]=material(key,rgb,rough,metal,emission)
 for key,tint in[('rock',(.62,.72,.82)),('fracture',(.82,.88,.92))]:M[key]=photographed_rock(key,tint)
 M['stone']=retained_building_pbr('stone');M['slate']=retained_building_pbr('slate')
 old=set(bpy.context.scene.objects);bpy.ops.import_scene.gltf(filepath=str(ROOT/'assets/world-v1/terrain-structures.glb'));loaded=set(bpy.context.scene.objects)-old;ref=next(o for o in loaded if o.name=='sky-walkable-floor');ref.data.calc_loop_triangles();oldtris=[]
 for t in ref.data.loop_triangles:
  v=[tuple(ref.matrix_world@ref.data.vertices[i].co)for i in t.vertices];oldtris.append((v,(min(p[0]for p in v),max(p[0]for p in v),min(p[1]for p in v),max(p[1]for p in v))))
 for o in loaded:
  if o!=ref:bpy.data.objects.remove(o,do_unlink=True)
 tops={name:plateau(name,poly,oldtris,6 if name=='front'else 0)for name,poly in POLYS.items()};bpy.context.view_layer.update()
 for name,tip in[('west',(-18,792,27)),('core',(123,842,12)),('front',(120,760,44))]:inverted_peak(tops[name],name,tip)
 for o in tops.values():add_support(o)
 ground_finish(tops['west']);mat=tops['west'].data.materials[0]
 for name in['core','front']:finish_other_floor(tops[name],mat)
 for o in tops.values():
  mod=o.modifiers.new('Actual eighteen-centimetre stone terrace','SOLIDIFY');mod.thickness=.18;mod.offset=-1;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier=mod.name)
 bpy.data.objects.remove(ref,do_unlink=True)
 deck_bridge('western harbor link',(35,785,100.02),(74,802,100.02),12)
 deck_bridge('ascending front gate link',(120,781,106.02),(108,803,100.02),8)
 old=set(bpy.context.scene.objects);bpy.ops.import_scene.gltf(filepath=str(ROOT/'assets/world-v1/landmark-sky.glb'));loaded=set(bpy.context.scene.objects)-old
 for o in loaded:
  if o.parent not in loaded:world=o.matrix_world.copy();o.parent=ROOTS['landmark'];o.matrix_world=world
 skyline();before=set(PARTS);open_gothic_gate()
 for o in set(PARTS)-before:
  for v in o.data.vertices:v.co.z+=6
 # Exact new support triangles are suitable for the existing authored
 # walkSurfaces schema; no implicit old ellipse support remains necessary.
 write(OUT/'floor-support.json',{'replaceLegacySkyEllipse':True,'coordinateContract':'engine X,H,-N','walkSurfaces':SUPPORT,'masksNative':POLYS,'offsets':{'west':0,'core':0,'front':6},'preservedGameplay':'arrival/core, old harbor and terminal/stairs remain100m; flight course coordinates unchanged.'})
 exact=[]
 for o in PARTS:
  o.data.calc_loop_triangles();bm=bmesh.new();bm.from_mesh(o.data);closed=not any(e.is_boundary for e in bm.edges);bm.free()
  if not closed:continue
  exact.append({'node':o.name,'kind':'terrain-rock'if o.get('H_terrain_rock')else'support-slab'if o.get('H_support_surface')else'architecture','verticesNative':[list(o.matrix_world@v.co)for v in o.data.vertices],'triangles':[list(t.vertices)for t in o.data.loop_triangles]})
 write(OUT/'exact-solid-meshes.json',{'replaceLegacyIsland':True,'coordinateContract':'native X,N,H; engine X,H,-N','meshes':exact})
 for im in bpy.data.images:
  if im.source=='FILE':_=im.pixels[0];im.pack()
 bpy.ops.outliner.orphans_purge(do_recursive=True);source=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));stage=OUT/'staging';stage.mkdir(exist_ok=True);assets=[]
 for key in['island','landmark']:
  merge(ROOTS[key],0 if key=='night'else 80);assets.append({'id':'sky-'+key+'-H-08','rootNode':ROOTS[key].name,**export(ROOTS[key],stage/('sky-'+key+'-H-08.glb'))})
 layout={'schemaVersion':1,'id':'sky-world-H-08','regionId':'sky','source':source.relative_to(ROOT).as_posix(),'sourceSha256':sha(source),'assets':assets,'nativeToGame':'(X,N,H)->(X,H,-N), already applied by export. No additional translation.','runtimePlacement':{'position':[0,0,0],'scale':[1,1,1]},'replaceLegacySkyEllipse':True,'floorSupport':str((OUT/'floor-support.json').relative_to(ROOT)).replace('\\','/'),'exactSolidMeshes':str((OUT/'exact-solid-meshes.json').relative_to(ROOT)).replace('\\','/'),'masksNative':POLYS,'oldSourceSHA256':protected,'sharedNodes':['H_ISLAND_SHARED','H_AIRCASTLE_SHARED'],'nightNodes':['H_ISLAND_NIGHT','WILD_SKY_NIGHT_ROOT'],'runtimeIntegrated':False,'sourceVisualReviewed':False,'userApproved':False,'remaining':['CPU new-mask gameplay regressions and shared collision helper','Near texture budget and far material-batched LOD','Actual source day/night far/ground/bridge views','Native runtime flight/standing/indoor entrances/LOD verification','User art acceptance']};write(OUT/'layout.json',layout);assert all(sha(ROOT/p)==h for p,h in protected.items());print('H08_AUTHORED',json.dumps(assets),flush=True)
main()
