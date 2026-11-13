"""Read-only Blender previews of the derived outer scenery in ride context."""
import bpy,json,math
from pathlib import Path
from mathutils import Vector
BASE=Path(__file__).resolve().parents[1];OUT=BASE/'assets/production/outer-park-environment-v1'
bpy.ops.wm.open_mainfile(filepath=str(OUT/'editable.blend'));scene=bpy.context.scene
preview=bpy.data.collections['PREVIEW_ONLY']
before=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=str(BASE/'assets/park/expanded-rides.glb'))
for obj in set(bpy.data.objects)-before:
    for collection in list(obj.users_collection):collection.objects.unlink(obj)
    preview.objects.link(obj)
emission_shaders=[]
for mat in bpy.data.materials:
    shader=mat.node_tree.nodes.get('Principled BSDF')if mat.use_nodes else None
    if shader and shader.inputs['Emission Strength'].default_value>0 and any(shader.inputs['Emission Color'].default_value[:3]):emission_shaders.append(shader)
bpy.ops.mesh.primitive_plane_add(size=360,location=(0,75,-.08));ground=bpy.context.object;ground.name='PREVIEW existing flat park floor'
for c in list(ground.users_collection):c.objects.unlink(ground)
preview.objects.link(ground);groundmat=bpy.data.materials.new('PREVIEW existing grass');groundmat.use_nodes=True;groundmat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.11,.14,.09,1);groundmat.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value=.96;ground.data.materials.append(groundmat)
def park(p):return(p[0],-p[2],p[1])
scene.render.engine='BLENDER_EEVEE';scene.eevee.taa_render_samples=24;scene.render.resolution_x=1440;scene.render.resolution_y=900;scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast';scene.view_settings.exposure=.3
world=bpy.data.worlds.new('Outer review environment');world.use_nodes=True;scene.world=world;background=world.node_tree.nodes.get('Background')
camera=bpy.data.objects.new('PREVIEW outer approach',bpy.data.cameras.new('Outer review camera'));preview.objects.link(camera);camera.data.lens=28;scene.camera=camera
sun=bpy.data.objects.new('PREVIEW sun',bpy.data.lights.new('Review sun','SUN'));preview.objects.link(sun);sun.rotation_euler=(.5,-.5,-.6);sun.data.angle=.15
layout=json.loads((OUT/'report.json').read_text(encoding='utf-8'));points=[]
for i in range(8):o=bpy.data.objects.new('PREVIEW pool light '+str(i),bpy.data.lights.new('Review practical','POINT'));preview.objects.link(o);o.data.color=(1,.62,.3);o.data.shadow_soft_size=.3;points.append(o)
for label,eye,target in [('west-approach',(-73,2.4,29),(-94,2.8,30)),('highland-approach',(-14,2.4,-122),(-7,2.7,-158)),('woodland-close',(-143,2.3,-70),(-151,3.5,-74))]:
    camera.location=park(eye);camera.rotation_euler=(Vector(park(target))-camera.location).to_track_quat('-Z','Y').to_euler()
    closest=sorted(layout['lightMarkers'],key=lambda m:(m['position']['x']-eye[0])**2+(m['position']['z']-eye[2])**2)[:8]
    for o,m in zip(points,closest):p=m['position'];o.location=park((p['x'],p['y'],p['z']))
    for night in [False,True]:
        sun.data.energy=.45 if night else 2.5;sun.data.color=(.45,.59,1)if night else(1,.94,.82);background.inputs['Color'].default_value=(.018,.025,.055,1)if night else(.25,.32,.4,1);background.inputs['Strength'].default_value=.28 if night else .6
        for o in points:o.data.energy=65 if night else 0
        for shader in emission_shaders:shader.inputs['Emission Strength'].default_value=1.25 if night else .1
        scene.render.filepath=str(OUT/(label+('-night.png'if night else'-day.png')));bpy.ops.render.render(write_still=True)
# Deliberately no save: frozen context and editable source remain unchanged.
