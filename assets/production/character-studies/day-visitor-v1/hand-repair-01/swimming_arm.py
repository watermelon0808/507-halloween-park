"""Continuous rotations for the two arms of the swimmer. Coordinates are in armature space."""
import math
from mathutils import Vector, Matrix, Quaternion

def arm_frame(direction):
    along = direction.normalized()
    lateral = Vector((1, 0, 0))
    lateral = (lateral - along * along.dot(lateral)).normalized()
    return Matrix((lateral, along, lateral.cross(along))).transposed().to_quaternion()

def swim_arm(fk, sign, phase):
    side = "L" if sign == 1 else "R"
    theta = 2.0 * math.pi * phase
    c, s = math.cos(theta), math.sin(theta)
    # The elbow leads recovery above the shoulder and moves outward on the pull.
    # At the catch the arm opens almost straight, with the wrist below the elbow.
    outward = .36 + .19*(1-c)*.5 + .13*max(0, -s)**2
    upper_direction = Vector((sign*outward, -c, -s)).normalized()
    catch = (.5-.5*math.cos(theta-.30))**1.25
    recovery = max(0,-s)**2
    elbow_flex = math.radians(13 + 38*catch + 67*recovery)
    sweep = theta + elbow_flex
    lower_direction = Vector((sign*(.10+.12*(1-c)*.5-.18*recovery),
                              -math.cos(sweep), -math.sin(sweep))).normalized()
    for name, direction in (("UpperArm_"+side, upper_direction),("ForeArm_"+side,lower_direction)):
        bone=fk.data[name]
        rest_direction=(bone.tail_local-bone.head_local).normalized()
        rotation=arm_frame(direction) @ arm_frame(rest_direction).inverted()
        fk.set(name,rotation)
    # Only a small flexion relative to the forearm. Respect the shape/roll
    # of the neutral hand instead of aiming its palm at a fixed world axis.
    wrist = Quaternion(Vector((1,0,0)),math.radians(3+5*s)) @ rotation
    return rotation, wrist

