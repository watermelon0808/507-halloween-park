"""Fixed-angle renders of authored Stage A candidates, with no edits saved."""

from pathlib import Path
import runpy
import sys

import bpy
from mathutils import Vector


HERE = Path(__file__).resolve().parent
audit_helpers = runpy.run_path(str(HERE/'measure-head-poses.py'))
reset = audit_helpers['reset']
rotate_bone = audit_helpers['rotate_bone']
RIGHT, UP = audit_helpers['RIGHT'],audit_helpers['UP']


def aim(node, target):
    node.rotation_euler = (Vector(target) - node.location).to_track_quat('-Z', 'Y').to_euler()


def light(name, xyz, power, size, target):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy, data.shape, data.size = power,'DISK',size
    node = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(node)
    node.location = xyz
    aim(node,target)


def render(path, folder, profile):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path.resolve()))
    scene = bpy.context.scene
    rig = next(obj for obj in scene.objects if obj.type == 'ARMATURE')
    width, center = (0.44,1.57) if profile=='male' else (0.42,1.37)
    world = bpy.data.worlds.new('Neutral studio')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (.13,.15,.19,1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = .5
    scene.world = world
    target = (0,-.035,center)
    light('Key',(-2.1,-3.1,3.1),480,3.4,target)
    light('Fill',(2.7,-2.6,2.4),275,3.0,target)
    light('Rim',(.15,2.3,2.7),325,2.8,target)
    camera = bpy.data.objects.new('Fixed audit camera',bpy.data.cameras.new('Fixed orthographic audit'))
    bpy.context.collection.objects.link(camera)
    camera.data.type,camera.data.ortho_scale = 'ORTHO',width
    scene.camera = camera
    scene.render.engine = 'BLENDER_EEVEE'
    scene.view_settings.view_transform = 'AgX'
    scene.render.resolution_percentage = 100
    scene.render.resolution_x = scene.render.resolution_y = 600
    scene.render.image_settings.file_format = 'PNG'
    folder.mkdir(exist_ok=True)
    quarter = (.88,-2.45,center+.075)
    profile_camera = (-1.28,-1.25,center+.065)
    for label, xyz, yaw, pitch in (
        ('front-neutral',(0,-2.45,center+.07),0,0),
        ('quarter-neutral',quarter,0,0),
        ('quarter-head-left25',quarter,25,0),
        ('quarter-head-right25',quarter,-25,0),
        ('side-neutral',profile_camera,0,0),
        ('side-head-down20',profile_camera,0,20),
        ('side-left25-down20',profile_camera,25,20),
    ):
        reset(rig)
        rotate_bone(rig,'neck_01',RIGHT,pitch)
        rotate_bone(rig,'head',UP,yaw)
        camera.location = xyz
        aim(camera,target)
        scene.render.filepath = str(folder/f'{profile}-{label}.png')
        bpy.ops.render.render(write_still=True)


args = sys.argv[sys.argv.index('--')+1:]
prefix,male,female = args
for name,path in [('male',male),('female',female)]:
    render(Path(path), HERE / f'{prefix}-pose-renders', name)
