"""Add the G upper-room access links to the authored source without rebuilding it."""
from pathlib import Path
import bpy,sys,json,copy,math,importlib.util
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1];argv=sys.argv;sys.argv=[argv[0]]
spec=importlib.util.spec_from_file_location('g_author',ROOT/'tools/world-v1-build-interiors-g.py');G=importlib.util.module_from_spec(spec);spec.loader.exec_module(G);sys.argv=argv
OUT=G.OUT;l=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));assert G.sha(ROOT/l['source'])==l['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/l['source']));bpy.context.preferences.filepaths.save_version=0
k=G.Kit.__new__(G.Kit);k.id='interiors-g';k.out=OUT;k.origin=Vector((0,0,0));k.frames=[Matrix.Identity(4)];k.col=bpy.data.collections.get('G_WALK_IN_ROOM_FURNISHINGS_EDITABLE');k.active=k.col;k.library=None;k.objects=[o for o in list(bpy.data.objects)if o.type=='MESH'and o.get('roomRoot')];k.roots={o.name:o for o in bpy.data.objects if o.type=='EMPTY'and o.name.startswith('G_ROOM_')};k.solids=l['colliders'];k.surfaces=l['walkSurfaces'];k.markers=[];k.lights=[];k.features=[];k.paths=[];k.root=None;k.current_room=None;k.mat=G.C.make_materials(prefer_baked=True)
for key,color in[('wind',(.31,.51,.69)),('pearl',(.14,.55,.57)),('ember',(.72,.23,.055)),('leaf',(.27,.52,.23)),('arcane',(.48,.27,.70)),('tea',(.82,.45,.18)),('seal',(.63,.20,.39))]:k.mat[key]=G.C.pbr('INTERIOR_'+key.upper()+'_GLOW',color,.45,emission=.7)
for key,color in[('g_blue',(.16,.34,.60)),('g_coral',(.12,.48,.49)),('g_ember',(.59,.17,.045)),('g_moss',(.13,.33,.14)),('g_purple',(.31,.15,.50)),('g_red',(.48,.09,.085)),('g_ink',(.13,.12,.23))]:k.mat[key]=G.C.pbr('G_ROOM_'+key,color,.54)
for n,o in k.roots.items():o['runtime_no_batch']=not(n.endswith('_STATIC')or n.endswith('_STAIRS'))
rooms=l['rooms']
if not any(r['id']=='lake-cafe-room'for r in rooms):
 r={'id':'lake-cafe-room','regionId':'common','assetId':'lake-life-g','name':'湖岸暖灯餐厅','kind':'recipe','centerNative':[-172,302,8],'room':{'x':-172,'y':8.08,'z':-302},'console':{'x':-172,'y':8.08,'z':-303.6},'width':14,'depth':12,'height':5,'yawNative':0,'npcCastId':'mama-coco','roomFunction':'湖岸暖灯餐厅：月莓薄荷星糖配料、交替搅拌与适时出炉','available':False,'existingStructure':True,'externalStructure':True,'userApproved':False,'routeNative':[[-172,293,8.08],[-172,297,8.08],[-172,301,8.08]]};G.furnish(k,r);rooms.append(r)
sky=next(r for r in rooms if r['id']=='sky-observatory');k.current_room=sky
if 'G_ROOM_sky-observatory_EXTERNAL_ACCESS'not in k.roots:
 k.pivot('EXTERNAL_ACCESS',(0,0,0));center=Vector((-14,807,100));radius=8.6;count=64;route=[]
 for i in range(count):
  a=-math.pi/2+i/count*math.tau;z=(i+1)/count*8;p=center+Vector((radius*math.cos(a),radius*math.sin(a),z));
  with k.frame(p,a):k.deck('Observatory real helical public tread',(0,0,0),1.9,.90,'bronze',.18)
  route.append(list(p))
 # Last tread returns to the starting azimuth, then bridges into the open drum.
 end=center+Vector((0,-radius,8));k.deck('Observatory supported final landing',end,2.1,1.5,'bronze',.22);k.deck('Observatory actual radial entrance bridge',(-14,800.25,108),2.1,4.2,'bronze',.22)
 for j in range(count):
  a=-math.pi/2+j/count*math.tau;p=center+Vector(((radius+1)*math.cos(a),(radius+1)*math.sin(a),(j+1)/count*8));k.tube('Observatory outer continuous handrail',[p+Vector((0,0,1.05)),center+Vector(((radius+1)*math.cos(a+math.tau/count),(radius+1)*math.sin(a+math.tau/count),(j+2)/count*8+1.05))],.035,'bronze',6)
 # Original lathe floor had no walk surface. This is the actual open drum floor.
 points=[Vector((-14+6.7*math.cos(i/48*math.tau),807+6.7*math.sin(i/48*math.tau),108.35))for i in range(48)];k.surfaces.append({'id':'g-observatory-actual-circular-gallery','kind':'walkable-polygon','nativeVertices':[list(p)for p in points],'gameVertices':[[p.x,p.z,-p.y]for p in points]})
 sky['accessRouteNative']=[[-14,796.8,100]]+route+[list(end),[-14,800.5,108],[-14,802,108.35],[-14,805.7,108.35]];sky['room']['y']=108.35;sky['console']['y']=108.35
for roomid,base,target,nbridge,door_n,door_x in[('ancient-theatre-upper',0,15.2,-15,-11.05,-8),('ancient-theatre-crown',15.2,27.4,-15,-7.15,-4)]:
 r=next(r for r in rooms if r['id']==roomid);k.current_room=r
 if 'G_ROOM_'+roomid+'_EXTERNAL_ACCESS'in k.roots:continue
 # Access is authored in the landmark's original ground frame; outside its eaves.
 ground=[414,392,6];yaw=-math.pi/2;rr={**r,'centerNative':ground,'yawNative':yaw};width=2.2;length=9.0;rise=target-base;steps=math.ceil(rise/2/.16);pts=[]
 with k.frame(ground,yaw):
  k.pivot('EXTERNAL_ACCESS',(0,0,0))
  k.stairs('Theatre actual first returning flight',(-28,-18,base),width,length,rise/2,steps,'wood_dark');k.deck('Theatre actual switchback landing',(-26.9,-7.9,base+rise/2),4.4,2.2,'wood',.22)
  with k.frame((-25.8,-9,base+rise/2),math.pi):k.stairs('Theatre actual second returning flight',(0,0,0),width,length,rise/2,steps,'wood_dark')
  k.deck('Theatre supported upper landing',(-25.8,-18.5,target),2.2,2.2,'wood',.22)
  k.deck('Theatre upper access side gallery',(-25.8,(nbridge-18.5)/2,target),2.2,18.5+nbridge,'wood',.22)
  k.deck('Theatre doorway approach bridge',((-25.8+door_x)/2,nbridge,target),25.8+door_x,2.2,'wood',.22)
  k.deck('Theatre real doorway threshold bridge',(door_x,(nbridge+door_n+1)/2,target),2.2,door_n+1-nbridge,'wood',.22)
  for x in[-29.1,-24.7]:
   for n,z in[(-18,base),(-13.5,base+rise*.25),(-9,base+rise*.5)]:k.tube('Theatre stair real upright baluster',[(x,n,z),(x,n,z+1.05)],.045,'wood_dark',7)
  k.tube('Theatre balcony safety rail',[(door_x,nbridge-1.05,target+1.05),(-26.85,nbridge-1.05,target+1.05),(-26.85,-18.5,target+1.05)],.055,'bronze',8)
  for j in range(steps+1):pts.append(list(G.rp(rr,(-28,-18+j/steps*length,base+j/steps*rise/2))))
  pts.append(list(G.rp(rr,(-25.8,-9,base+rise/2))))
  for j in range(1,steps+1):pts.append(list(G.rp(rr,(-25.8,-9-j/steps*length,base+rise/2+j/steps*rise/2))))
  pts +=[list(G.rp(rr,(-25.8,-18.5,target))),list(G.rp(rr,(-25.8,nbridge,target))),list(G.rp(rr,(door_x,nbridge,target))),list(G.rp(rr,(door_x,door_n+1,target)))]
 r['accessRouteNative']=pts;r['upperDoorCut']={'centerLocal':[door_x,door_n,1.65],'size':[2.4,1.3,3.2]};r['routeNative']=[pts[-2],pts[-1],list(G.rp(r,(door_x,door_n+1,0))),list(G.rp(r,(0,0,0)))]

# Commit a new source revision and separate regional runtime packs. The original
# first G source and all F sources remain intact as prior reviewed derivatives.
source=OUT/'walk-in-access-g.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));l['source']=source.relative_to(ROOT).as_posix();l['sourceSha256']=G.sha(source);l['rooms']=rooms;l['colliders']=k.solids;l['walkSurfaces']=k.surfaces;l['classification']['newEnclosedOrOpenHallBuildings']=38;l['sourceObjects']=len(k.objects);G.runtime_textures(k.objects,OUT/'runtime-textures');packs=[]
for region in dict.fromkeys(r['regionId']for r in rooms):
 selected={r['id']for r in rooms if r['regionId']==region};objects=[o for o in k.objects if any(o.get('roomRoot','').startswith('G_ROOM_'+id+'_')for id in selected)];roots={n:o for n,o in k.roots.items()if any(n.startswith('G_ROOM_'+id+'_')for id in selected)}
 dest=OUT/'staging'/('interiors-g-'+region+'.glb');G.export_batch(objects,roots,k.col,dest,lambda o:o['roomRoot']);raw=dest.read_bytes();d=json.loads(raw[20:20+int.from_bytes(raw[12:16],'little')]);packs.append({'id':'interiors-g-'+region,'regionId':region,'runtime':dest.relative_to(ROOT).as_posix(),'runtimeSha256':G.sha(dest),'rooms':sorted(selected),'bytes':len(raw),'triangles':sum(d['accessors'][p['indices']]['count']//3 for m in d['meshes']for p in m['primitives']),'meshes':len(d['meshes'])});print('G_REGION_EXPORTED',region,len(selected),len(raw),flush=True)
l['packs']=packs;l['assetIds']={p['regionId']:p['id']for p in packs};l['sharedNodes']=[n for n in k.roots if n.endswith('_STATIC')or n.endswith('_STAIRS')or n.endswith('_EXTERNAL_ACCESS')];l['animations']=[{'node':n}for n in k.roots if n not in l['sharedNodes']];l['triangles']=sum(p['triangles']for p in packs);l['meshes']=sum(p['meshes']for p in packs);l['status']='G independent source, regional lazy-load exports and full walk-in access authored; physical/source renders pending';G.write(OUT/'layout.json',l);G.write(OUT/'staging/layout.json',l)
