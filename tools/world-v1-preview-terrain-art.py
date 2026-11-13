"""Small CPU-only look check of the authored island; never save the scene."""
from pathlib import Path
import bpy, math
from mathutils import Vector
R=Path(__file__).resolve().parents[1]
bpy.ops.wm.open_mainfile(filepath=str(R/'assets/production/world-v1/terrain/editable-visual-v2.blend'))
scene=bpy.context.scene
scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=12
scene.cycles.use_denoising=True
scene.render.resolution_x=960;scene.render.resolution_y=540;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.world.use_nodes=True
scene.world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.20,.25,.33,1)
scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.55
sun=bpy.data.lights.new('Temporary look-check sun','SUN');sun.energy=2.5;sun.angle=.12
obj=bpy.data.objects.new(sun.name,sun);scene.collection.objects.link(obj);obj.rotation_euler=(.6,-.4,-.6)
fill=bpy.data.lights.new('Temporary under-cliff soft bounce','AREA');fill.energy=180000;fill.shape='DISK';fill.size=150
obj=bpy.data.objects.new(fill.name,fill);scene.collection.objects.link(obj);obj.location=(100,600,45)
obj.rotation_euler=(Vector((100,820,80))-obj.location).to_track_quat('-Z','Y').to_euler()
data=bpy.data.cameras.new('Temporary CPU preview camera');camera=bpy.data.objects.new(data.name,data);scene.collection.objects.link(camera)
camera.location=(80,460,38);camera.rotation_euler=(Vector((100,820,82))-camera.location).to_track_quat('-Z','Y').to_euler();data.lens=44
scene.camera=camera;scene.render.filepath=str(R/'output/world-v1-sky-rock-visual-v2-cpu.png')
bpy.ops.render.render(write_still=True)
print('WORLD_V1_CPU_PREVIEW_READY',scene.render.filepath)
