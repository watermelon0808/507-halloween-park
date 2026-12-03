"""Fixed neutral key/fill and matched metric framing of the exported art bases."""
from pathlib import Path
import sys

import bpy
from mathutils import Vector


HERE=Path(__file__).resolve().parent
OUT=HERE/'visual'


def point_at(object,target):
    object.rotation_euler=(Vector(target)-object.location).to_track_quat('-Z','Y').to_euler()


def render(sex):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(HERE/(sex+'-base.glb')))
    bpy.context.view_layer.update()
    scene=bpy.context.scene
    scene.render.engine='BLENDER_EEVEE'
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.view_settings.view_transform='AgX'
    scene.world=bpy.data.worlds.new('Neutral ambient')
    scene.world.use_nodes=True
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.11,.13,.15,1)
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.58
    for name,location,power,size in [('Key',(-2.8,-3.8,3.45),490,4.5),('Fill',(3.0,-2.6,2.35),310,3.5),('Rim',(0,2.2,3.1),308,3.7)]:
        light=bpy.data.lights.new(name,'AREA')
        light.energy,light.size=power,size
        object=bpy.data.objects.new(name,light)
        scene.collection.objects.link(object)
        object.location=location
        point_at(object,(0,0,1.28))
    camera=bpy.data.objects.new('Neutral camera',bpy.data.cameras.new('Neutral camera'))
    scene.collection.objects.link(camera)
    scene.camera=camera
    camera.data.type='ORTHO'
    hair=next(o for o in scene.objects if o.name.startswith('Hair '))
    head=max((hair.matrix_world@v.co).z for v in hair.data.vertices)
    for label,side,forward,focus,scale,res in [('face',.06,-2.55,head-.14,.36,(630,630)),
        ('threequarter',1.40,-2.08,head-.14,.36,(630,630)),('side',2.6,0,head-.14,.36,(630,630)),
        ('back',.09,2.56,head*.52,head*1.18,(610,840)),('full',.06,-2.65,head*.52,head*1.18,(610,840))]:
        camera.location=(side,forward,focus+.012)
        camera.data.ortho_scale=scale
        point_at(camera,(0,0,focus))
        scene.render.resolution_x,scene.render.resolution_y=res
        scene.render.filepath=str(OUT/(sex+'-'+label+'.png'))
        bpy.ops.render.render(write_still=True)


if __name__=='__main__':
    OUT.mkdir(exist_ok=True)
    render(sys.argv[sys.argv.index('--')+1])
