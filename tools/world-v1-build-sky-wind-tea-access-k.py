"""Independent compressed H08 source with a real guarded wind-tea opening.

CPU Blender only; rendering is a separate authorized invocation. The unchanged
life-sky paving stays in its original pack. No live world or terrain JS writes.
"""
from pathlib import Path
import argparse,array,ast,copy,hashlib,json,math,sys,time
import bpy,bmesh
from mathutils import Matrix,Vector
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/interior-fixes-k/sky-wind-tea-01';OLD=ROOT/'assets/production/world-v1/sky-world-H-08'
P=argparse.ArgumentParser();P.add_argument('--build',action='store_true');P.add_argument('--render',action='store_true');P.add_argument('--gpu',action='store_true');P.add_argument('--max-seconds',type=float,default=15);P.add_argument('--views',default='entry-day,bridge-night');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
START=time.monotonic();TAU=math.tau;PARTS=[];ROOTS={};M={}
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
read=lambda p:json.loads(Path(p).read_text(encoding='utf-8'))
write=lambda p,d:Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
tree=ast.parse((ROOT/'tools/world-v1-build-sky-world-H.py').read_text(encoding='utf-8'))
exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name in ['mesh','tube']],type_ignores=[]),'established H mesh helpers','exec'))
REMOVED=['H08 western harbor link continuous open rail -1','H08 western harbor link railing post -13']
def mesh_hash(o):
    if o.type!='MESH':return None
    h=hashlib.sha256()
    for data,key,count,kind in [(o.data.vertices,'co',len(o.data.vertices)*3,'f'),(o.data.loops,'vertex_index',len(o.data.loops),'i'),(o.data.polygons,'loop_start',len(o.data.polygons),'i'),(o.data.polygons,'loop_total',len(o.data.polygons),'i')]:
        a=array.array(kind,[0])*count;data.foreach_get(key,a);h.update(a.tobytes())
    for layer in o.data.uv_layers:
        a=array.array('f',[0])*(len(layer.data)*2);layer.data.foreach_get('uv',a);h.update(a.tobytes())
    h.update(json.dumps([m.name for m in o.data.materials]).encode());return h.hexdigest()
def snapshot():return{o.name:{'parent':o.parent.name if o.parent else None,'matrix':[float(v)for row in o.matrix_world for v in row],'mesh':mesh_hash(o),'properties':{k:repr(o[k])for k in o.keys()},'hideRender':o.hide_render}for o in bpy.data.objects}
def export_selected(objects,path):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(path),use_selection=True,export_format='GLB',export_yup=True,export_extras=True,export_cameras=False,export_lights=False,export_animations=False,export_vertex_color='ACTIVE')
def batch_export(objects,path):
    # Temporary material batch; individual authoring objects remain in .blend.
    parts=[];deps=bpy.context.evaluated_depsgraph_get()
    for o in objects:
        data=bpy.data.meshes.new_from_object(o.evaluated_get(deps),depsgraph=deps);data.transform(o.matrix_world);parts.append(data)
    bm=bmesh.new()
    for data in parts:bm.from_mesh(data)
    data=bpy.data.meshes.new('K wind-tea guards original authoring material');bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(M['metal'])
    for p in data.polygons:p.material_index=0
    obj=bpy.data.objects.new('K_WIND_TEA_GUARDS_SHARED',data);bpy.context.scene.collection.objects.link(obj);obj.parent=ROOTS['island'];obj['runtime_camera_occluder']=True
    export_selected([obj,ROOTS['island']],path);bpy.data.objects.remove(obj,do_unlink=True)
