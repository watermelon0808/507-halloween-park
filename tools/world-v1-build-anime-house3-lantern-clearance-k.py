"""Independent CPU-only lantern atrium fix; original region/source/world intact.

Blender --background --factory-startup --python this-file
No rendering is performed. Both new editable sources use compress=True.
"""
from pathlib import Path
import argparse,array,ast,copy,hashlib,importlib.util,json,math,struct,sys,time
import bpy,bmesh
from mathutils import Matrix,Vector
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/interior-fixes-k/anime-house3-01'
ROOM='anime-street-house-3';PREFIX='G_ROOM_'+ROOM+'_';ASSET='interior-anime-house3-k';START=time.monotonic()
read=lambda p:json.loads(Path(p).read_text(encoding='utf-8'))
write=lambda p,d:Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
worldfile=ROOT/'assets/world-v1/world.json';world=read(worldfile);baseSha=sha(worldfile);room=next(r for r in world['indoorGamesG']['rooms']if r['id']==ROOM)
assert room['levels']==13 and room['width']==26 and room['depth']==30 and room['yawNative']==0
oldAsset=world['interiors-g-anime'];original=ROOT/oldAsset['source'];assert sha(original)==oldAsset['sourceSha256']
assert not OUT.exists(),'Never overwrite a candidate; choose a new independent version'
OUT.mkdir(parents=True);(OUT/'legacy-anime').mkdir()
argv=sys.argv;sys.argv=[argv[0]]
spec=importlib.util.spec_from_file_location('k_geometry_helpers',ROOT/'tools/world-v1-build-spacious-bookshop-h2.py');M=importlib.util.module_from_spec(spec);spec.loader.exec_module(M);sys.argv=argv
tree=ast.parse((ROOT/'tools/world-v1-build-interiors-g.py').read_text(encoding='utf-8'))
exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name=='subtract_mesh_box'],type_ignores=[]),'existing UV-preserving aperture clipper','exec'),M.__dict__)
M.ROOM=ROOM;M.PREFIX=PREFIX;M.CENTER=tuple(room['centerNative']);M.YAW=0;M.OUT=OUT
B=Matrix.Translation(Vector(M.CENTER));HOLE=[.6,3.6,-.35,2.65];FLOOR=4.08

def own_source(o,ids):
 return any(o.name.startswith('G_ROOM_'+id+'_')or str(o.get('roomRoot','')).startswith('G_ROOM_'+id+'_')or o.get('gRoom')==id for id in ids)

def extract(ids,name):
 bpy.ops.wm.open_mainfile(filepath=str(original));bpy.context.preferences.filepaths.save_version=0
 keep={o for o in bpy.data.objects if own_source(o,ids)};assert keep
 for o in list(keep):
  p=o.parent
  while p:keep.add(p);p=p.parent
 for o in list(bpy.data.objects):
  if o not in keep:bpy.data.objects.remove(o,do_unlink=True)
 col=bpy.data.collections.new(name);bpy.context.scene.collection.children.link(col)
 for o in keep:
  for old in list(o.users_collection):old.objects.unlink(o)
  col.objects.link(o)
 bpy.data.orphans_purge(do_recursive=True)
 return col,list(keep)

def object_hash(o):
 h=hashlib.sha256();m=o.data
 for collection,field,n,kind in [(m.vertices,'co',len(m.vertices)*3,'f'),(m.loops,'vertex_index',len(m.loops),'i'),(m.polygons,'loop_start',len(m.polygons),'i'),(m.polygons,'loop_total',len(m.polygons),'i'),(m.polygons,'material_index',len(m.polygons),'i')]:
  a=array.array(kind,[0])*n;collection.foreach_get(field,a);h.update(a.tobytes())
 for layer in m.uv_layers:
  a=array.array('f',[0])*(len(layer.data)*2);layer.data.foreach_get('uv',a);h.update(layer.name.encode());h.update(a.tobytes())
 h.update(repr([v for row in o.matrix_world for v in row]).encode());h.update(repr([m.name if m else None for m in o.data.materials]).encode());return h.hexdigest()

def bbox(o):return M.bounds([o.matrix_world@Vector(v)for v in o.bound_box])
def overlaps(a,b):return all(a['min'+x]<b['max'+x]and a['max'+x]>b['min'+x]for x in 'XNH')
def in_room(b):
 cx,cn,ch=M.CENTER
 return cx-room['width']/2-.1<(b['minX']+b['maxX'])/2<cx+room['width']/2+.1 and -cn-room['depth']/2-.1<(b['minZ']+b['maxZ'])/2<-cn+room['depth']/2+.1 and ch-.25<(b['minY']+b['maxY'])/2<ch+room['height']+.5

