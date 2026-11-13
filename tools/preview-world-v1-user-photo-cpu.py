"""Small CPU-only identification views; never changes or exports source GLB."""
from pathlib import Path
import bpy, hashlib, json
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets/production/world-v1/user-photo'
report=json.loads((OUT/'manifest.json').read_text(encoding='utf-8'))
renders=[]
def sha(path):
    with Path(path).open('rb')as stream:return hashlib.file_digest(stream,'sha256').hexdigest()
for model in report['models']:
    source=ROOT/model['source'];assert sha(source)==model['sha256']
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=4;scene.cycles.use_denoising=False
    scene.render.threads_mode='FIXED';scene.render.threads=2
    scene.render.resolution_x=600;scene.render.resolution_y=700;scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG';scene.render.film_transparent=False
    scene.world=bpy.data.worlds.new('Neutral inspection background');scene.world.use_nodes=True
    background=scene.world.node_tree.nodes.get('Background');background.inputs['Color'].default_value=(.28,.32,.38,1);background.inputs['Strength'].default_value=.65
    objects=[o for o in scene.objects if o.type=='MESH'];bpy.context.view_layer.update()
    vertices=[o.matrix_world@Vector(v)for o in objects for v in o.bound_box]
    lo=Vector(tuple(min(v[i]for v in vertices)for i in range(3)));hi=Vector(tuple(max(v[i]for v in vertices)for i in range(3)));center=(lo+hi)/2;size=hi-lo;extent=max(size)
    camera_data=bpy.data.cameras.new('INSPECTION_CAMERA');camera_data.type='ORTHO';camera_data.ortho_scale=max(size.z,size.x*700/600,size.y*700/600)*1.20
    camera=bpy.data.objects.new(camera_data.name,camera_data);scene.collection.objects.link(camera);scene.camera=camera
    for name,power,color,offset in [('KEY',75,(1,.86,.72),(2,-3,3)),('FILL',35,(.60,.75,1),(-2,-1,2)),('RIM',45,(.9,.94,1),(0,3,3))]:
        light=bpy.data.lights.new('INSPECTION_'+name,'AREA');light.energy=power*extent*extent;light.color=color;light.shape='DISK';light.size=extent*2
        obj=bpy.data.objects.new(light.name,light);scene.collection.objects.link(obj);obj.location=center+Vector(offset)*extent;obj.rotation_euler=(center-obj.location).to_track_quat('-Z','Y').to_euler()
    for label,offset in [('game-plus-z',(0,-3,.12)),('game-minus-z',(0,3,.12)),('game-plus-x',(3,0,.12))]:
        camera.location=center+Vector(offset)*extent;camera.rotation_euler=(center-camera.location).to_track_quat('-Z','Y').to_euler()
        target=OUT/(model['id']+'-'+label+'.png');scene.render.filepath=str(target);bpy.ops.render.render(write_still=True)
        renders.append({'id':model['id'],'view':label,'path':target.relative_to(ROOT).as_posix(),'sha256':sha(target),'sourceSha256':model['sha256'],'device':'CPU','threads':2,'samples':4,'dimensions':[600,700],'inspectionOnly':True,'actualBlenderRender':True,'sourceGeometryAndMaterialsUnchanged':True})
        (OUT/'cpu-preview-report.json').write_text(json.dumps({'scope':'CPU-only low-sample orthographic identification views, not final game art or in-game screenshots','gpuUsed':False,'renders':renders},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    assert sha(source)==model['sha256']
print('USER_PHOTO_CPU_PREVIEW_COMPLETE '+str(len(renders)),flush=True)
