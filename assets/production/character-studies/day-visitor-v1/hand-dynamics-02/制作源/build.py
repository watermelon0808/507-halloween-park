"""Rebuild from the previous review .blend, with this directory as the working directory.

blender -b ../../手部复修/日间游客-手部复修.blend --factory-startup --python-exit-code 1 -P build.py -- ../游客复建 apply_finger_skin.py wrist_volume.py --weights finger_volume_weights.npz --digit-supports finger_volume.py --pinky pinky_clearance.py --transfer-grip grip_margin.py
"""
import argparse
from pathlib import Path
import runpy
import sys
import json
import bpy

p=argparse.ArgumentParser()
p.add_argument('output', type=Path)
p.add_argument('finger', type=Path)
p.add_argument('wrist',type=Path)
p.add_argument('--weights',type=Path)
p.add_argument('--digit-supports',type=Path)
p.add_argument('--pinky',type=Path)
p.add_argument('--transfer-grip',type=Path)
args=p.parse_args(sys.argv[sys.argv.index('--')+1:])
base=args.output.resolve()
base.parent.mkdir(exist_ok=True,parents=True)
rig=bpy.data.objects['VisitorRig']
arms=bpy.data.objects['VisitorArms']
body=bpy.data.objects['VisitorBody']
runpy.run_path(str(args.finger))['apply_finger_skin'](arms,args.weights or args.finger.with_name('finger_skin_weights.npz'))
runpy.run_path(str(args.wrist))['install'](rig, [arms,body])
if args.digit_supports:
    runpy.run_path(str(args.digit_supports))['support_knuckles'](rig,arms,1.0)
if args.pinky:
    runpy.run_path(str(args.pinky))['apply'](rig)
if args.transfer_grip:
    runpy.run_path(str(args.transfer_grip))['apply'](rig)
cross_control=[]
for pb in rig.pose.bones:
    for c in pb.constraints:
        if c.type=='COPY_ROTATION' and c.target==rig and c.target_space=='LOCAL' and c.owner_space=='LOCAL':
            cross_control.append([pb.name,c.subtarget,round(c.influence,7)])
assert len(cross_control)>=8
arms['visitor_joint_supports']=json.dumps(cross_control,separators=(',',':'))

# Fingers and wrists are rotation controls. Prevent a drag or scale in Pose Mode from
# elongating a finger or translating it out of its socket. The existing clips only rotate these bones.
for pb in rig.pose.bones:
    if pb.name.startswith(('Thumb','Index','Middle','Ring','Pinky','Hand_','ForeArm_')):
        pb.lock_location=(True,)*3
        pb.lock_scale=(True,)*3
supports=[b for b in rig.data.bones if 'Support' in b.name]
for bone in supports:
    bone.hide=True

scene=bpy.context.scene
original=rig.animation_data.action
rig.animation_data.action=bpy.data.actions['cast']
rig.animation_data.action_slot=rig.animation_data.action.slots[0]
scene.frame_start=1
scene.frame_end=round(rig.animation_data.action.frame_range.y)
scene.frame_set(11)
from mathutils import Vector
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            view=area.spaces.active
            view.region_3d.view_location=Vector((0,-.03,1.35))
            view.region_3d.view_distance=1.92
            view.region_3d.view_rotation=Vector((.2,4.8,-.30)).to_track_quat('-Z','Y')
            view.region_3d.view_perspective='ORTHO'
scene.name='日间游客 · 手部动态'
bpy.context.preferences.filepaths.save_version=0
bpy.ops.object.select_all(action='DESELECT')
for ob in (rig,arms,body):ob.select_set(True)
bpy.context.view_layer.objects.active=rig
bpy.ops.wm.save_as_mainfile(filepath=str(base.with_suffix('.blend')),compress=True)
op=bpy.ops.export_scene.gltf(filepath=str(base.with_suffix('.glb')),use_selection=True,export_format='GLB',
    export_animation_mode='ACTIONS',export_anim_single_armature=True,export_force_sampling=True,
    export_anim_slide_to_zero=True,export_optimize_animation_keep_anim_armature=True,
    export_animations=True,export_skins=True,export_all_influences=False,export_yup=True,export_materials='EXPORT',export_extras=True)
if op!={'FINISHED'}:raise RuntimeError(op)
print('EXPORTED',len(bpy.data.actions),len(rig.data.bones),len(arms.data.vertices))