# All G physics lives in the common furnishing registration, not the anime pack.
physical=world['interiors-g-common'];oldColliders=[c for c in physical['colliders']if c['id'].startswith('g-room:'+ROOM+':')or c['id'].startswith('w1:interiors-g:')and in_room(c['gameBounds'])]
oldSurfaces=[]
for s in physical['walkSurfaces']:
 points=s.get('gameVertices')or ([[s['nativeFoot'][0],s['nativeFoot'][2],-s['nativeFoot'][1]]]if s.get('nativeFoot')else[])
 if not points:continue
 b={side+axis:fn(p[i]for p in points)for i,axis in enumerate(['X','Y','Z'])for side,fn in [('min',min),('max',max)]}
 if in_room(b):oldSurfaces.append(s)
assert len(oldColliders)==34 and len(oldSurfaces)==385,(len(oldColliders),len(oldSurfaces))
write(OUT/'base-context.json',{'worldBuild':world['build'],'worldSha256':baseSha,'room':room,'artRoom':next(r for r in world['indoorGamesG']['art']['rooms']if r['id']==ROOM),'originalFurnishingLayout':oldAsset,'originalSource':oldAsset['source'],'originalSourceSha256':oldAsset['sourceSha256'],'oldColliderRecords':oldColliders,'oldWalkSurfaceRecords':oldSurfaces,'physicsRegistrationAsset':'interiors-g-common','regionShellUnchanged':{'source':next(r for r in world['regions']if r['id']=='anime').get('source'),'runtime':world['assets'][next(i for i,a in enumerate(world['assets'])if a['id']=='anime')]['url']}})

# A matching editable regional derivative accompanies the byte-preserved GLB.
remaining={r['id']for r in world['indoorGamesG']['rooms']if r['regionId']=='anime'and r['id']!=ROOM}
col,objects=extract(remaining,'K_REMAINING_ANIME_INTERIORS_EDITABLE');legacySource=OUT/'legacy-anime/editable.blend'
bpy.ops.wm.save_as_mainfile(filepath=str(legacySource),compress=True)
print('K_LEGACY_EDITABLE',legacySource.stat().st_size,flush=True)

col,objects=extract({ROOM},'K_ANIME_HOUSE3_LANTERN_CLEARANCE_EDITABLE')
roots={o.name:o for o in objects if o.type=='EMPTY'and o.name.startswith(PREFIX)}
assert all(PREFIX+s in roots for s in ['STATIC','STAIRS','RESULT','CARRY_TEMPLATE','ITEM_0','ITEM_1','ITEM_2','GUIDANCE'])
before={o.name:object_hash(o)for o in objects if o.type=='MESH'}
cut={'center':[M.CENTER[0]+2.1,M.CENTER[1]+1.15,M.CENTER[2]+FLOOR-.08],'size':[3.0,3.0,.6],'yaw':0}
q={'minX':M.CENTER[0]+HOLE[0],'maxX':M.CENTER[0]+HOLE[1],'minN':M.CENTER[1]+HOLE[2],'maxN':M.CENTER[1]+HOLE[3],'minH':M.CENTER[2]+FLOOR-.3,'maxH':M.CENTER[2]+FLOOR+.3}
floorMeshes=[o for o in objects if o.type=='MESH'and o.get('roomRoot')==PREFIX+'STAIRS'and o.name.startswith('G upper storey floor around real stair opening')and overlaps(bbox(o),q)]
assert len(floorMeshes)==1,[o.name for o in floorMeshes]
floor=floorMeshes[0];oldFloorBounds=bbox(floor);M.subtract_mesh_box(floor,cut)

