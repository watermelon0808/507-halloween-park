"""Fit unchanged photo props using measured source surface/sole anchors."""
from pathlib import Path
import argparse, bpy, hashlib, json, math, sys
import numpy as np
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/user-photo'
parser=argparse.ArgumentParser();parser.add_argument('--probe',action='store_true');args=parser.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
manifest=json.loads((OUT/'manifest.json').read_text(encoding='utf-8'))
bpy.ops.wm.read_factory_settings(use_empty=True)
objects={}
def native(game):return Vector((game[0],-game[2],game[1]))
def game(point):return [float(point.x),float(point.z),float(-point.y)]
def sha(path):
 with Path(path).open('rb')as stream:return hashlib.file_digest(stream,'sha256').hexdigest()
for model in manifest['models']:
 before=set(bpy.data.objects);source=ROOT/model['source'];assert sha(source)==model['sha256'];bpy.ops.import_scene.gltf(filepath=str(source));objects[model['id']]=[o for o in bpy.data.objects if o not in before and o.type=='MESH']
bpy.context.view_layer.update()
def cast_surface(identifier,origin,direction):
 hits=[]
 for obj in objects[identifier]:
  inverse=obj.matrix_world.inverted();point=inverse@native(origin);ray=(inverse.to_3x3()@native(direction)).normalized()
  hit,location,normal,face=obj.ray_cast(point,ray,distance=4)
  if hit:
   world=obj.matrix_world@location;world_normal=(inverse.transposed().to_3x3()@normal).normalized()
   hits.append({'game':game(world),'normalGame':game(world_normal),'face':face,'mesh':obj.name,'distance':(world-native(origin)).length})
 return min(hits,key=lambda p:p['distance'])if hits else None

feet=[]
for obj in objects['figure']:
 coordinates=np.empty(len(obj.data.vertices)*3,dtype=np.float32);obj.data.vertices.foreach_get('co',coordinates);coordinates=coordinates.reshape((-1,3));matrix=np.array(obj.matrix_world);world=coordinates@matrix[:3,:3].T+matrix[:3,3];points=world[:,[0,2,1]]*np.array([1,1,-1])
 for sign in[-1,1]:
  candidates=np.flatnonzero(points[:,0]*sign>0);index=int(candidates[np.argmin(points[candidates,1])]);feet.append({'side':'left'if sign<0 else'right','vertex':index,'game':points[index].tolist(),'mesh':obj.name})
hips=[]
for x in[-.10,-.05,0,.05,.10]:
 for z in[-.20,-.18,-.16,-.12,-.08]:
  hit=cast_surface('figure',[x,.20,z],[0,1,0])
  if hit and .25<hit['game'][1]<.65:hips.append(hit)
seats=[]
for x in[-.27,-.23,-.19]:
 for z in[0,.05,.10,.15,.18,.20,.23,.26]:
  hit=cast_surface('sofa',[x,1,z],[0,-1,0])
  if hit:seats.append(hit)
