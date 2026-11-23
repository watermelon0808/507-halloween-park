"""Physical hand frames, independent phalange articulation and an opposed cylindrical grip.

All fitting math uses the rest-armature space, normalized to one body height. The
stored shaft samples are fitted to cross-sections of the park's actual walnut handle.
"""
import bisect
import math

from mathutils import Matrix, Quaternion, Vector
from broom_path import PIVOT,swing_rotation
from hand_landmarks import WRIST, FINGER_REST

FINGERS=("Thumb","Index","Middle","Ring","Pinky")
SEGMENTS=("", "Mid", "Tip")
# y, section center x, section center z, radius (includes collared sections).
SHAFT = [[-0.395, -0.001428, 0.590789, 0.01008], [-0.39, -0.001304, 0.589037, 0.010093], [-0.385, -0.00118, 0.587286, 0.010107], [-0.38, -0.001056, 0.585534, 0.01012], [-0.375, -0.000932, 0.583783, 0.010134], [-0.37, -0.000809, 0.582031, 0.010148], [-0.365, -0.00069, 0.58031, 0.01016], [-0.36, -0.000597, 0.578622, 0.010172], [-0.355, -0.000504, 0.57695, 0.010185], [-0.35, -0.00041, 0.575278, 0.010197], [-0.345, -0.000317, 0.573606, 0.010209], [-0.34, -0.000224, 0.571934, 0.010222], [-0.335, -0.000131, 0.570262, 0.010234], [-0.33, -3.8e-05, 0.568596, 0.010247], [-0.325, 3.7e-05, 0.566965, 0.010257], [-0.32, 0.0001, 0.56537, 0.010268], [-0.315, 0.000163, 0.563776, 0.010279], [-0.31, 0.000226, 0.562181, 0.01029], [-0.305, 0.000289, 0.560587, 0.010301], [-0.3, 0.000351, 0.558993, 0.010312], [-0.295, 0.000414, 0.557398, 0.010323], [-0.29, 0.000477, 0.555804, 0.010334], [-0.285, 0.00054, 0.554233, 0.010344], [-0.28, 0.000572, 0.552705, 0.010356], [-0.275, 0.000604, 0.5512, 0.010368], [-0.27, 0.000636, 0.549696, 0.01038], [-0.265, 0.000668, 0.548191, 0.010391], [-0.26, 0.0007, 0.546687, 0.010403], [-0.255, 0.000732, 0.545182, 0.01201], [-0.25, 0.000765, 0.543678, 0.010427], [-0.245, 0.000793, 0.542201, 0.010439], [-0.24, 0.000798, 0.540769, 0.011943], [-0.235, 0.000802, 0.539355, 0.010464], [-0.23, 0.000807, 0.53794, 0.010477], [-0.225, 0.000811, 0.536525, 0.011875], [-0.22, 0.000816, 0.535111, 0.010502], [-0.215, 0.00082, 0.533696, 0.010515], [-0.21, 0.000824, 0.532289, 0.011808], [-0.205, 0.000814, 0.530924, 0.01054], [-0.2, 0.000797, 0.52959, 0.010553], [-0.195, 0.000781, 0.528257, 0.010566], [-0.19, 0.000764, 0.526923, 0.010579], [-0.185, 0.000747, 0.52559, 0.010592], [-0.18, 0.00073, 0.524256, 0.010605], [-0.175, 0.000713, 0.522923, 0.010618], [-0.17, 0.00069, 0.52162, 0.010632], [-0.165, 0.000662, 0.52035, 0.010644], [-0.16, 0.000633, 0.51908, 0.010657], [-0.155, 0.000604, 0.51781, 0.01067], [-0.15, 0.000575, 0.516539, 0.010683], [-0.145, 0.000546, 0.515269, 0.010696], [-0.14, 0.000517, 0.513999, 0.010709], [-0.135, 0.000487, 0.512743, 0.010722], [-0.13, 0.000457, 0.511508, 0.010735], [-0.125, 0.000426, 0.510277, 0.010747], [-0.12, 0.000395, 0.509046, 0.01076], [-0.115, 0.000364, 0.507815, 0.010772], [-0.11, 0.000333, 0.506584, 0.010785], [-0.105, 0.000302, 0.505353, 0.010797], [-0.1, 0.000271, 0.504124, 0.01081], [-0.095, 0.000246, 0.502902, 0.010822], [-0.09, 0.000223, 0.501686, 0.010833], [-0.085, 0.0002, 0.500469, 0.010845], [-0.08, 0.000176, 0.499252, 0.010857], [-0.075, 0.000153, 0.498036, 0.010868], [-0.07, 0.000129, 0.496819, 0.01088], [-0.065, 0.000106, 0.495602, 0.010892], [-0.06, 8.3e-05, 0.494385, 0.010904], [-0.055, 7e-05, 0.493164, 0.010914], [-0.05, 6.2e-05, 0.491939, 0.010925], [-0.045, 5.3e-05, 0.490715, 0.010936], [-0.04, 4.4e-05, 0.489491, 0.010946], [-0.035, 3.5e-05, 0.488267, 0.010957], [-0.03, 2.6e-05, 0.487042, 0.010968], [-0.025, 1.8e-05, 0.485818, 0.010979], [-0.02, 9e-06, 0.484594, 0.010989], [-0.015, -0.0, 0.483373, 0.011], [-0.01, -0.0, 0.48216, 0.011008], [-0.005, -0.0, 0.480948, 0.011015]]
YS=[row[0] for row in SHAFT]
V=Vector