k=M.Shop.__new__(M.Shop);k.id=ASSET;k.out=OUT;k.origin=Vector();k.frames=[B];k.col=col;k.active=col;k.library=None;k.objects=[o for o in objects if o.type=='MESH'];k.roots=roots;k.root=roots[PREFIX+'STAIRS'];k.solids=[];k.surfaces=[]
k.mat={key:bpy.data.materials['E2_'+key]for key in ['iron','bronze','wood','wood_dark']}
for name in ['STATIC','STAIRS']:roots[PREFIX+name]['runtime_no_batch']=True
newGuardNames=[]
for axis,fixed,start,end in [('X',HOLE[0],HOLE[2],HOLE[3]),('X',HOLE[1],HOLE[2],HOLE[3]),('N',HOLE[2],HOLE[0],HOLE[1]),('N',HOLE[3],HOLE[0],HOLE[1])]:
 name='K lantern atrium '+axis+' '+str(fixed);point=lambda a,h:(fixed,a,h)if axis=='X'else(a,fixed,h)
 width=end-start;middle=(start+end)/2
 # Full structural edge returns close the newly clipped slab thickness.
 k.box(name+' returned cut-floor edge',point(middle,FLOOR-.09),(.09,width+.09,.18)if axis=='X'else(width+.09,.09,.18),'wood_dark',.012)
 for h in [.13,.65,1.10]:k.tube(name+' continuous safe rail',[point(start,FLOOR+h),point(end,FLOOR+h)],.045 if h==1.10 else .025,'bronze',8)
 count=math.ceil(width/.18)
 for i in range(count+1):k.tube(name+' real upright guard baluster',[point(start+width*i/count,FLOOR+.05),point(start+width*i/count,FLOOR+1.10)],.022,'iron',7)
 b=M.bounds([k.point(point(a,h))for a in [start,end]for h in [FLOOR,FLOOR+1.10]])
 for ax in ['X','N']:
  if b['max'+ax]-b['min'+ax]<.1:b['min'+ax]-=.05;b['max'+ax]+=.05
 k.solids.append({'id':'k:anime-house3:guard:'+axis+':'+str(fixed),'nativeBounds':b,'gameBounds':M.gamebounds(b),'sourceRoot':PREFIX+'STAIRS','kind':'authored-guard-rail-body'})
newObjects=[o for o in k.objects if o.name not in before];newGuardNames=[o.name for o in newObjects]
after={o.name:object_hash(o)for o in objects if o.type=='MESH'}
assert all(after[name]==value for name,value in before.items()if name!=floor.name),'Unrelated room geometry/UV/material/transform changed'
newSurfaces=copy.deepcopy(oldSurfaces);firstFloor=[]
for s in oldSurfaces:
 v=s.get('nativeVertices',[])
 if not v or s['id']!='G upper storey floor around real stair opening':continue
 b=M.bounds([Vector(p)for p in v]);surfaceBox={**b,'minH':b['minH']-.01,'maxH':b['maxH']+.01}
 if overlaps(surfaceBox,q):firstFloor.append(s)
assert len(firstFloor)==1
oldSurface=firstFloor[0];newSurfaces.remove(oldSurface);bound=M.bounds([Vector(p)for p in oldSurface['nativeVertices']]);x0,x1,n0,n1=[M.CENTER[0]+HOLE[0],M.CENTER[0]+HOLE[1],M.CENTER[1]+HOLE[2],M.CENTER[1]+HOLE[3]];h=bound['minH']
for name,a,b,c,d in [('west',bound['minX'],x0,bound['minN'],bound['maxN']),('east',x1,bound['maxX'],bound['minN'],bound['maxN']),('front',x0,x1,bound['minN'],n0),('rear',x0,x1,n1,bound['maxN'])]:
 vertices=[[a,c,h],[b,c,h],[b,d,h],[a,d,h]];newSurfaces.append({'id':'k:anime-house3:first-upper-floor:'+name,'kind':'walkable-polygon','nativeVertices':vertices,'gameVertices':[[p[0],p[2],-p[1]]for p in vertices],'sourceRoot':PREFIX+'STAIRS'})

for image in bpy.data.images:
 if image.source=='FILE'and image.has_data:image.pack()
