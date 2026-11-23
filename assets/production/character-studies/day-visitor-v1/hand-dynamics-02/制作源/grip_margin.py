"""Keep moving fingertips on the outside of the park's wooden handle during transfers."""
import math
import bpy
from mathutils import Quaternion,Vector

def ease(a,b,x):
    x=max(0.,min(1.,(x-a)/(b-a)))
    return x*x*(3.-2.*x)

def apply(rig):
    scene=bpy.context.scene
    previous=rig.animation_data.action
    old_frame=scene.frame_current
    old_sub=scene.frame_subframe
    for clip,side,interval in [
        ('mount','L',(31.8,34.3,38.,41.)),
        ('land','L',(6.6,9.,13.2,15.6)),
        ('mount','R',(8.6,10.7,14.2,16.3)),
        ('land','R',(28.7,30.6,35.25,37.4)),
    ]:
        begin,peak,hold,end=interval
        action=bpy.data.actions[clip]
        rig.animation_data.action=action
        rig.animation_data.action_slot=action.slots[0]
        axes={}
        digits=['Index','Middle','Ring']+(['Pinky'] if side=='R' else [])
        mult=1 if side=='R' else -1
        for finger in digits:
            axes[f'{finger}_{side}']=Vector((.28,0.,mult)).normalized(),5.6
            axes[f'{finger}Mid_{side}']=Vector((.14,0.,mult)).normalized(),1.65
        frames=range(math.ceil(begin),math.floor(end)+1)
        before={}
        for frame in frames:
            scene.frame_set(frame)
            before[frame]={name:rig.pose.bones[name].rotation_quaternion.copy() for name in axes}
        for frame in frames:
            amount=ease(begin,peak,frame)*(1.-ease(hold,end,frame))
            for name,(axis,degrees) in axes.items():
                bone=rig.pose.bones[name]
                bone.rotation_quaternion=(before[frame][name]@Quaternion(axis,math.radians(degrees*amount))).normalized()
                bone.keyframe_insert(data_path='rotation_quaternion',frame=frame,group=bone.name)
    rig.animation_data.action=previous
    if previous:rig.animation_data.action_slot=previous.slots[0]
    scene.frame_set(old_frame,subframe=old_sub)