def rest_point(point,sign):
    return V((sign*point[0],point[1],point[2]))

def joint(finger,segment,side):
    return finger+SEGMENTS[segment]+"_"+side

def clamp(x,lo=0.,hi=1.):
    return max(lo,min(hi,x))

def section(y):
    i=clamp(bisect.bisect_right(YS,y)-1,0,len(SHAFT)-2)
    a,b=SHAFT[int(i):int(i)+2]
    t=clamp((y-a[0])/(b[0]-a[0]))
    center=V((a[1]+(b[1]-a[1])*t,y,a[2]+(b[2]-a[2])*t))
    axis=V((a[1]-b[1],a[0]-b[0],a[2]-b[2])).normalized()
    return center,axis,a[3]+(b[3]-a[3])*t

def cross_frame(long,radial):
    long=long.normalized()
    radial=radial-long*radial.dot(long)
    radial.normalize()
    normal=long.cross(radial)
    return Matrix((long,radial,normal)).transposed().to_quaternion()

def basis(sign):
    w=rest_point(WRIST,sign)
    roots=[rest_point(FINGER_REST[f][0],sign) for f in FINGERS[1:]]
    center=sum(roots,V())/4
    long=(center-w).normalized()
    radial=(roots[0]-roots[3])
    radial=(radial-long*radial.dot(long)).normalized()
    normal=sign*long.cross(radial)
    return center,long,radial,normal

def pointing(sign,direction,palm):
    _,forward,across,_=basis(sign)
    d=direction.normalized()
    p=(palm-d*palm.dot(d)).normalized()
    return cross_frame(d,sign*p.cross(d))@cross_frame(forward,across).inverted()

def relax_forearm(fk,side,hand):
    """Distribute axial rotation into the radius/ulna; preserve the wrist endpoint."""
    sign=1 if side=="L" else -1
    fore="ForeArm_"+side
    wrist="Hand_"+side
    axis=(fk.base(wrist)-fk.base(fore)).normalized()
    a=fk.rotation[fore]@basis(sign)[2]; b=hand@basis(sign)[2]
    a-=a.dot(axis)*axis; b-=b.dot(axis)*axis
    if a.length_squared<.018 or b.length_squared<.018: return
    a.normalize();b.normalize()
    amount=math.atan2(axis.dot(a.cross(b)),a.dot(b))
    # Extreme turns are shared with shoulder orientation, not imposed on a short cuff.
    fk.set(fore,Quaternion(axis,clamp(amount,-1.10,1.10)*.72)@fk.rotation[fore])

def grip_frame(side,offset=None,tilt=None,slide=0.):
    sign=1 if side=="L" else -1
    offset=offset if offset is not None else V()
    # Rear/forward hands straddle the binding. The knuckle rows run along the shaft.
    y=(-0.179+slide) if side=="L" else -.263
    center,axis,r=section(y)
    outside=V((sign,0,0))
    outside=(outside-axis*axis.dot(outside)).normalized()
    up=V((0,0,1));up=(up-axis*axis.dot(up)).normalized()
    angle=math.radians(-9)
    # At the MCP row, a slight inward cradle of the palm has already met the handle.
    outward=outside*math.cos(angle)+up*math.sin(angle)
    long=outside*math.sin(math.radians(19))-up*math.cos(math.radians(19))
    _,f,a,_=basis(sign)
    diagonal=math.radians(16 if side=="L" else 34)
    along=math.cos(diagonal)*long+math.sin(diagonal)*axis
    row=math.cos(diagonal)*axis-math.sin(diagonal)*long
    q=cross_frame(along,row)@cross_frame(f,a).inverted()
    knuckle=basis(sign)[0]-rest_point(WRIST,sign)
    wrist=center+offset+outward*(r+.0112) + up*.0035-q@knuckle
    roll=Quaternion(axis,math.radians(sign*(-50 if side=="L" else -46)))
    pivot=center+offset
    hand=pivot+roll@(wrist-pivot)
    posture=roll@q
    if tilt:
        hinge=PIVOT+offset
        return hinge+tilt@(hand-hinge),tilt@posture
    return hand,posture

