"""Motion of the park's real broom relative to the 1.76 m review avatar."""
import math
from mathutils import Matrix,Vector

def ease(a,b,t):
    q=max(0.,min(1.,(t-a)/(b-a)))
    return q*q*(3.-2.*q)

def handle_offset(progress):
    """Offset in the normalized rig space, shared by hand IK and playback."""
    out=Vector((-.155,.147,-.042))*(1.-ease(.35,.80,progress))
    out.x-=(.25/1.76)*(1.-ease(0,.22,progress))
    return out

PIVOT=Vector((-.001,-0.23,.550))
def swing_rotation(progress):
    """Pivot outward around the reaching hand so that the trailing leg can step over."""
    strength=ease(.16,0.27,progress)*(1-ease(0.45,0.65,progress))
    return (Matrix.Rotation(math.radians(36)*strength,3,"Z")@Matrix.Rotation(math.radians(-3)*strength,3,"X")).to_quaternion()
def prop_matrix(clip,t):
    u=t if clip=="mount" else 1.-t if clip=="land" else 1.
    at=Vector((0,.12,.818))+1.76*handle_offset(u)
    # Let the broom take shape below the open fingers, then lift it into their cradle.
    at.z-=.20*(1.-ease(.075,.16,u))
    pivot=1.76*(PIVOT+handle_offset(u))
    around=Matrix.Translation(pivot)@swing_rotation(u).to_matrix().to_4x4()@Matrix.Translation(-pivot)
    return around@Matrix.Translation(at)@Matrix.Rotation(-.22,4,"X")@Matrix.Rotation(math.pi,4,"Z")@Matrix.Scale(max(.0001,ease(0,.13,u)),4)

