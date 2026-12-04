"""Rig one actor from the project-provided festival visitor kit."""

from pathlib import Path
from math import pi, radians, sin
import sys

import bpy
from mathutils import Matrix, Vector


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'assets/production/world-v1/festival-visitors'
REVIEW = ROOT / 'output/507-festival-visitors'
PROFILES = {
    'pumpkin_imp': dict(hips=.30, chest=.48, head=.565, legs=.11, stance=.125, neck_x=.018,
                        shoulder=.145, cape_y=-.028, leg_weight_end=.27, step=.26, arms=True),
    'skeleton': dict(hips=.285, chest=.49, head=.60, legs=.15, stance=.099, neck_x=.01,
                     shoulder=.11, cape_y=-.052, leg_weight_end=.31, step=.23, arms=False),
    'scarecrow': dict(hips=.175, chest=.395, head=.43, legs=.075, stance=.10, neck_x=.085,
                      shoulder=.13, cape_y=-.7, leg_weight_end=.22, step=.22, arms=True),
}


def smooth(low, high, value):
    factor = min(1, max(0, (value - low) / (high - low)))
    return factor * factor * (3 - 2 * factor)


def normalize(character):
    mesh = character.data
    mesh.transform(Matrix.Rotation(pi / 2, 4, 'Z') @ character.matrix_world)
    character.matrix_world = Matrix.Identity(4)
    coords = [v.co for v in mesh.vertices]
    low = Vector(tuple(min(v[i] for v in coords) for i in range(3)))
    high = Vector(tuple(max(v[i] for v in coords) for i in range(3)))
    center = (low + high) * .5
    mesh.transform(Matrix.Translation((-center.x, -center.y, -low.z)))
    return high.z - low.z


def create_rig(character, profile, height):
    data = bpy.data.armatures.new('Festival Skeleton')
    armature = bpy.data.objects.new('Festival Rig', data)
    bpy.context.collection.objects.link(armature)
    bpy.context.view_layer.objects.active = armature
    armature.select_set(True)
    armature.show_in_front = True
    bpy.ops.object.mode_set(mode='EDIT')

    def add(name, start, end, parent=None):
        bone = data.edit_bones.new(name)
        bone.head = Vector(start) * height
        bone.tail = Vector(end) * height
        bone.align_roll(Vector((0, 1, 0)))
        if parent:
            bone.parent = data.edit_bones[parent]

    add('Pelvis', (0, 0, profile['hips']), (0, 0, profile['chest']))
    add('Chest', (0, 0, profile['chest'] - .04), (0, 0, profile['head']), 'Pelvis')
    add('Head', (profile['neck_x'], .015, profile['head']), (profile['neck_x'], .015, .91), 'Chest')
    add('Cape', (0, -.075, profile['chest']), (0, -.115, .18), 'Chest')
    for side, sign in [('L', 1), ('R', -1)]:
        x = profile['stance'] * sign
        hip = (x * .72, .018, profile['hips'])
        knee = (x, .014, profile['legs'])
        ankle = (x * 1.12, -.012, .038)
        add('Thigh.' + side, hip, knee, 'Pelvis')
        add('Shin.' + side, knee, ankle, 'Thigh.' + side)
        add('Foot.' + side, ankle, (x * 1.15, .08, .019), 'Shin.' + side)
        if profile['arms']:
            shoulder = (profile['shoulder'] * sign, .015, profile['chest'])
            hand = (profile['shoulder'] * sign * 1.4, .135, profile['chest'] - .12)
            add('Arm.' + side, shoulder, hand, 'Chest')
    bpy.ops.object.mode_set(mode='OBJECT')
    character.parent = armature
    mod = character.modifiers.new('Festival Skin', 'ARMATURE')
    mod.object = armature
    mod.use_deform_preserve_volume = True
    for bone in data.bones:
        character.vertex_groups.new(name=bone.name)
    return armature