source=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source),compress=True)
runtimeObjects=[o for o in k.objects if not o.get('gRuntimeExclude')]
M.runtime_textures([o for o in runtimeObjects if not o.get('gRuntimeOnly')],OUT/'runtime-textures');runtime=OUT/(ASSET+'-runtime.glb');M.export_batch(runtimeObjects,k.roots,k.col,runtime,lambda o:o['roomRoot'])
raw=runtime.read_bytes();g=json.loads(raw[20:20+int.from_bytes(raw[12:16],'little')]);newRoom=copy.deepcopy(room);newRoom['interiorAssetId']=ASSET;newRoom['lanternReleaseAperture']={'nativeBounds':q,'clearWidthDepth':[3,3],'firstFloorTopNativeH':M.CENTER[2]+FLOOR,'guardHeight':1.10,'originalPropScaleRetained':True,'outputAndNpcUnmoved':True}
layout={'schemaVersion':1,'id':ASSET,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':sha(source),'sourceCompressed':True,'sourceCompressionArgument':True,'runtime':runtime.relative_to(ROOT).as_posix(),'runtimeSha256':sha(runtime),'room':newRoom,'rooms':[newRoom],'sharedNodes':[PREFIX+s for s in ['STATIC','STAIRS']],'dayNodes':[],'nightNodes':[],'animations':[{'node':name}for name in roots if name not in [PREFIX+'STATIC',PREFIX+'STAIRS']],'colliders':copy.deepcopy(oldColliders)+k.solids,'walkSurfaces':newSurfaces,'lightMarkers':[],'sourceObjects':len(k.objects),'runtimeObjects':len(runtimeObjects),'runtimeGlyphPolicy':'Retain editable source high-resolution glyphs, exclude gRuntimeExclude from delivery, and never reencode gRuntimeOnly atlas images','triangles':sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes']for p in m['primitives']),'meshes':len(g['meshes']),'userApproved':False,'runtimeIntegrated':False,'rendered':[],'status':'Independent Blender-authored atrium and guards; CPU, source view and native gameplay acceptance pending','regionShellEdited':False,'sourceCredits':copy.deepcopy(oldAsset.get('sourceCredits',[])),'changeScope':{'modifiedOriginalMesh':floor.name,'oldFloorBoundsNative':oldFloorBounds,'cut':cut,'newGuardAndEdgeObjects':newGuardNames,'allOtherOriginalRoomMeshUvMaterialsTransformsExact':True,'physicalSurfaceReplacementBefore':oldSurface,'physicalSurfaceReplacementAfter':[s for s in newSurfaces if s['id'].startswith('k:anime-house3:')],'originalRouteFixturesNpcAndPropScaleRetained':True},'legacyOriginalSource':oldAsset['source'],'legacyOriginalSourceSha256':oldAsset['sourceSha256']}
write(OUT/'layout.json',layout)

# Remove this room's exact node subtrees from the original raw GLB. All original
# buffers, meshes, vertex attributes, material/image/sampler arrays are retained.
oldRuntime=ROOT/'assets/world-v1/interiors-g-anime.glb';raw=oldRuntime.read_bytes();jsSize=int.from_bytes(raw[12:16],'little');old=json.loads(raw[20:20+jsSize]);binary=raw[28+jsSize:];assert not old.get('animations')and not old.get('skins')
derived=copy.deepcopy(old);remove={i for i,n in enumerate(old['nodes'])if n.get('name','').startswith(PREFIX)};queue=list(remove)
while queue:
 for child in old['nodes'][queue.pop()].get('children',[]):
  if child not in remove:remove.add(child);queue.append(child)
assert len(remove)>10
remap={i:j for j,i in enumerate(i for i in range(len(old['nodes']))if i not in remove)};nodes=[]
for i,n in enumerate(derived['nodes']):
 if i in remove:continue
 if 'children'in n:n['children']=[remap[c]for c in n['children']if c in remap]
 nodes.append(n)
derived['nodes']=nodes
for scene in derived['scenes']:scene['nodes']=[remap[n]for n in scene['nodes']if n in remap]
for key in ['meshes','accessors','bufferViews','materials','images','textures','samplers','animations','skins','asset','extensionsUsed','extensionsRequired']:assert derived.get(key)==old.get(key),key
for i,n in enumerate(old['nodes']):
 if i in remove:continue
 expected=copy.deepcopy(n)
 if 'children'in expected:expected['children']=[remap[c]for c in expected['children']if c in remap]
 assert derived['nodes'][remap[i]]==expected
js=json.dumps(derived,ensure_ascii=False,separators=(',',':')).encode();js+=b' '*((-len(js))%4)
candidate=struct.pack('<III',0x46546c67,2,12+8+len(js)+8+len(binary))+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(binary),0x004e4942)+binary
legacyRuntime=OUT/'legacy-anime/interiors-g-anime-preserved-without-house3.glb';legacyRuntime.write_bytes(candidate)
legacyLayout=copy.deepcopy(oldAsset);legacyLayout.update(source=legacySource.relative_to(ROOT).as_posix(),sourceSha256=sha(legacySource),sourceCompressed=True,runtime=legacyRuntime.relative_to(ROOT).as_posix(),runtimeSha256=sha(legacyRuntime),rooms=[r for r in oldAsset['rooms']if r['id']!=ROOM],status='Only anime house3 node subtrees removed; all remaining runtime geometry/UV/materials/images/samplers byte-exact')
reachable=set();queue=list(derived['scenes'][derived.get('scene',0)]['nodes'])
while queue:
 i=queue.pop()
 if i in reachable:continue
 reachable.add(i);queue+=derived['nodes'][i].get('children',[])
