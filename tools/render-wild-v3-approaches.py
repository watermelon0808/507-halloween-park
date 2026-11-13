"""Read-only ground-level V3 source reviews; never writes a blend or live GLB."""
import bpy,hashlib,sys
from pathlib import Path
from mathutils import Vector
BASE=Path(__file__).resolve().parents[1];OUT=BASE/'assets/production/seven-zones-v3'
views={
 'forest':((-409,2.2,-417),(-443,3,-407)),
 'sky':((6,74.2,-326),(18,78,-354)),
 'underground':((-413,-39.8,-5),(-471,-37,-24)),
 'anime':((914,2,-388),(942,2.8,-393)),
}
ids=sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else list(views)
for id in ids:
    source=OUT/id/(id+'.blend');before=hashlib.sha256(source.read_bytes()).hexdigest();bpy.ops.wm.open_mainfile(filepath=str(source));scene=bpy.context.scene
    camera=scene.camera;eye,target=views[id];xyz=lambda p:(p[0],-p[2],p[1]);camera.location=xyz(eye);camera.rotation_euler=(Vector(xyz(target))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.lens=29
    scene.render.resolution_x=1440;scene.render.resolution_y=900;scene.render.resolution_percentage=100;scene.eevee.taa_render_samples=48
    scene.view_settings.exposure=.35
    for night in [False,True]:
        for obj in scene.objects:
            if obj.type=='LIGHT'and obj.data.type=='SUN':obj.data.energy=.55 if night else 2.6;obj.data.color=(.5,.64,1)if night else(1,.94,.84)
        scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.24 if night else .6
        for material in bpy.data.materials:
            if material.get('night_glow'):material.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=1.4 if night else .12
        scene.render.filepath=str(OUT/id/('approach-'+('night'if night else'day')+'.png'));bpy.ops.render.render(write_still=True)
    assert hashlib.sha256(source.read_bytes()).hexdigest()==before
    print('GROUND_REVIEW_READY',id,before,flush=True)