probes={'scope':'Exact original mesh vertices and CPU ray intersections; no geometry modified','feet':feet,'hipsUnderside':hips,'leftCushionTop':seats}
(OUT/'anchor-probes.json').write_text(json.dumps(probes,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('USER_PHOTO_ANCHOR_PROBES '+json.dumps(probes),flush=True)
if args.probe:sys.exit(0)

# Contact comes from the original underside and cushion, not their broad boxes.
hip=cast_surface('figure',[0,.20,-.18],[0,1,0])
seat=cast_surface('sofa',[-.23,1,.23],[0,-1,0])
right_seat=cast_surface('sofa',[.23,1,.12],[0,-1,0])
assert hip and seat and right_seat
data={m['id']:m for m in manifest['models']}
ground=4.0;shoe_clearance=.005
sofa_scale=2.1/data['sofa']['gameBoundsYUp']['dimensions'][0]
figure_scale=(seat['game'][1]*sofa_scale-shoe_clearance)/hip['game'][1]
sofa_position=[-25,ground,-219]
figure_position=[sofa_position[0]+seat['game'][0]*sofa_scale-hip['game'][0]*figure_scale,ground+shoe_clearance,sofa_position[2]+seat['game'][2]*sofa_scale-hip['game'][2]*figure_scale]
def placed(point,position,scale):return [position[i]+point[i]*scale for i in range(3)]
seat_world=placed(seat['game'],sofa_position,sofa_scale);hip_world=placed(hip['game'],figure_position,figure_scale)
assert max(abs(a-b)for a,b in zip(seat_world,hip_world))<1e-7
assert 1.2<=data['figure']['gameBoundsYUp']['dimensions'][1]*figure_scale<=1.4
placements=[];colliders=[]
for identifier,position,scale in [('sofa',sofa_position,sofa_scale),('figure',figure_position,figure_scale)]:
    model=data[identifier];bounds=model['gameBoundsYUp'];lo=placed(bounds['min'],position,scale);hi=placed(bounds['max'],position,scale)
    box={'minX':lo[0],'maxX':hi[0],'minY':lo[1],'maxY':hi[1],'minZ':lo[2],'maxZ':hi[2]}
    placements.append({'id':'user-photo-'+identifier,'role':'static seated photo figure'if identifier=='figure'else'two-seat leather photo sofa','runtime':model['runtime'],'source':model['source'],'sha256':model['sha256'],'positionGame':position,'rotationY':0,'uniformScale':scale,'sourceBottomCenterGame':model['bottomCenterYUp'],'sourceForwardGame':[0,0,1],'boundsGame':box,'dimensionsMetres':[bounds['dimensions'][i]*scale for i in range(3)],'animations':False,'geometryOrMaterialModified':False})
    colliders.append({'id':'user-photo:'+identifier+':solid','gameBounds':box,'kind':'static photo prop outer AABB','sourceAsset':'user-photo-'+identifier,'note':'Measured original geometry outer bounds; seated figure overlaps its supporting sofa intentionally.'})
    root=bpy.data.objects.new('PHOTO_PLACEMENT_'+identifier,None);bpy.context.scene.collection.objects.link(root);root.location=native(position);root.scale=(scale,)*3
    for obj in objects[identifier]:
        original=obj.matrix_world.copy();obj.parent=root;obj.matrix_parent_inverse.identity();obj.matrix_basis=original

layout={'schemaVersion':1,'id':'user-photo','status':'Measured static arrangement; in-game surface and visual review pending','coordinates':'Three.js/glTF X,Y-up,Z; preserve original mesh bytes and use only parent uniform scale + translation. Both source fronts point +Z.','generatorAttributionPreserved':'Tripo in both source and runtime GLB asset metadata','sourceHashes':{m['id']:m['sha256']for m in manifest['models']},'placements':placements,'colliders':colliders,'groundY':ground,'groundValidationPending':True,'groundAdaptation':'If sampled ground differs from 4.0, translate BOTH placements and colliders by the same Y delta; never move the figure independently of its cushion.','contact':{'figureUndersideSource':hip,'sofaLeftCushionSource':seat,'figureFootSolesSource':feet,'commonWorldContact':seat_world,'hipToCushionResidualMetres':max(abs(a-b)for a,b in zip(seat_world,hip_world)),'minimumShoeClearanceMetres':shoe_clearance,'rightCushionWorld':placed(right_seat['game'],sofa_position,sofa_scale)},'arrivalGame':[-25,4,-212],'photoFocusGame':[-25.2,4.75,-219],'streaming':{'bootPreload':False,'loadDistanceMetres':75,'releaseDistanceMetres':130,'loadOnMapSelection':True,'note':'Spawn is more than 130m away; keep original near-photo quality without making both large models part of first entry.'},'userArtApproved':False,'newStageOrPlatform':False,'rigOrPoseDeformation':False}
content=json.dumps(layout,ensure_ascii=False,indent=2)+'\n';(OUT/'layout.json').write_text(content,encoding='utf-8');runtime_dir=ROOT/'assets/world-v1/user-photo';runtime_dir.mkdir(exist_ok=True);(runtime_dir/'layout.json').write_text(content,encoding='utf-8')
identification={'figure':{'description':'Static seated human figure, black cap, blue camouflage jacket and black trousers; hands raised beside the face, knees bent.','pose':'seated, preserved','sourceForwardGame':[0,0,1],'basis':'Original-source CPU front/back/side renders and exact source surface rays. No real-person identity inferred.'},'sofa':{'description':'Brown two-seat tufted leather sofa with rolled arms.','sourceForwardGame':[0,0,1]},'sourceGeometryAndAttributionPreserved':True}
(OUT/'identification.json').write_text(json.dumps(identification,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=8;scene.cycles.use_denoising=False;scene.render.threads_mode='FIXED';scene.render.threads=2;scene.render.resolution_x=900;scene.render.resolution_y=700;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG'
scene.world=bpy.data.worlds.new('Photo assembly neutral review');scene.world.use_nodes=True;bg=scene.world.node_tree.nodes.get('Background');bg.inputs['Color'].default_value=(.28,.32,.38,1);bg.inputs['Strength'].default_value=.65
focus=native([-25.1,ground+.7,-219]);extent=2.1
for name,power,color,offset in [('KEY',100,(1,.86,.72),(2,-3,3)),('FILL',50,(.6,.75,1),(-2,-1,2)),('RIM',65,(.9,.94,1),(0,3,3))]:
    light=bpy.data.lights.new('ASSEMBLY_INSPECTION_'+name,'AREA');light.energy=power*extent*extent;light.color=color;light.shape='DISK';light.size=extent*2;obj=bpy.data.objects.new(light.name,light);scene.collection.objects.link(obj);obj.location=focus+Vector(offset)*extent;obj.rotation_euler=(focus-obj.location).to_track_quat('-Z','Y').to_euler()
camdata=bpy.data.cameras.new('ASSEMBLY_CPU_CAMERA');camdata.type='ORTHO';camdata.ortho_scale=2.85;cam=bpy.data.objects.new(camdata.name,camdata);scene.collection.objects.link(cam);scene.camera=cam
renders=[]
for view,position in [('front',[-25.1,ground+.85,-214]),('side',[-20.5,ground+.8,-218.5])]:
    cam.location=native(position);cam.rotation_euler=(focus-cam.location).to_track_quat('-Z','Y').to_euler();target=OUT/('assembly-'+view+'.png');scene.render.filepath=str(target);bpy.ops.render.render(write_still=True)
    renders.append({'view':view,'path':target.relative_to(ROOT).as_posix(),'sha256':sha(target),'actualBlenderRender':True,'device':'CPU','threads':2,'samples':8,'dimensions':[900,700],'inspectionOnly':True})
    (OUT/'assembly-preview-report.json').write_text(json.dumps({'layoutSha256':sha(OUT/'layout.json'),'sourceHashes':layout['sourceHashes'],'gpuUsed':False,'originalGeometryAndMaterialsModified':False,'newStageOrPlatform':False,'renders':renders,'note':'Low-sample CPU model arrangement inspection, not a game screenshot or final art approval.'},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
assert all(sha(ROOT/m['source'])==m['sha256']and sha(ROOT/m['runtime'])==m['sha256']for m in manifest['models'])
print('USER_PHOTO_LAYOUT_READY '+json.dumps({'placements':placements,'contact':layout['contact']}),flush=True)
