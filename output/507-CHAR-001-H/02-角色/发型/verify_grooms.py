"""Inspect Blender-imported GLBs, texture coverage and visual attachment in place."""
from pathlib import Path
import json
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree


HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(Path.home()/'.codex/skills/gpt-skill-list/blender-asset-qa/scripts'))
from qa_check import run as inspect_model


def point_at(obj, xyz):
    obj.rotation_euler = (Vector(xyz) - obj.location).to_track_quat('-Z','Y').to_euler()


def setup(base):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(HERE.parent/f'{base}.glb'))
    scene = bpy.context.scene
    for obj in scene.objects:
        if obj.name.startswith(('Hair ', 'Groom ')):
            obj.hide_render = True
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = scene.render.resolution_y = 392
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.world = bpy.data.worlds.new('Slate review surround')
    scene.world.use_nodes = True
    ambient = scene.world.node_tree.nodes['Background']
    ambient.inputs['Color'].default_value = (.11,.13,.16,1)
    ambient.inputs['Strength'].default_value = .65
    for name, location, power, size in [('Key',(-1.45,-1.80,2.35),180,2.2),('Fill',(1.4,-1.3,1.96),127,1.8),('Rim',(0,1.95,2.22),204,2)]:
        light = bpy.data.lights.new(name,'AREA')
        light.energy, light.size = power, size
        lamp=bpy.data.objects.new(name,light)
        scene.collection.objects.link(lamp)
        lamp.location = location
        point_at(lamp,(0,0,1.55))
    cam = bpy.data.objects.new('Matched neutral lens',bpy.data.cameras.new('Matched neutral lens'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.type = 'ORTHO'
    return scene,cam


def inspect_style(style, scene, cam, target):
    bpy.ops.import_scene.gltf(filepath=str(HERE / style['file']))
    matches = [obj for obj in scene.objects if obj.type=='MESH' and style['id'] in obj.name]
    obj, = matches
    checks = inspect_model(objects=[obj.name],profile='render',eps=.00035,tol=.004)
    check_bound = [max((obj.matrix_world @ vert.co).z for vert in obj.data.vertices),
                   min((obj.matrix_world @ vert.co).z for vert in obj.data.vertices)]
    report = {'asset':style['id'],'nativeOriginalTriangles':style['triangles'],
              'boundsZBlender':check_bound,'checks':checks}
    assert obj.data.uv_layers and obj.data.shape_keys, f'Missing UV or morphs: {obj.name}'
    target.mkdir(exist_ok=True,parents=True)
    bpy.context.view_layer.update()
    is_low = style['id'] in {'f-straight','f-braid','f-pony'}
    focus = check_bound[0] - (.24 if is_low else .14)
    cam.data.ortho_scale = .65 if is_low else .39
    for angle, x, y in [('front',.01,-2.65),('quarter',1.75,-1.85),('back',.01,2.6)]:
        cam.location=(x,y,focus+.025)
        point_at(cam,(0,0,focus))
        scene.render.filepath=str(target/f'{style["id"]}-{angle}.png')
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(obj,do_unlink=True)
    return report


def main():
    target=Path(sys.argv[sys.argv.index('--')+1]).resolve()
    styles=json.loads((HERE/'catalog.json').read_text(encoding='utf8'))['styles']
    report=[]
    for base in ('male','female'):
        scene,cam=setup(base)
        for style in styles:
            if style['base']==base:
                report.append(inspect_style(style,scene,cam,target))
                (target/'blender-hair-qa.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8')


if __name__=='__main__':
    main()