def natural_hand(fk,side,clip,phase,gait,thrust,drawn,wave_lift):
    sign=1 if side=="L" else -1
    fore="ForeArm_"+side
    wrist="Hand_"+side
    axis=(fk.base(wrist)-fk.base(fore)).normalized()
    palm=V((-sign,-.14,-.06))
    distal=axis.lerp(V((sign*.035,-.13,-.98)).normalized(),.10 if gait else .22)
    q=pointing(sign,distal,palm)
    if clip=="cast":
        if side=="R":
            gather=pointing(sign,V((.35,-.33,.78)),V((.62,-.78,.15)))
            project=pointing(sign,V((-.10,-.61,.79)),V((.04,-.88,-.38)))
            q=q.slerp(gather,drawn*.72).slerp(project,thrust)
        else:
            gather=pointing(sign,V((.37,-.52,-.73)),V((-.38,-.83,.14)))
            q=q.slerp(gather,min(.72,drawn*.52+thrust*.59))
    elif clip=="wave" and side=="R" and wave_lift>0:
        wrist_swing=.37*math.sin(phase*math.tau*3)
        spread=pointing(sign,V((wrist_swing,-.08,.98)),V((.08,-.99,.05)))
        q=q.slerp(spread,wave_lift)
    elif clip=="swim":
        recovery=math.cos(phase*math.tau)
        palm=V((sign*.12,-.42-.36*recovery,-.88))
        q=pointing(sign,axis.lerp(V((sign*.09,-.90,-.25)),.35),palm)
    elif clip=="sit":
        q=pointing(sign,V((sign*.09,-.90,-.37)),V((-sign*.33,.05,-.95)))
    # Preserve a natural wrist crease even at the widest part of a wave or spell release.
    f=q@basis(sign)[1]
    angle=f.angle(axis)
    max_angle=math.radians(34 if clip=="wave" else 42)
    if angle>max_angle:
        q=f.rotation_difference(axis).slerp(Quaternion(),max_angle/angle)@q
    return q

def author_free(fk,side,hand,clip,phase,grip,thrust,wave_lift):
    sign=1 if side=="L" else -1
    _,forward,radial,normal=basis(sign)
    # Waving and casting have visibly spread open hands. During running the fingers
    # roll in progressively from the little finger instead of forming a rigid fist.
    spread=0.
    if clip=="wave" and side=="R":spread=wave_lift
    elif clip=="cast" and side=="R":spread=thrust*.87
    elif clip=="swim":spread=-.19
    elif clip=="run":spread=-.25
    for i,name in enumerate(FINGERS):
        rest=[rest_point(p,sign) for p in FINGER_REST[name]]
        if name=="Thumb":
            close=clamp(grip,.03,.95)
            axis_sets=[forward*.65+radial*.30+normal*.78,forward*.43-radial*.14+normal*.95,forward*.18-radial*.65+normal*.62]
            for s in range(3):
                limb=joint(name,s,side)
                vec=(rest[s+1]-rest[s]).normalized()
                neutral=(vec+.13*normal+.06*forward).normalized()
                open_thumb=(vec+.27*radial+.16*normal).normalized()
                desired=neutral.lerp(axis_sets[s].normalized(),close*.90).lerp(open_thumb,max(0,spread))
                parent=hand if s==0 else fk.rotation[joint(name,s-1,side)]
                target=hand@desired.normalized()
                q=(parent@vec).rotation_difference(target)@parent
                fk.set(limb,q)
            continue
        f=i-1
        flex=max(.02,grip)*[.82,.97,1.12,1.28][f]
        # Digits in the HM08 rest hand already have mild natural splay.
        spread_deg=[10.0,2.,-5.,-13.][f]*spread
        q=hand@Quaternion(normal,math.radians(sign*spread_deg))
        for s,coefficient in enumerate((50,71,42)):
            vec=(rest[s+1]-rest[s]).normalized()
            hinge=vec.cross(normal)
            if hinge.length_squared<.001: hinge=sign*-radial
            hinge.normalize()
            q=q@Quaternion(hinge,math.radians(coefficient*flex))
            fk.set(joint(name,s,side),q)

