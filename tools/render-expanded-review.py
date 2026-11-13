"""Review existing editable assemblies; no model regeneration or game writes."""
import bpy
from pathlib import Path
from mathutils import Vector
BASE=Path(__file__).resolve().parents[1];OUT=BASE/'assets/production/expanded-rides-v1'
bpy.ops.wm.open_mainfile(filepath=str(OUT/'editable.blend'))
scene=bpy.context.scene;assets=bpy.data.collections['ASSET_EXPANDED_RIDES'];P=lambda p:Vector((p[0],-p[2],p[1]))
authored_objects=[obj for obj in list(assets.all_objects) if obj is not None]
studio=bpy.data.collections.new('REVIEW_ONLY');scene.collection.children.link(studio)
def move(obj):
    for c in list(obj.users_collection):c.objects.unlink(obj)
    studio.objects.link(obj)
bpy.ops.mesh.primitive_plane_add(size=650);ground=bpy.context.object;move(ground);ground.location=P((0,-.2,-90))
material=bpy.data.materials.new('REVIEW_neutral_floor');material.use_nodes=True;material.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.12,.145,.16,1);material.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value=.95;ground.data.materials.append(material)
bpy.ops.object.camera_add();camera=bpy.context.object;move(camera);scene.camera=camera;camera.data.type='ORTHO'
for name,pos,power,size,color in [('Key',(45,110,40),420000,75,(1,.86,.7)),('Fill',(-100,90,-100),350000,110,(.65,.8,1))]:
    data=bpy.data.lights.new(name,'AREA');data.energy=power;data.size=size;data.color=color;obj=bpy.data.objects.new(name,data);studio.objects.link(obj);obj.location=P(pos);obj.rotation_euler=(P((0,4,-90))-obj.location).to_track_quat('-Z','Y').to_euler()
scene.world.use_nodes=True;scene.world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.25,.3,.4,1);scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.7
scene.render.engine='CYCLES';scene.cycles.samples=8;scene.cycles.use_denoising=True;scene.view_settings.view_transform='AgX';scene.render.image_settings.file_format='PNG'
camera.location=P((178,180,150));camera.rotation_euler=(P((0,4,-90))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.ortho_scale=345
scene.render.resolution_x=1800;scene.render.resolution_y=1400;scene.render.resolution_percentage=100;scene.render.filepath=str(OUT/'all-14-preview.png');bpy.ops.render.render(write_still=True)
def owner(obj):
    while obj is not None:
        if obj.get('runtime_key'):return obj['runtime_key'].split('-')[0]
        obj=obj.parent
    return None
scene.render.resolution_x=1000;scene.render.resolution_y=800
for ride in ['cups','train','octopus','jets','balloon','glider','ghostcar']:
    selected=[]
    for obj in authored_objects:
        obj.hide_render=owner(obj)!=ride
        if not obj.hide_render and obj.type=='MESH':selected.extend(obj.matrix_world@Vector(p)for p in obj.bound_box)
    low=Vector(tuple(min(v[i]for v in selected)for i in range(3)));high=Vector(tuple(max(v[i]for v in selected)for i in range(3)));center=(low+high)/2;size=high-low
    camera.location=center+P((1.3,1,1.6))*max(size);camera.rotation_euler=(center-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.ortho_scale=max(size)*1.8
    scene.render.filepath=str(OUT/(ride+'-review.png'));bpy.ops.render.render(write_still=True)
print('REVIEW_IMAGES_READY',flush=True)