def weight_mesh(character, name, profile, height):
    for vertex in character.data.vertices:
        x, y, z = vertex.co / height
        side = 'L' if x >= 0 else 'R'
        w_head = smooth(profile['head'] - .02, profile['head'] + .055, z)
        w_arm = 0.0
        if profile['arms']:
            near_arm = smooth(profile['shoulder'] - .045, profile['shoulder'] + .04, abs(x))
            near_arm *= smooth(profile['hips'] - .018, profile['hips'] + .08, z)
            near_arm *= 1 - smooth(profile['chest'] + .025, profile['head'] + .01, z)
            w_arm = near_arm * smooth(-.07, .09, y)
        if name == 'pumpkin_imp' and x > .105 and y > .11 and .224 < z < .457:
            w_arm = max(w_arm, smooth(.11, .155, y) * smooth(.098, .15, x))
        if name == 'scarecrow' and side == 'R' and x < -.15:
            # The fork starts next to the boot, then runs outside the sleeve.
            stem = smooth(.145, .18, -x) * (1 - smooth(.105, .18, y))
            w_arm = max(w_arm, stem * (1 - smooth(.406, .49, z)))
            w_head *= 1 - w_arm

        leg = 1 - smooth(profile['leg_weight_end'] - .10, profile['leg_weight_end'], z)
        cape = (1 - smooth(profile['cape_y'] - .025, profile['cape_y'] + .037, y)) * smooth(.07, .18, z)
        cape *= 1 - smooth(profile['chest'] - .05, profile['chest'] + .05, z)
        side_distance = (1 - smooth(.035,.14, abs(abs(x) - profile['stance'])))
        leg *= max(1 - smooth(.075,.105,z), side_distance * (1 - cape))
        foot = 1 - smooth(.035, .071, z)
        shin = (1 - smooth(profile['legs'] - .022, profile['legs'] + .02, z)) * (1 - foot)
        thigh = max(0, 1 - foot - shin)
        free = 1 - w_head
        leg *= free * (1 - w_arm)
        arm = free * w_arm
        cape *= max(0, free - arm - leg)
        torso = max(0, 1 - w_head - arm - leg - cape)
        chest = smooth(profile['hips'] + .07, profile['chest'], z)
        weights = {
            'Head': w_head, 'Chest': torso * chest, 'Pelvis': torso * (1 - chest), 'Cape': cape,
            'Arm.' + side: arm, 'Thigh.' + side: leg * thigh,
            'Shin.' + side: leg * shin, 'Foot.' + side: leg * foot,
        }
        largest = sorted(((k,v) for k,v in weights.items() if v > .008), key=lambda item: -item[1])[:4]
        total = sum(value for _, value in largest)
        for bone, value in largest:
            character.vertex_groups[bone].add([vertex.index], value / total, 'REPLACE')


def ground_height(character):
    bpy.context.view_layer.update()
    posed = character.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = posed.to_mesh()
    minimum = min(vertex.co.z for vertex in mesh.vertices)
    posed.to_mesh_clear()
    return minimum


def rotate(bone, x=0, y=0, z=0):
    bone.rotation_mode = 'XYZ'
    bone.rotation_euler = tuple(map(radians, (x,y,z)))


def write_clips(armature, character, profile, name):
    scene = bpy.context.scene
    bones = armature.pose.bones
    for clip, frames in [('Idle',60),('Walk',36),('Run',24),('Jump',22)]:
        for frame in range(0, frames+1, 2):
            turn = sin(2*pi*frame/frames)
            bounce = sin(pi*frame/frames)
            walk = clip in ('Walk','Run')
            fast = clip=='Run'
            swing = (31 if fast else 19) * profile['step']/.26
            for bone in bones:
                bone.location = (0,0,0)
                rotate(bone)
            rotate(bones['Chest'], -4 if fast else -.7*turn, 0, (3 if walk else 1)*turn)
            rotate(bones['Head'], (-3 if clip=='Jump' else 1.8)*turn, 1.5*turn if not walk else 0)
            rotate(bones['Cape'], 7 if fast else (3 if clip=='Jump' else 1.8)*turn)
            for s,sign in [('L',1),('R',-1)]:
                stride=turn*sign
                rotate(bones['Thigh.'+s], swing*stride if walk else (14*sign*bounce if clip=='Jump' else .7*turn))
                rotate(bones['Shin.'+s], (max(0,stride)*(-32 if fast else -20)) if walk else (-22*bounce if clip=='Jump' else 0))
                rotate(bones['Foot.'+s], (max(0,-stride)*8) if walk else 0)
                if profile['arms']:
                    prop_arm = (name=='pumpkin_imp' and s=='L') or (name=='scarecrow' and s=='R')
                    rotate(bones['Arm.'+s], (1.8 if prop_arm else 7)*stride if walk else 4*bounce if clip=='Jump' else 0)
            armature.location.z = 0
            armature.location.z = -ground_height(character)
            for bone in bones:
                bone.keyframe_insert('rotation_euler', frame=frame, group=bone.name)
            armature.keyframe_insert('location', frame=frame)
        action = armature.animation_data.action
        action.name = clip
        track = armature.animation_data.nla_tracks.new()
        track.name = clip
        track.strips.new(clip, 0, action)
        track.mute = True
        armature.animation_data.action = None
    armature.location.z = 0
    for bone in bones:
        rotate(bone)
    scene.frame_set(0)


def main(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30
    bpy.context.scene.frame_start = 0
    bpy.ops.import_scene.gltf(filepath=str(SOURCE / f'npc_{name}_final.glb'))
    character, = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']
    character.name = name
    size = normalize(character)
    profile = PROFILES[name]
    armature = create_rig(character, profile, size)
    weight_mesh(character, name, profile, size)
    write_clips(armature, character, profile, name)
    bpy.ops.object.select_all(action='DESELECT')
    character.select_set(True)
    armature.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(REVIEW / f'{name}.glb'), use_selection=True,
                             export_format='GLB', export_animation_mode='NLA_TRACKS',
                             export_frame_range=False, export_image_format='JPEG', export_jpeg_quality=92)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE / f'{name}-motion.blend'))


if __name__ == '__main__':
    main(sys.argv[sys.argv.index('--')+1])