def around_handle(fk,side,offset,tilt=None):
    """Form each digit around the cylinder, tangent at the middle of each phalanx.

    The thumb approaches from the top; the other fingers curl underneath. Their
    longitudinal offsets follow the individual MCP row rather than targeting a
    single line on the shaft.
    """
    sign=1 if side=="L" else -1
    hand=fk.rotation["Hand_"+side]
    _,forward,radial,normal=basis(sign)
    for finger_index,name in enumerate(FINGERS):
        rest=[rest_point(v,sign) for v in FINGER_REST[name]]
        for s in range(3):
            limb=joint(name,s,side)
            start=fk.base(limb)
            hinge=PIVOT+offset
            local=hinge+tilt.inverted()@(start-hinge) if tilt else start
            center,axis,r=section(local.y-offset.y)
            center+=offset
            if tilt:
                center=hinge+tilt@(center-hinge)
                axis=tilt@axis
            n=start-center
            n-=axis*n.dot(axis);radius=n.length;n.normalize()
            tang=(-sign if name!="Thumb" else sign)*axis.cross(n)
            width=(.00515,.00460,.00395)[s]
            if name=="Pinky":width*=.79
            if name=="Thumb":width=(.0074,.00485,.00350)[s]
            safe=r+width
            inward=math.sqrt(max(0,1-clamp(safe/max(.001,radius))**2))
            d=tang*math.sqrt(max(0,1-inward*inward))-n*inward
            # A thumb traverses the web first, then the top of the handle on a slight diagonal.
            drift=([2.15,1.25,.70] if name=="Thumb" else [.40,.25,.12])[s]
            d=(d+axis*drift).normalized()
            vec=(rest[s+1]-rest[s]).normalized()
            if name=="Thumb":
                parent=hand if s==0 else fk.rotation[joint(name,s-1,side)]
                q=(parent@vec).rotation_difference(d)@parent
            else:
                q=cross_frame(d,axis)@cross_frame(vec,radial).inverted()
            fk.set(limb,q)

def pose(fk,side,clip,phase,gait,grip,thrust,drawn,wave_lift):
    hand=grip_frame(side)[1] if clip=="broom" else natural_hand(fk,side,clip,phase,gait,thrust,drawn,wave_lift)
    relax_forearm(fk,side,hand)
    fk.set("Hand_"+side,hand)
    if clip=="broom":
        around_handle(fk,side,V())
    else:author_free(fk,side,hand,clip,phase,grip,thrust,wave_lift)

def blend_grip(fk,side,offset,reach,close,progress,counterbalance):
    sign=1 if side=="L" else -1
    key=lambda n:n+"_"+side
    current=fk.head[key("Hand")].copy()
    old_hand=fk.rotation[key("Hand")].copy()
    old_pose={joint(n,s,side):fk.poses[joint(n,s,side)].rotation_quaternion.copy() for n in FINGERS for s in range(3)}
    tilt=swing_rotation(progress)
    # Slide the rear palm along the wood to keep clear of the raised knee.
    advance=clamp((progress-0.54)/.15)
    leave=clamp((0.96-progress)/.10)
    advance=advance*advance*(3.-2.*advance)*leave*leave*(3.-2.*leave)
    target,hold=grip_frame(side,offset,tilt,-0.008*advance)
    lift=math.sin(math.pi*reach)
    clearance=V((sign*.034,-.102,.058))*lift + V((sign*.016,-.012,.044))*reach*(1.-close)
    clearance+=V((0.13,-0.09,0.03))*counterbalance
    shoulder=fk.head[key("UpperArm")]
    elbow=fk.head[key("ForeArm")]
    arm_axis=(current-shoulder).normalized()
    pole=elbow-shoulder
    pole=(pole-arm_axis*pole.dot(arm_axis)).normalized()
    goal=V((sign,.50 if side=="L" else .40,-.40)).normalized()
    pole=pole.lerp(goal,reach).normalized()
    fk.chain(key("UpperArm"),key("ForeArm"),key("Hand"),current.lerp(target,reach)+clearance,pole)
    hand=old_hand.slerp(hold,reach)
    relax_forearm(fk,side,hand)
    fk.set(key("Hand"),hand)
    curl=clamp(reach/.41)
    curl=curl*curl*(3-2*curl)
    if not curl:return
    around_handle(fk,side,offset,tilt)
    for name,q in old_pose.items():
        p=fk.poses[name]
        p.rotation_quaternion=q.slerp(p.rotation_quaternion,curl)