meshNodes=[derived['nodes'][i]for i in reachable if 'mesh'in derived['nodes'][i]]
reachableTriangles=0
for node in meshNodes:
 attrs=node.get('extensions',{}).get('EXT_mesh_gpu_instancing',{}).get('attributes',{});instances=derived['accessors'][next(iter(attrs.values()))]['count']if attrs else 1
 reachableTriangles+=instances*sum(derived['accessors'][p['indices']]['count']//3 for p in derived['meshes'][node['mesh']]['primitives'])
legacyLayout.update(triangles=reachableTriangles,meshes=len(meshNodes),reachableNodes=len(reachable),reachableMeshNodes=len(meshNodes),geometryBudgetCountsReachableOnly=True,unreferencedOriginalMeshesAndBuffersRetained=True)
layout['legacyReplacementRuntimeStats']={'triangles':reachableTriangles,'reachableNodes':len(reachable),'reachableMeshNodes':len(meshNodes),'countsReachableOnly':True};write(OUT/'layout.json',layout)
for key in ['sharedNodes','animations']:
 if key in legacyLayout:legacyLayout[key]=[n for n in legacyLayout[key]if not(str(n.get('node','')if isinstance(n,dict)else n).startswith(PREFIX))]
write(OUT/'legacy-anime/layout.json',legacyLayout)
conservation={'schemaVersion':1,'passed':True,'originalRuntime':oldRuntime.relative_to(ROOT).as_posix(),'originalRuntimeSha256':sha(oldRuntime),'runtime':legacyLayout['runtime'],'runtimeSha256':legacyLayout['runtimeSha256'],'removedNodeIndices':sorted(remove),'removedNodeNames':[old['nodes'][i].get('name')for i in sorted(remove)],'survivingNodeIndexRemap':remap,'originalBinarySha256':hashlib.sha256(binary).hexdigest(),'deliveredBinarySha256':hashlib.sha256(candidate[-len(binary):]).hexdigest(),'allOriginalBinaryBytesExact':True,'allOriginalMeshesAttributesIndicesUvsMaterialsTexturesSamplersExact':True,'allSurvivingNodesTransformsExtrasAndSemanticHierarchyExact':True,'noAnimationsOrSkinsInOriginalRegionalFurnishingPack':True,'oldSourceUnchanged':sha(original)==oldAsset['sourceSha256'],'editableSourcesCompressed':True}
write(OUT/'legacy-conservation.json',conservation)
patch={'schemaVersion':1,'id':'anime-house3-lantern-clearance-k','baseWorldBuild':world['build'],'baseWorldSha256ForProvenanceOnly':baseSha,'status':'Independent source/runtime/physics candidate; default CPU checking only, no world mutation','worldWritten':False,'newAsset':layout,'roomBeforeRecord':room,'artRoomBeforeRecord':next(r for r in world['indoorGamesG']['art']['rooms']if r['id']==ROOM),'roomReplacement':newRoom,'physicsRegistrationAsset':'interiors-g-common','removeColliderRecords':[{'sourceAsset':'interiors-g-common','record':c}for c in oldColliders],'removeWalkSurfaceRecords':[{'sourceAsset':'interiors-g-common','record':s}for s in oldSurfaces],'physicsRemovalPolicy':'Exact full records and spatial ownership; reused generic stair IDs are never globally removed','legacyAssetReplacement':{'assetId':'interiors-g-anime','before':oldAsset,'layout':legacyLayout,'layoutPath':(OUT/'legacy-anime/layout.json').relative_to(ROOT).as_posix()},'legacyConservationReport':(OUT/'legacy-conservation.json').relative_to(ROOT).as_posix(),'preserve':['all unrelated G rooms and their shared common physics','anime region shell/source/asset','13-storey original stair routes and full-size lantern','NPC bindings and routes','all source fixtures and game ITEM/RESULT/CARRY_TEMPLATE/GUIDANCE roots'],'sourcePreconditions':[{'path':oldAsset['source'],'sha256':oldAsset['sourceSha256']},{'path':oldRuntime.relative_to(ROOT).as_posix(),'sha256':sha(oldRuntime)}],'userApproved':False,'nativeAcceptancePending':True}
write(OUT/'migration-patch.json',patch)
print('K_ANIME_HOUSE3_AUTHORED',json.dumps({'seconds':time.monotonic()-START,'sourceBytes':source.stat().st_size,'legacySourceBytes':legacySource.stat().st_size,'runtimeBytes':runtime.stat().st_size,'triangles':layout['triangles'],'colliders':len(layout['colliders']),'surfaces':len(newSurfaces),'removedLegacyNodes':len(remove),'worldWritten':False}),flush=True)
