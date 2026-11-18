import bpy, json, math
from pathlib import Path
from mathutils import Vector, Matrix
root=Path(r'C:/Users/ROG/Desktop/507/halloween-park')
out=root/'assets/production/player-harry-nimbus-k/harry-01/attempt18-portrait'
source=out.parent/'attempt17c/editable.blend'
assert 'HARRY18_REVIEW' not in bpy.data.scenes
scene=bpy.data.scenes.new('HARRY18_REVIEW')
bpy.context.window.scene=scene
actor=bpy.data.collections.new('Harry18_Character_Working_Copy');scene.collection.children.link(actor)
with bpy.data.libraries.load(str(source),link=False) as (available,requested): requested.objects=list(available.objects)
for ob in requested.objects:
    if ob:actor.objects.link(ob)
for image in bpy.data.images:
    if image.source=='FILE' and not image.packed_file:
        filename=Path(image.filepath.replace('\\','/')).name
        candidate=source.parent/filename
        if candidate.exists(): image.filepath=str(candidate)
rig=bpy.data.objects['HARRY_PLAYER_RIG']
for b in rig.pose.bones:b.matrix_basis=Matrix.Identity(4)
for ob in actor.objects:
    if ob.name=='BROOM_MODEL' or ob.name.startswith('broom-'):ob.hide_render=True;ob.hide_set(True)
scene.world=bpy.data.worlds.new('Harry18_Neutral_Studio_World');scene.world.use_nodes=True
scene.world.node_tree.nodes.get('Background').inputs[0].default_value=(.19,.22,.26,1)
scene.world.node_tree.nodes.get('Background').inputs[1].default_value=.34
scene.render.engine='CYCLES';scene.cycles.samples=40
scene.cycles.use_denoising=True
try:
    prefs=bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type='OPTIX';prefs.get_devices()
    for d in prefs.devices:d.use=(d.type=='OPTIX')
    scene.cycles.device='GPU'
except Exception:scene.cycles.device='CPU';scene.render.threads_mode='FIXED';scene.render.threads=4
scene.render.resolution_x=1152;scene.render.resolution_y=1152;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.view_settings.exposure=0
floor_mat=bpy.data.materials.new('Harry18_Studio_Floor');floor_mat.diffuse_color=(.055,.067,.085,1);floor_mat.use_nodes=True
bs=next(n for n in floor_mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED');bs.inputs['Base Color'].default_value=(.055,.067,.085,1);bs.inputs['Roughness'].default_value=.8
mesh=bpy.data.meshes.new('Harry18_Studio_Floor_Mesh');mesh.from_pydata([(-8,-8,-.004),(8,-8,-.004),(8,8,-.004),(-8,8,-.004)],[],[(0,1,2,3)])
floor=bpy.data.objects.new('Harry18_Studio_Floor',mesh);scene.collection.objects.link(floor);floor.data.materials.append(floor_mat)
def area(name,position,target,power,size,color):
    data=bpy.data.lights.new(name,'AREA');data.energy=power;data.shape='DISK';data.size=size;data.color=color
    ob=bpy.data.objects.new(name,data);scene.collection.objects.link(ob);ob.location=position;ob.rotation_euler=(Vector(target)-ob.location).to_track_quat('-Z','Y').to_euler()
area('Harry18_Key',(-1.1,1.8,2.6),(0,0,1.2),130,1.25,(1,.88,.76))
area('Harry18_Fill',(1.5,1.3,1.9),(0,0,1.2),55,1.55,(.72,.83,1))
area('Harry18_Rim',(-.7,-1.2,2.2),(0,0,1.1),170,.9,(.72,.85,1))
camera=bpy.data.cameras.new('Harry18_Review_Camera');cam=bpy.data.objects.new('Harry18_Review_Camera',camera);scene.collection.objects.link(cam);scene.camera=cam
cam.location=(0,2.1,1.47);target=Vector((0,.02,1.448));cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();camera.type='ORTHO';camera.ortho_scale=.36
bpy.context.view_layer.update()
body=bpy.data.objects['Harry_Continuous_Body']; robe=bpy.data.objects['Harry_Connected_Tailored_Robe']
def bounds(ob):
    points=[v.co for v in ob.data.vertices]
    return {'min':[min(v[i] for v in points) for i in range(3)],'max':[max(v[i] for v in points) for i in range(3)],'matrix':[list(row) for row in ob.matrix_world]}
bands=[]
for z in [1.34,1.37,1.39,1.41,1.43,1.45,1.4674,1.49,1.51,1.53,1.55,1.57]:
    pts=[v.co for v in body.data.vertices if abs(v.co.z-z)<.006 and v.co.y>0]
    if pts:bands.append({'z':z,'count':len(pts),'xExtent':[min(v.x for v in pts),max(v.x for v in pts)],'front':max(v.y for v in pts)})
result={'scene':scene.name,'characterObjects':len(actor.objects),'body':bounds(body),'robe':bounds(robe),'faceBands':bands,'device':scene.cycles.device,'materials':[m.name for m in body.data.materials]}
(out/'working-copy-inventory.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
bpy.ops.wm.save_as_mainfile(filepath=str(out/'editable.blend'))