def build():
    OUT.mkdir(parents=True,exist_ok=True);assert not(OUT/'editable.blend').exists(),'Create a fresh independent candidate version'
    old=read(OLD/'layout.json');source=ROOT/old['source'];assert sha(source)==old['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(source));bpy.context.preferences.filepaths.save_version=0
    before=snapshot();ROOTS['island']=bpy.data.objects['H_ISLAND_SHARED'];rail=bpy.data.objects[REMOVED[0]];M['metal']=rail.data.materials[0]
    export_selected([bpy.data.objects[n]for n in REMOVED]+[ROOTS['island']],OUT/'reference-removed-rail.glb')
    # Intersect the original 3.2m paving approach with the actual H08 rail line.
    site=next(s for s in read(ROOT/'assets/production/world-v1/lived-in-park/plan.json')['sites']if s['id']=='sky-wind-tea');path=[Vector(p)for p in site['access']['nativePoints']]
    life=read(ROOT/'assets/production/world-v1/lived-in-park/layout.json')if(ROOT/'assets/production/world-v1/lived-in-park/layout.json').exists()else None
    a=Vector((37.39751,779.49982,100.02));b=Vector((76.39751,796.49982,100.02));direction=(b-a).normalized();p=path[0];d=path[1]-p
    den=d.x*direction.y-d.y*direction.x;t=((a.x-p.x)*direction.y-(a.y-p.y)*direction.x)/den;center=p+d*t
    gap=3.60;left=center-direction*(gap/2);right=center+direction*(gap/2);left.z=right.z=100.02
    for n in REMOVED:bpy.data.objects.remove(bpy.data.objects[n],do_unlink=True)
    for label,points in [('left',[a,left]),('right',[right,b])]:tube('K wind tea reopened H08 rail '+label,[tuple(q+Vector((0,0,1.15)))for q in points],.055,'metal','island',8)
    # Joined return rails leave a full 3.2m approach, rather than just deleting
    # a dangerous section of the bridge edge. Profiles follow the real pavers.
    tangent=Vector((d.x,d.y,0)).normalized();normal=Vector((-tangent.y,tangent.x,0));bridgeEnd=Vector((60.89971160888672,775.3619384765625,100.04000091552734));endPoint=bridgeEnd
    route=[center]+path[1:]+[endPoint]
    edges={}
    for side,gate in [(-1,left),(1,right)]:
        # Match the correct side by planar distance, independent of rail order.
        endNormal=normal*side
        if (gate-(center+endNormal*1.6)).length>(gate-(center-endNormal*1.6)).length:endNormal=-endNormal
        line=[gate]+[q+endNormal*1.67 for q in route[1:]];edges[side]=line
        tube('K wind tea continuous full height guard '+str(side),[tuple(q+Vector((0,0,1.15)))for q in line],.045,'metal','island',8)
        tube('K wind tea continuous lower safe guard '+str(side),[tuple(q+Vector((0,0,.60)))for q in line],.035,'metal','island',8)
        tube('K wind tea visible bridge structural beam '+str(side),[tuple(q-Vector((0,0,.22)))for q in line],.11,'metal','island',10)
        for index,q in enumerate(line):tube('K wind tea real guard post '+str(side)+' '+str(index),[tuple(q-Vector((0,0,.08))),tuple(q+Vector((0,0,1.18)))],.055,'metal','island',8)
        for index,(aa,bb)in enumerate(zip(line,line[1:])):
            middle=(aa+bb)/2-Vector((0,0,.82));tube('K wind tea physical under-deck brace '+str(side)+' '+str(index),[tuple(aa-Vector((0,0,.23))),tuple(middle),tuple(bb-Vector((0,0,.23)))],.045,'metal','island',8)
    newObjects=PARTS[:];bpy.context.view_layer.update();after=snapshot()
    for name,record in before.items():
        if name not in REMOVED:assert after[name]==record,('Untargeted H08 source changed',name)
    exact=read(OLD/'exact-solid-meshes.json');exact['meshes']=[m for m in exact['meshes']if m['node']not in REMOVED]
    for o in newObjects:
        o.data.calc_loop_triangles();exact['meshes'].append({'node':o.name,'kind':'architecture','verticesNative':[list(o.matrix_world@v.co)for v in o.data.vertices],'triangles':[list(t.vertices)for t in o.data.loop_triangles]})
    # Context is a linked-in GLB copy for honest source views only. It is never
    # exported into the H08 replacement and does not overwrite its own source.
    world=read(ROOT/'assets/world-v1/world.json');life=world['life-sky'];loaded=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=str(ROOT/life['runtime'].lstrip('/')));context=list(set(bpy.data.objects)-loaded)
    parent=bpy.data.objects.new('K_CONTEXT_ORIGINAL_LIFE_SKY_NOT_EXPORTED',None);bpy.context.scene.collection.objects.link(parent)
    for o in context:
        if o.parent not in context:
            matrix=o.matrix_world.copy();o.parent=parent;o.matrix_world=matrix
        o['K_context_only']=True
    for im in bpy.data.images:
        if im.source=='FILE'and im.has_data:im.pack()
    target=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(target),compress=True)
    batch_export(newObjects,OUT/'new-guard-geometry.glb')
    write(OUT/'exact-solid-meshes.json',exact)
    # Existing H08 support remains exact. Missing paving support is owned by
    # the existing life-sky layout and derived independently from its raw GLB.
    support=read(OLD/'floor-support.json');write(OUT/'floor-support.json',support)
    layout={'schemaVersion':1,'id':'sky-wind-tea-access-k','source':target.relative_to(ROOT).as_posix(),'sourceSha256':sha(target),'compressedBlend':True,'originalSource':old['source'],'originalSourceSha256':old['sourceSha256'],
            'baseWorldBuild':world['build'],'baseWorldSha256':sha(ROOT/'assets/world-v1/world.json'),'removedSourceObjects':REMOVED,'newSourceObjects':[o.name for o in newObjects],
            'opening':{'centerNative':list(center),'clearAlongOldRail':gap,'oldRailDirectionNative':list(direction),'leftNative':list(left),'rightNative':list(right),'approachClearWidth':3.2,'guardTopAbovePaving':1.15},
            'pathNative':[list(p)for p in path]+[list(endPoint)],'guardEdgesNative':{str(k):[list(p)for p in v]for k,v in edges.items()},
            'overlayRuntime':(OUT/'new-guard-geometry.glb').relative_to(ROOT).as_posix(),'overlayRuntimeSha256':sha(OUT/'new-guard-geometry.glb'),
            'referenceRemovedRuntime':(OUT/'reference-removed-rail.glb').relative_to(ROOT).as_posix(),'referenceRemovedRuntimeSha256':sha(OUT/'reference-removed-rail.glb'),
            'exactSolidMeshes':(OUT/'exact-solid-meshes.json').relative_to(ROOT).as_posix(),'floorSupport':(OUT/'floor-support.json').relative_to(ROOT).as_posix(),
            'originalLifeSky':{'source':life['source'],'sourceSha256':life['sourceSha256'],'runtime':life['runtime'],'runtimeSha256':life['runtimeSha256']},
            'sourceConservation':{'allUntargetedH08ObjectNamesTransformsMeshDataUvMaterialsPropertiesExact':True,'originalSourceUnchanged':sha(source)==old['sourceSha256']},
            'worldWritten':False,'liveTerrainDataWritten':False,'rendered':[],'runtimeIntegrated':False,'userApproved':False,'status':'Actual compressed Blender source and new rails authored; exact runtime merge, paving support and CPU walking checks pending'}
    write(OUT/'layout.json',layout);print('K_SKY_WIND_TEA_AUTHORED',json.dumps({'sourceBytes':target.stat().st_size,'newObjects':len(newObjects),'gap':gap,'center':list(center),'seconds':time.monotonic()-START}),flush=True)

