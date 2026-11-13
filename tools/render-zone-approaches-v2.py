"""Read-only source-file photography of the two revised approach sequences."""
import bpy,math
from pathlib import Path
from mathutils import Vector
BASE=Path(__file__).resolve().parents[1]/'assets/production/seven-zones-v2'
def park(p):return(p[0],-p[2],p[1])
for id,eye,target in [('forest',(-428,2.5,-411.8),(-475,2.8,-394.5)),('anime',(925,2.5,-389),(985,3.5,-389))]:
    bpy.ops.wm.open_mainfile(filepath=str(BASE/id/(id+'.blend')))
    scene=bpy.context.scene;scene.render.resolution_x=1440;scene.render.resolution_y=900;scene.render.resolution_percentage=100;scene.eevee.taa_render_samples=32
    cam=bpy.data.objects.new('PREVIEW read-only approach',bpy.data.cameras.new('Approach proof camera'));scene.collection.objects.link(cam);cam.location=park(eye);cam.rotation_euler=(Vector(park(target))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.lens=26;scene.camera=cam
    for obj in scene.objects:
        if obj.get('runtime_template'):obj.hide_render=True
    sun=next(o for o in scene.objects if o.type=='LIGHT'and o.data.type=='SUN');background=scene.world.node_tree.nodes.get('Background')
    for night in [False,True]:
        sun.data.energy=.6 if night else 2.6;sun.data.color=(.52,.65,1)if night else(1,.92,.8);background.inputs['Strength'].default_value=.3 if night else .65
        for mat in bpy.data.materials:
            if mat.get('night_glow'):mat.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=2 if night else .15
        scene.render.filepath=str(BASE/id/('approach-night.png'if night else'approach-day.png'));bpy.ops.render.render(write_still=True)
    print('APPROACH_READY',id,flush=True)
# The editable input blend is never saved/modified by this photographic pass.
