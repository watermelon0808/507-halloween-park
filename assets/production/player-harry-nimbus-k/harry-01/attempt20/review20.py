"""Build and check the new working copy with the same studio and poses as revision 19."""
from pathlib import Path
import bpy
import importlib.util
import json
import sys

HERE = Path(__file__).resolve().parent
OLD = HERE.parent / 'attempt19'
sys.path.insert(0, str(OLD))
import delivery as previous
import pose_checks
import studio
previous.HERE = HERE

def apply_component(name):
    if Path(bpy.data.filepath).resolve() != (HERE / 'harry.blend').resolve():
        raise ValueError('Select the revision 20 Blender working copy.')
    if name not in ('face', 'uniform', 'hair', 'finger_fit', 'hand_skin', 'finish20'):
        raise ValueError(name)
    spec = importlib.util.spec_from_file_location('harry20_' + name, HERE / (name + '.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    result = module.apply()
    bpy.context.view_layer.update()
    return result

def save_source():
    if Path(bpy.data.filepath).resolve() != (HERE / 'harry.blend').resolve():
        raise ValueError('Unexpected working copy')
    scene = bpy.context.scene
    rig = scene.objects['HARRY_PLAYER_RIG']
    rig.animation_data.action = bpy.data.actions['idle']
    scene.frame_set(1)
    for obj in scene.objects:
        if obj.name == 'BROOM_MODEL' or obj.name.startswith('broom-'):
            obj.hide_render = True
    bpy.data.orphans_purge(do_recursive=True)
    mats = {slot.material for obj in previous.actor_objects(scene) for slot in obj.material_slots if slot.material}
    images = {n.image for m in mats if m.node_tree for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image}
    for im in images:
        if not im.packed_file:
            im.pack()
        path = HERE / 'textures' / Path(bpy.path.abspath(im.filepath)).name
        data = bytes(im.packed_file.data)
        if path.is_file() and path.read_bytes() != data:
            raise ValueError('Texture filename collision in working copy: ' + str(path))
        if not path.exists():
            path.write_bytes(data)
        im.filepath = '//textures/' + path.name
    for im in bpy.data.images:
        if im.source == 'FILE' and im.users and not im.packed_file:
            im.pack()
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    prefs = bpy.context.preferences.filepaths
    versions = prefs.save_version
    try:
        prefs.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(HERE / 'harry.blend'), compress=True)
    finally:
        prefs.save_version = versions
    return {'actorImages': sorted(im.name for im in images), 'actions': sorted(a.name for a in bpy.data.actions)}

def render(shots):
    studio.SHOTS.update({
        'hair-back': ('idle', 1, (-.28,-1,.20), (0,.030,1.45), .355, 760,760),
        'crown': ('idle', 1, (-.18,.65,.96), (0,.036,1.49), .305, 760,760),
        'eye': ('idle', 1, (-.28,1,.025), (.013,.091,1.451), .165, 840,620),
        'palm-wand': ('cast',28,(-.68,.44,-.44),(.146,.388,1.302),.18,860,630),
        'palm-ride': ('ride',43,(-.50,.75,-.14),(0,.409,.789),.30,860,630),
    })
    studio.render(shots or list(studio.SHOTS), HERE / 'captures')

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--')+1:]
    if args[0] == 'export':
        previous.export()
    elif args[0] == 'qa':
        previous.mesh_checks()
    elif args[0] == 'wire':
        previous.visual_check()
    elif args[0] == 'pose':
        pose_checks.run(HERE / 'checks/poses.json')
    elif args[0] == 'render':
        render(args[1:])
    else:
        raise ValueError(args)
