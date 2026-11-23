"""Let the left little finger open fractionally before it meets/leaves the real shaft."""
import math
import bpy
from mathutils import Quaternion

def ease(a,b,x):
    x=max(0.,min(1.,(x-a)/(b-a)))
    return x*x*(3.-2.*x)

def apply(rig):
    scene=bpy.context.scene
    previous=rig.animation_data.action
    old_frame=scene.frame_current
    old_sub=scene.frame_subframe
    for clip,(begin,peak,hold,end) in {
        'mount':(32.,35.8,36.6,40.),
        'land':(7.,10.3,11.6,14.),
    }.items():
        action=bpy.data.actions[clip]
        rig.animation_data.action=action
        rig.animation_data.action_slot=action.slots[0]
        bones=[rig.pose.bones[name] for name in ('Pinky_L','PinkyMid_L')]
        # Snapshot key values first: rewriting a preceding Bezier key can alter its neighbor.
        frames=range(math.ceil(begin),math.floor(end)+1)
        values={}
        for frame in frames:
            scene.frame_set(frame)
            values[frame]=[bone.rotation_quaternion.copy() for bone in bones]
        for frame in frames:
            amount=ease(begin,peak,frame)*(1.-ease(hold,end,frame))
            if not amount:continue
            for bone,degrees,base in zip(bones,(-4.55,-1.45),values[frame]):
                corrected=base@Quaternion((0.,0.,1.),math.radians(degrees*amount))
                bone.rotation_quaternion=corrected.normalized()
                bone.keyframe_insert(data_path='rotation_quaternion',frame=frame,group=bone.name)
    rig.animation_data.action=previous
    if previous:rig.animation_data.action_slot=previous.slots[0]
    scene.frame_set(old_frame,subframe=old_sub)