def render():
    l=read(OUT/'layout.json');assert sha(ROOT/l['source'])==l['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/l['source']));scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=8;scene.cycles.use_denoising=True;scene.render.resolution_x=960;scene.render.resolution_y=640;scene.render.resolution_percentage=100
    if args.gpu:
        prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
        for d in prefs.devices:d.use=d.type!='CPU'
        scene.cycles.device='GPU'
    world=bpy.data.worlds.new('K actual source review');world.use_nodes=True;scene.world=world;bg=world.node_tree.nodes.get('Background');bg.inputs['Color'].default_value=(.32,.43,.60,1)
    data=bpy.data.cameras.new('K entry eye');cam=bpy.data.objects.new(data.name,data);scene.collection.objects.link(cam);scene.camera=cam;data.lens=24
    sunData=bpy.data.lights.new('K review sun','SUN');sun=bpy.data.objects.new(sunData.name,sunData);scene.collection.objects.link(sun);sun.rotation_euler=(.35,-.5,-.3)
    for view,position,target,night in [('entry-day',(50.5,789.1,101.7),(57.8,779.5,100.8),False),('bridge-night',(48,784,106),(57,780,100.8),True),('bridge-review-fill',(48,784,106),(57,780,100.8),True)]:
        if view not in args.views.split(','):continue
        if time.monotonic()-START>args.max_seconds:break
        bg.inputs['Strength'].default_value=.18 if night else .65;sunData.energy=.12 if night else 2
        if 'review-fill'in view:
            bg.inputs['Strength'].default_value=.38
            for name,point,focus,energy,size in [('bridge',(55,780,104),(57,780,100.1),1600,7),('court',(65,773,104),(65,770,100.1),900,6)]:
                light=bpy.data.lights.new('K_REVIEW_FILL_ONLY_'+name,'AREA');light.energy=energy;light.shape='DISK';light.size=size;obj=bpy.data.objects.new(light.name,light);scene.collection.objects.link(obj);obj.location=point;obj.rotation_euler=(Vector(focus)-obj.location).to_track_quat('-Z','Y').to_euler()
        cam.location=position;cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler();file=OUT/(view+'.png');scene.render.filepath=str(file);bpy.ops.render.render(write_still=True)
        l['rendered']=[r for r in l['rendered']if r['view']!=view]+[{'view':view,'file':file.relative_to(ROOT).as_posix(),'sha256':sha(file),'sourceSha256':l['sourceSha256'],'actualBlenderRender':True,'reviewFillOnly':'review-fill'in view,'runtimeLightingAccepted':False}];write(OUT/'layout.json',l)
if args.build:build()
if args.render:render()
