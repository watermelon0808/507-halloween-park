"""Small CPU-only planting view; no source edits or final art approval."""
from pathlib import Path
import bpy,json
from mathutils import Vector
R=Path(__file__).resolve().parents[1]
bpy.ops.wm.open_mainfile(filepath=str(R/'assets/production/world-v1/landscape/editable.blend'))
with bpy.data.libraries.load(str(R/'assets/production/world-v1/terrain/editable-visual-v2.blend'),link=False)as(a,b):
    b.collections=['WORLD_V1_TERRAIN_BASE']
for c in b.collections:bpy.context.scene.collection.children.link(c)
plan=json.loads((R/'assets/production/world-v1/landscape/landscape-plan.json').read_text())
cl=next(c for c in plan['clusters']if c['id']==8);p=next(p for p in plan['plants']if p['cluster']==8)['position'];center=Vector((cl['x'],-cl['z'],p['y']+.4))
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=12;scene.cycles.use_denoising=True
scene.render.resolution_x=960;scene.render.resolution_y=540;scene.render.resolution_percentage=100
scene.world=scene.world or bpy.data.worlds.new('Temporary planting preview world');scene.world.use_nodes=True;scene.world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.34,.43,.51,1);scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.8
data=bpy.data.lights.new('Temporary low planting look-check sun','SUN');data.energy=2;data.angle=.2;light=bpy.data.objects.new(data.name,data);scene.collection.objects.link(light);light.rotation_euler=(.4,-.6,-.3)
data=bpy.data.cameras.new('Temporary planting CPU camera');camera=bpy.data.objects.new(data.name,data);scene.collection.objects.link(camera);camera.location=center+Vector((4,-5,1.6));camera.rotation_euler=(center-camera.location).to_track_quat('-Z','Y').to_euler();data.lens=50;scene.camera=camera
scene.render.image_settings.file_format='PNG';scene.render.filepath=str(R/'output/world-v1-landscape-close-cpu.png');bpy.ops.render.render(write_still=True)
print('WORLD_V1_LANDSCAPE_CPU_PREVIEW',scene.render.filepath)
