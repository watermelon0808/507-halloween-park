"""Bind the approved four-view guest in Blender 5.2 and bake in-place gameplay clips.

Run from this folder:
blender -b --factory-startup --python-exit-code 1 -P 手部绑定与动作.py -- ../动作审核/人物精修原模.blend 日间游客-手部复修.blend 日间游客-手部复修.glb --materials ../动作审核/材质/apply.py
"""
import argparse
import heapq
import math
import runpy
import sys
from collections import defaultdict
from pathlib import Path

import bpy
sys.path.insert(0, str(Path(__file__).resolve().parent))
import hand_pose
from broom_path import handle_offset
from shirt_stability import support_cloth
from swimming_arm import swim_arm
from hand_landmarks import WRIST, HAND_TAIL, FINGER_REST
from mathutils import Matrix, Quaternion, Vector


HEIGHT = 1.76
FPS = 24
T = math.tau
V = Vector
I = Quaternion


def smooth(lo, hi, x):
    t = max(0, min(1, (x - lo) / (hi - lo)))
    return t * t * (3 - 2 * t)


def rot(axis, degrees):
    return Quaternion(axis, math.radians(degrees))


def components(mesh, coords):
    """Chart joins from the source carry duplicated points. Keep UVs while finding anatomical parts."""
    parents = list(range(len(coords)))

    def root(i):
        while parents[i] != i:
            parents[i] = parents[parents[i]]
            i = parents[i]
        return i

    seen = {}
    for i, p in enumerate(coords):
        key = tuple(round(x, 5) for x in p)
        if key in seen:
            parents[root(i)] = root(seen[key])
        seen[key] = i
    for e in mesh.edges:
        a, b = e.vertices
        parents[root(b)] = root(a)
    groups = defaultdict(list)
    for i in range(len(coords)):
        groups[root(i)].append(i)
    return sorted(groups.values(), key=lambda group: min(tuple(round(v, 5) for v in coords[i]) for i in group))


FINGERS = {
    'Thumb':  ((.250,-.036,.531), (.252,-.048,.518), (.253,-.057,.500)),
    'Index':  ((.279,-.036,.506), (.285,-.040,.487), (.285,-.043,.470)),
    'Middle': ((.279,-.022,.503), (.281,-.025,.479), (.279,-.025,.460)),
    'Ring':   ((.271,-.011,.502), (.274,-.011,.480), (.269,-.013,.464)),
    'Pinky':  ((.263,.000,.502),  (.267,.004,.485),  (.261,.004,.470)),
}


def build_rig():
    data = bpy.data.armatures.new("DayVisitorSkeleton")
    rig = bpy.data.objects.new("VisitorRig", data)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")

    def bone(name, a, b, parent=None):
        eb = data.edit_bones.new(name)
        eb.head, eb.tail = V(a), V(b)
        if parent is not None:
            eb.parent = data.edit_bones[parent]
            eb.use_connect = (eb.parent.tail - eb.head).length < .00001
        return eb

    bone("Root", (0,0,0), (0,-.04,0)).use_deform=False
    bone("Hips", (0,.017,.500), (0,.018,.570),"Root")
    bone("Spine", (0,.018,.570), (0,.023,.689), "Hips")
    bone("Chest", (0,.023,.689), (0,.022,.801), "Spine")
    bone("Neck", (0,.022,.801), (0,.020,.854), "Chest")
    bone("Head", (0,.020,.854), (0,.015,.995), "Neck")
    for sign, side in [(1, 'L'),(-1,'R')]:
        def mirrored(p): return (p[0]*sign, p[1], p[2])
        def limb(name,a,b,parent):
            bone(name+'_'+side, mirrored(a), mirrored(b), parent if parent in {'Hips','Chest'} else parent+'_'+side)
        shp=(.102,.028,.787); el=(.182,.031,.645); wr=WRIST
        limb("Shoulder",(0,.022,.784),shp,"Chest")
        limb("UpperArm",shp,el,"Shoulder")
        limb("ForeArm",el,wr,"UpperArm")
        limb("Hand",wr,HAND_TAIL,"ForeArm")
        for finger,(a,b,c,d) in FINGER_REST.items():
            limb(finger,a,b,"Hand")
            limb(finger+"Mid",b,c,finger)
            limb(finger+"Tip",c,d,finger+"Mid")
        th=(.053,.016,.494); knee=(.058,.008,.290); ankle=(.059,.037,.065)
        limb("Thigh",th,knee,"Hips")
        limb("Shin",knee,ankle,"Thigh")
        limb("Foot",ankle,(.067,-.035,.028),"Shin")
        limb("Toe",(.067,-.035,.028),(.078,-.080,.020),"Foot")
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def blend(a,b,t):
    weights={k:x*(1-t) for k,x in a.items()}
    for k,x in b.items(): weights[k]=weights.get(k,0)+x*t
    return weights


def point_distance(p,a,b):
    d=b-a
    t=max(0,min(1,(p-a).dot(d)/d.length_squared))
    return (p-(a+t*d)).length,t


def sleeve_cuff_distance(mesh,coords,shirt_ids):
    """Match fabric and skin at both cuffs, with falloff measured along the cloth surface."""
    shirt=set(shirt_ids)
    uses=defaultdict(int)
    for face in mesh.polygons:
        if face.vertices[0] in shirt:
            for edge in face.edge_keys: uses[edge]+=1
    graph=defaultdict(list);seeds=set()
    for (a,b),count in uses.items():
        length=(coords[a]-coords[b]).length
        graph[a].append((b,length));graph[b].append((a,length))
        for i in (a,b):
            p=coords[i]
            # The mesh closes its cuffs with a thin inner fold, so the hem is a ring within the
            # watertight cloth. Its slant follows the original 30 degree A-pose upper arm.
            hem_height=.655+.65*(abs(p.x)-.121)
            if abs(p.x)>.108 and abs(p.z-hem_height)<.0065:
                seeds.add(i)
    if len(seeds)<12:
        raise RuntimeError("Could not locate both sleeve hems")
    distance={i:0. for i in seeds}
    queue=[(0.,i) for i in seeds];heapq.heapify(queue)
    while queue:
        current,i=heapq.heappop(queue)
        if current>distance[i] or current>.14:continue
        for nb,edge in graph[i]:
            new=current+edge
            if new<distance.get(nb,float('inf')):
                distance[nb]=new;heapq.heappush(queue,(new,nb))
    return distance


def weights(kind, p):
    x,y,z = p
    side = 'L' if x>0 else 'R'
    x=abs(x)
    def w(name): return {name:1}
    def limb(name): return w(name+"_"+side)
    if kind == "arm":
        upper=blend(limb("ForeArm"),limb("UpperArm"),smooth(.618,.672,z))
        arm=blend(limb("Hand"),upper,smooth(.525,.553,z))
        if z<.544:
            pt=V((x,y,z)); candidates=[]
            for finger,(a,b,c) in FINGERS.items():
                a,b,c=V(a),V(b),V(c)
                d,t=point_distance(pt,a,b)
                e,u=point_distance(pt,b,c)
                candidates.append((min(d,e),finger,t if d<=e else 1+u))
            d,finger,along=min(candidates)
            take=(1-smooth(.010,.020,d))*smooth(-.001,.36,along)
            digit=blend(limb(finger),limb(finger+"Tip"),smooth(.77,1.25,along))
            arm=blend(arm,digit,take)
        return arm
    if kind == "leg":
        return blend(limb("Foot"),blend(limb("Shin"),limb("Thigh"),smooth(.258,.324,z)),smooth(.058,.086,z))
    if kind == "shoe":
        return blend(limb("Foot"),limb("Toe"),1-smooth(-.06,-.017,y))
    if kind == "head":
        return blend(blend(w("Chest"),w("Neck"),smooth(.786,.824,z)),w("Head"),smooth(.820,.861,z))
    if kind == "shorts":
        # The hem of each leg follows its own thigh; only the high central crotch spans both legs.
        legs=blend(limb("Thigh"),limb("Shin"),1-smooth(.270,.327,z))
        across=smooth(.392,.475,z)*(1-smooth(0,.039,x))*.45
        legs=blend(legs,w("Thigh_"+("R" if side=="L" else "L")),across)
        return blend(legs,w("Hips"),smooth(.401+.028*smooth(.02,.065,x),.518,z))
    spine=blend(blend(w("Hips"),w("Spine"),smooth(.554,.625,z)),w("Chest"),smooth(.65,.737,z))
    # Sleeve vertices sit below the shoulder and overlap independently modelled upper arms.
    edge=smooth(.082,.118,x)*smooth(.635,.674,z)
    shoulder=blend(limb("Shoulder"),limb("UpperArm"),smooth(.085,.137,x))
    return blend(spine,shoulder,edge)


def bind(mesh_obj,rig):
    mat=mesh_obj.matrix_world.copy()
    mesh_obj.data.transform(mat)
    mesh_obj.matrix_world=Matrix.Identity(4)
    coords=[v.co.copy() for v in mesh_obj.data.vertices]
    groups=components(mesh_obj.data,coords)
    if len(groups)!=37:
        raise ValueError(f"Unexpected topology for approved visitor: {len(groups)} components")
    vg={b.name:mesh_obj.vertex_groups.new(name=b.name) for b in rig.data.bones}
    arm_verts=set()
    for group in groups:
        vs=[coords[i] for i in group]
        minz=min(p.z for p in vs); maxz=max(p.z for p in vs)
        if minz>.75: kind="head"
        elif minz>.42 and max(abs(p.x) for p in vs)>.23: kind="arm"
        elif minz>.47: kind="shirt"
        elif minz>.30: kind="shorts"
        elif maxz>.29: kind="leg"
        else: kind="shoe"
        if kind=="arm": arm_verts.update(group)
        cuff=sleeve_cuff_distance(mesh_obj.data,coords,group) if kind=="shirt" else {}
        for i in group:
            skin=weights(kind,coords[i])
            if i in cuff:
                fabric_follow=1-smooth(.022,.13,cuff[i])
                skin=blend(skin,weights("arm",coords[i]),fabric_follow)
            if kind=="shirt":
                skin=support_cloth(skin,coords[i])
            pairs=sorted(skin.items(),key=lambda kv:-kv[1])
            pairs=[(k,w) for k,w in pairs if w>=.008][:4]
            total=sum(v for _,v in pairs)
            for name,value in pairs: vg[name].add([i],value/total,"REPLACE")
    assert len(arm_verts)==822
    mesh_obj.name="VisitorBody"
    mesh_obj.parent=rig
    modifier=mesh_obj.modifiers.new("Visitor skin","ARMATURE"); modifier.object=rig
    bpy.ops.object.select_all(action='DESELECT')
    mesh_obj.select_set(True); bpy.context.view_layer.objects.active=mesh_obj
    for vert in mesh_obj.data.vertices: vert.select=vert.index in arm_verts
    for e in mesh_obj.data.edges: e.select=all(i in arm_verts for i in e.vertices)
    for f in mesh_obj.data.polygons: f.select=all(i in arm_verts for i in f.vertices)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.context.tool_settings.mesh_select_mode=(True,False,False)
    bpy.ops.mesh.separate(type="SELECTED")
    bpy.ops.object.mode_set(mode="OBJECT")
    arms=next(o for o in bpy.context.scene.objects if o.type=="MESH" and o!=mesh_obj)
    arms.name="VisitorArms"
    assert len(arms.data.vertices)==822 and arms.parent==rig
    # Give the individually rigged fingers a rounded contour at playable close-up distances.
    # The skin just inside the closed cloth cuff tapers slightly to avoid poking through it.
    for vert in arms.data.vertices:
        x,y,z=vert.co
        sign=1 if x>0 else -1
        collar=.655+.65*(abs(x)-.121)
        t=smooth(collar-.010,collar+.014,z)
        if t and z>.634:
            cx=sign*(.102+(.787-z)*.563)
            vert.co.x=cx+(x-cx)*(1-.17*t)
            vert.co.y=.029+(y-.029)*(1-.17*t)
    for face in arms.data.polygons:
        face.use_smooth=True
    refine=arms.modifiers.new("Finger and forearm contour","SUBSURF")
    refine.levels=1
    arms.modifiers.move(len(arms.modifiers)-1,0)
    bpy.context.view_layer.objects.active=arms
    bpy.ops.object.modifier_apply(modifier=refine.name)
    return [mesh_obj,arms]


class FK:
    def __init__(self,rig):
        self.rig=rig
        self.data=rig.data.bones
        self.poses=rig.pose.bones
        self.rotation={}
        self.head={}
        self.offset=V((0,0,0))

    def base(self,name):
        bone=self.data[name]
        if bone.parent is None: return bone.head_local.copy()
        parent=bone.parent
        result=self.head[parent.name]+self.rotation[parent.name]@(bone.head_local-parent.head_local)
        return result+self.offset if name=="Hips" else result

    def set(self,name,rotation):
        bone=self.data[name]
        self.head[name]=self.base(name)
        self.rotation[name]=rotation
        parent=self.rotation[bone.parent.name] if bone.parent else I()
        rest=bone.matrix_local.to_quaternion()
        orient=(rest.inverted()@parent.inverted()@rotation@rest).normalized()
        pose=self.poses[name]
        if pose.rotation_quaternion.dot(orient)<0: orient.negate()
        pose.rotation_quaternion=orient
        if name=="Hips": pose.location=rest.inverted()@self.offset

    def chain(self,upper,lower,end,target,pole,soft=0.):
        a=self.base(upper)
        ub,lb=self.data[upper],self.data[lower]
        u=ub.tail_local-ub.head_local; l=lb.tail_local-lb.head_local
        ru,rl=u.length,l.length
        aim=(target-a).normalized()
        d=min(ru+rl-.00001,max(abs(ru-rl)+.00001,(target-a).length))
        if soft:
            start=ru+rl-soft
            distance=(target-a).length
            if distance>start:
                d=start+soft*(1-math.exp(-(distance-start)/soft))
        proj=(ru**2+d**2-rl**2)/(2*d)
        orth=(pole-aim*aim.dot(pole)).normalized()
        hinge=a+aim*proj+orth*math.sqrt(max(0,ru*ru-proj*proj))
        upper_q=u.rotation_difference(hinge-a)
        self.set(upper,upper_q)
        lower_q=(upper_q@l).rotation_difference(a+aim*d-hinge)@upper_q
        self.set(lower,lower_q)
        return lower_q


def pulse(t,start,peak,end): return smooth(start,peak,t)*(1-smooth(peak,end,t))


# Seat the loose trousers on the wood and reach toward the forward handhold.
RIDE_HEIGHT=0.0862
RIDE_SHIFT=-0.049

def sample(fk,clip,t):
    theta=t*T
    wave=math.sin(theta)
    orbit=math.cos(theta)
    gait=clip in {"walk","run"}
    fast=clip=="run"
    sway=wave if gait else 0
    breathing=wave*.8
    compress=0.
    curl=.15
    if clip=="jump":
        compress=.065*pulse(t,0,.16,.27)+.065*pulse(t,.68,.81,1)
    drawn=pulse(t,0,.32,.61) if clip=="cast" else 0
    thrust=smooth(.34,.53,t)*(1-smooth(.70,1,t)) if clip=="cast" else 0
    swimming=clip=="swim"
    chest_lean=(5 if gait else 0)+(9 if fast else 0)+(42 if clip=="broom" else 0)+(74 if swimming else 0)
    chest_lean+=compress*148+drawn*3+thrust*8
    hip_depth=.008 if clip=="idle" else .012
    if gait: hip_depth=(.024 if fast else .017)+(.014 if fast else .008)*math.cos(2*theta)
    seat=clip in {"broom","sit"}
    if seat: hip_depth=.004 if clip=="broom" else .022
    fk.offset=V((.008*sway,0,-compress-hip_depth+.0018*breathing))
    if clip=="broom":fk.offset+=V((0,RIDE_SHIFT,RIDE_HEIGHT))
    fk.set("Root",I())
    fk.set("Hips",rot((0,0,1),4*sway)@rot((0,1,0),2*sway)@rot((1,0,0),chest_lean*(.90 if swimming else .3)))
    fk.set("Spine",rot((0,0,1),-2*sway+drawn*7-thrust*6)@rot((1,0,0),chest_lean*(.97 if swimming else .65)+breathing))
    fk.set("Chest",rot((0,0,1),-6*sway+drawn*14-thrust*15)@rot((1,0,0),chest_lean+breathing))
    fk.set("Neck",rot((0,0,1),-2*sway+3*drawn)@rot((1,0,0),chest_lean*.6))
    fk.set("Head",rot((0,0,1),-1*sway+.7*wave)@rot((1,0,0),chest_lean*(.55 if swimming else .18)+.6*breathing))
    for sign,side in [(1,'L'),(-1,'R')]:
        def bone(n): return n+"_"+side
        ph=(t+(0 if sign==1 else .5))%1
        stride=.18 if fast else .128
        step=math.cos(ph*T)
        wrist=V((sign*.149,-.028,.496))+fk.offset
        ankle=V((sign*.062,.033,.065))
        pitch=0.
        grip=curl
        if gait:
            # A planted foot travels backwards at a constant speed relative to the hips.
            # Both derivatives match at toe-off and heel-strike; the recovery arc does the reversing.
            u=2*(ph-.5)
            travel=(-1+4*ph) if ph<=.5 else (1+2*u-12*u*u+8*u*u*u)
            ankle.y+=stride*travel
            # Each foot is flat through stance, then clears the ground on the recovery arc.
            lift=math.sin(math.pi*max(0,ph-.5)*2)**1.45
            ankle.z+=lift*(.125 if fast else .062)
            # A small toe-up at heel strike, heel-up as the swing begins.
            pitch=7*step if ph<.5 else -13*lift+7*step
            ankle.z+=max(0,-pitch)*.0009
            wrist.y+=(.145 if fast else .085)*step
            wrist.z+=(.105 if fast else .032)*(.55-.45*step)
            if fast: wrist.y-=.055; grip=.57
        if clip=="jump":
            air=pulse(t,.16,.48,.76)
            ankle.z+=air*(.09 if sign==1 else .06)
            ankle.y+=air*(.035 if sign==1 else -.042)
            wrist.y+=compress*.6-air*.078
            wrist.x+=sign*air*.043
            wrist.z+=air*.14
            grip=.22; pitch=-13*air
        if seat:
            if clip=="broom":
                ankle=V((sign*.110,.086+RIDE_SHIFT,.244+RIDE_HEIGHT))
                wrist=hand_pose.grip_frame(side)[0]
                grip=.90; pitch=-19
            else:
                ankle=V((sign*.075,-.172,.249))
                wrist=V((sign*.123,-.128,.579))
                grip=.24
        if swimming:
            ankle=V((sign*.061,.386+.016*step,.370+.052*step))
            wrist=V((sign*(.15+.060*math.cos(ph*T)),-.290-.196*math.sin(ph*T),.58+.089*math.cos(ph*T)))
            pitch=-57; grip=.13
        if clip=="cast":
            if side=='R':
                wrist+=V((-.025,-.064,.13))*drawn
                wrist+=V((.045,-.253,.226))*thrust
                grip=.18+.58*drawn-.16*thrust
            else:
                wrist+=V((.042,-.105,.10))*drawn+V((.071,-.039,.062))*thrust
                grip=.18+.32*drawn
        if clip=="wave" and side=="R":
            lift=smooth(0,.28,t)*(1-smooth(.74,1,t))
            wrist+=V((-.113+.016*math.sin(3*theta),-.084,.353))*lift
            grip=.10*(1-lift)
        fk.set(bone("Shoulder"),rot((0,0,1),-2*sway-sign*(6 if clip=="broom" else 0))@rot((0,1,0),sign*(2*(drawn+thrust)+(18 if clip=="broom" else 0)))@rot((1,0,0),chest_lean*.6))
        lift=smooth(0,.28,t)*(1-smooth(.74,1,t)) if clip=="wave" and side=="R" else 0.
        if swimming:
            _,water_hand=swim_arm(fk,sign,ph)
            fk.set(bone("Hand"),water_hand)
            hand_pose.author_free(fk,side,water_hand,clip,ph,grip,thrust,lift)
        else:
            pole=V((sign,.50 if side=="L" else .40,-.40)) if clip=="broom" else V((sign*.20,1,.02))
            if lift: pole=pole.lerp(V((sign*.26,.10,-.95)),lift)
            fk.chain(bone("UpperArm"),bone("ForeArm"),bone("Hand"),wrist,pole,soft=0. if clip=="broom" else .026)
            hand_pose.pose(fk,side,clip,ph,gait,grip,thrust,drawn,lift)
        fk.chain(bone("Thigh"),bone("Shin"),bone("Foot"),ankle,V((sign*.04,-1,0)))
        foot=rot((1,0,0),-pitch)
        fk.set(bone("Foot"),foot)
        fk.set(bone("Toe"),foot@rot((1,0,0),min(0,pitch)*.55))


def transfer(fk,clip,t,ground_lift=0.):
    # Author mount and landing as explicit actions, with separate reach, weight transfer,
    # lift and leg recovery. World translation and the broom prop remain independent.
    keys=([(.0,"idle",.0),(.22,"cast",.30),(.29,"jump",.14),(0.62,"broom",.0),(1.,"broom",.16)]
          if clip=="mount" else
          [(.0,"broom",.0),(0.38,"broom",.17),(.71,"jump",.12),(.79,"jump",.05),(1.,"idle",.0)])
    i=next(i for i in range(len(keys)-1) if t<=keys[i+1][0]+.00001)
    a,ac,at=keys[i];b,bc,bt=keys[i+1]
    sample(fk,ac,at)
    first={p.name:p.rotation_quaternion.copy() for p in fk.rig.pose.bones}
    hips=fk.poses["Hips"].location.copy()
    sample(fk,bc,bt)
    factor=smooth(a,b,t)
    for p in fk.rig.pose.bones:
        p.rotation_quaternion=first[p.name].slerp(p.rotation_quaternion,factor)
    progress=t if clip=="mount" else 1-t
    # Rise onto the saddle before the near knee goes over the wood.
    rider_fraction=(1-factor)*(ac=="broom")+factor*(bc=="broom")
    climb=smooth(.34,.66,progress)-rider_fraction
    arc=smooth(.26,.45,progress)*(1-smooth(.64,.82,progress))
    support=V((0,RIDE_SHIFT*climb-.021*arc,ground_lift+RIDE_HEIGHT*climb+0.038*arc+0.003*pulse(progress,.72,.87,1.)))
    local_z=fk.data["Hips"].matrix_local.to_quaternion().inverted()@support
    fk.poses["Hips"].location=hips.lerp(fk.poses["Hips"].location,factor)+local_z

    # Reconstruct armature-space frames after interpolation. Both rider and review prop now share
    # the same handle trajectory: the near hand catches it at the side before the rider steps over.
    fk.offset=fk.data["Hips"].matrix_local.to_quaternion()@fk.poses["Hips"].location
    for p in fk.poses:
        bn=fk.data[p.name]
        rest=bn.matrix_local.to_quaternion()
        parent=fk.rotation[bn.parent.name] if bn.parent else I()
        fk.head[p.name]=fk.base(p.name)
        fk.rotation[p.name]=parent@rest@p.rotation_quaternion@rest.inverted()
    handle=handle_offset(progress)
    for sign,side in [(-1,'R'),(1,'L')]:
        def joint(name):return name+"_"+side
        reach=smooth(.025,.24,progress) if side=="R" else smooth(0.42,0.75,progress)
        close=smooth(.13,.31,progress) if side=="R" else smooth(0.63,0.85,progress)
        # The free hand opens away from the body before reaching for the rear grip.
        counterbalance=pulse(progress,.25,.46,.70) if side=="L" else 0.
        if not reach and not counterbalance:continue
        hand_pose.blend_grip(fk,side,handle,reach,close,progress,counterbalance)
        # Clear the incoming shaft with the nearer leg before settling into the seat.
        swing=smooth(.16,.38,progress)*(1-smooth(.54,0.81,progress)) if side=='R' else 0.
        if swing:
            over=smooth(0.36,0.52,progress)
            at=fk.head[joint("Foot")]+V((-0.22*over,0.15+.07*over,0.36))*swing
            foot=fk.rotation[joint("Foot")].copy()
            hip=fk.head[joint("Thigh")]
            delta=(fk.head[joint("Foot")]-hip).normalized()
            pole=fk.head[joint("Shin")]-hip
            pole=(pole-delta*pole.dot(delta)).normalized()
            # Rotate through a stable bend plane while the heel travels behind the rider.
            aim=(at-hip).normalized()
            pole_axis=V((1.,-0.3*over,-.08)).normalized()
            desired=aim.cross(pole_axis).normalized()
            weight=smooth(0,.45,swing)
            pole=pole.lerp(desired,weight).normalized()
            fk.chain(joint("Thigh"),joint("Shin"),joint("Foot"),at,pole)
            upper,lower=joint("Thigh"),joint("Shin")
            ru=fk.data[upper].tail_local-fk.data[upper].head_local
            rl=fk.data[lower].tail_local-fk.data[lower].head_local
            u=fk.rotation[upper]@ru; l=fk.rotation[lower]@rl
            axis=u.cross(l).normalized()
            raxis=ru.cross(rl).normalized()
            for part,rest,direction in ((upper,ru,u),(lower,rl,l)):
                q=hand_pose.cross_frame(direction,axis)@hand_pose.cross_frame(rest,raxis).inverted()
                fk.set(part,fk.rotation[part].slerp(q,weight))
            fk.set(joint("Foot"),foot@rot((1,0,0),-22*swing))
    settle=smooth(.78,1.,progress)
    if settle:
        through={p.name:p.rotation_quaternion.copy() for p in fk.poses}
        shift=fk.poses["Hips"].location.copy()
        sample(fk,"broom",0.)
        for p in fk.poses:
            p.rotation_quaternion=through[p.name].slerp(p.rotation_quaternion,settle)
        fk.poses["Hips"].location=shift.lerp(fk.poses["Hips"].location,settle)


def bake(rig):
    frames={"idle":64,"walk":24,"run":17,"jump":26,"cast":30,"broom":48,"sit":48,"swim":33,"wave":41,"mount":48,"land":39}
    for name,count in frames.items():
        rig.animation_data_create()
        action=bpy.data.actions.new(name)
        rig.animation_data.action=action
        fk=FK(rig)
        for frame in range(1,count+2):
            phase=(frame-1)/count
            if name in {"mount","land"}: transfer(fk,name,phase)
            else: sample(fk,name,phase)
            for p in rig.pose.bones:
                p.keyframe_insert(data_path="rotation_quaternion",frame=frame,group=p.name)
                if p.name=="Hips": p.keyframe_insert(data_path="location",frame=frame,group=p.name)
        action.use_fake_user=True
    rig.animation_data.action=bpy.data.actions["idle"]
    bpy.context.scene.frame_set(1)


def correct_ground_contact(rig,body):
    """Correct the small change of sole height caused by foot roll and knee blending."""
    graph=bpy.context.evaluated_depsgraph_get()
    foot_groups={g.index for g in body.vertex_groups if g.name.startswith(("Toe_","Foot_"))}
    sole=[v.index for v in body.data.vertices if v.co.z<.045/HEIGHT and any(g.group in foot_groups for g in v.groups)]
    hips=rig.pose.bones["Hips"]
    up=rig.data.bones["Hips"].matrix_local.to_quaternion().inverted()@V((0,0,1))
    for name in ("idle","walk","run","jump","mount","land"):
        action=bpy.data.actions[name]
        rig.animation_data.action=action
        rows=[]
        frames=int(action.frame_range[1])-1
        for f in range(1,frames+2):
            bpy.context.scene.frame_set(f)
            evaluated=body.evaluated_get(graph)
            lowest=min((evaluated.matrix_world@evaluated.data.vertices[i].co).z for i in sole)
            # The jump/transfer phase already deliberately lifts the feet.
            delta=-lowest if name in ("idle","walk","run") else max(0,-lowest)
            rows.append((f,hips.location.copy()+delta*up,delta))
        for frame,translation,delta in rows:
            if name in ("mount","land") and delta>0.:
                transfer(FK(rig),name,(frame-1)/frames,delta)
                for bone in rig.pose.bones:
                    if bone.name.split("_")[0] not in {"Root","Hips","Spine","Chest","Head","Neck","Thigh","Shin","Foot","Toe"}:
                        bone.keyframe_insert(data_path="rotation_quaternion",frame=frame,group=bone.name)
            hips.location=translation
            hips.keyframe_insert(data_path="location",frame=frame,group="Hips")
    rig.animation_data.action=bpy.data.actions["idle"]
    bpy.context.scene.frame_set(1)


def ease_transfer_fingers(rig):
    """Integrate hand closure over a short exposure to avoid hunting around an approaching prop."""
    fingers=[p for p in rig.pose.bones if p.name.startswith(hand_pose.FINGERS)]
    for name in ("mount","land"):
        action=bpy.data.actions[name]
        rig.animation_data.action=action
        frame_count=round(action.frame_range[1])
        poses=[]
        for fr in range(1,frame_count+1):
            bpy.context.scene.frame_set(fr)
            poses.append({p.name:p.rotation_quaternion.copy() for p in fingers})
        for i in range(1,frame_count-1):
            for p in fingers:
                center=poses[i][p.name]
                blend=[0.]*4
                for off,weight in ((-3,1),(-2,3),(-1,6),(0,8),(1,6),(2,3),(3,1)):
                    q=poses[max(0,min(frame_count-1,i+off))][p.name]
                    sg=1 if q.dot(center)>=0 else -1
                    for k in range(4):blend[k]+=sg*weight*q[k]
                # During first/last pressure against the timber keep more of the
                # contact solve. Away from it, let the fingertip follow its full easing.
                side=p.name[-1]
                lo,hi,grip_weight={
                    ("mount","R"):(10,12,.13),("mount","L"):(32,35,.32),
                    ("land","R"):(30,32,.20),("land","L"):(12,15,.20)
                }[(name,side)]
                f=i+1
                pressure=smooth(lo-2,lo,f)*(1.-smooth(hi,hi+2,f))
                if "Tip_" in p.name:
                    tip_weight=.83
                    if name=="mount" and side=="R":
                        seat=smooth(8,10,f)*(1.-smooth(11,13,f))
                        tip_weight-=.23*seat
                    grip_weight=max(grip_weight,tip_weight)
                amount=1.-pressure*(1.-grip_weight)
                p.rotation_quaternion=center.slerp(Quaternion(blend).normalized(),amount)
                p.keyframe_insert(data_path="rotation_quaternion",frame=i+1,group=p.name)
    rig.animation_data.action=bpy.data.actions["idle"]
    bpy.context.scene.frame_set(1)


def main():
    cli=argparse.ArgumentParser()
    cli.add_argument("source",type=Path);cli.add_argument("editable",type=Path);cli.add_argument("game",type=Path)
    cli.add_argument("--texture",type=Path)
    cli.add_argument("--materials",type=Path,help="Optional Blender script declaring apply_materials(meshes)")
    args=cli.parse_args(sys.argv[sys.argv.index("--")+1:])
    for key in ("source","editable","game","texture","materials"):
        value=getattr(args,key)
        if value is not None:
            setattr(args,key,value.resolve())
    bpy.ops.wm.open_mainfile(filepath=str(args.source),use_scripts=False)
    bpy.context.preferences.filepaths.save_version=0
    obj=next(o for o in bpy.context.scene.objects if o.type=="MESH")
    if args.texture:
        material=obj.data.materials[0]
        node=next(n for n in material.node_tree.nodes if n.type=='TEX_IMAGE')
        image=bpy.data.images.load(str(args.texture),check_existing=False)
        image.pack()
        node.image=image
    rig=build_rig()
    meshes=bind(obj,rig)
    if args.materials:
        runpy.run_path(str(args.materials))['apply_materials']([meshes[0]])
    from hand_geometry import replace_hands
    meshes[1]=replace_hands(meshes[1],rig)
    from calf_contour import refine_calves
    refine_calves(meshes[0],components)
    bake(rig)
    correct_ground_contact(rig,meshes[0])
    ease_transfer_fingers(rig)
    # The source and limb fitting are height-normalized. Bake the final uniform size into
    # bind coordinates and the one translation channel, keeping live object transforms clean.
    scene=bpy.context.scene
    size=Matrix.Scale(HEIGHT,4)
    rig.data.transform(size)
    for ob in meshes:
        ob.data.transform(size)
    for action in bpy.data.actions:
        for layer in action.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for curve in bag.fcurves:
                        if curve.data_path=='pose.bones["Hips"].location':
                            for key in curve.keyframe_points:
                                key.co.y*=HEIGHT
                                key.handle_left.y*=HEIGHT
                                key.handle_right.y*=HEIGHT
                            curve.update()
    scene.render.fps=FPS
    scene.frame_start=1; scene.frame_end=65
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=="VIEW_3D":
                v=area.spaces.active
                v.region_3d.view_location=(0,0,.90)
                v.region_3d.view_distance=3.12
                v.region_3d.view_rotation=V((-.90,4.8,-.06)).to_track_quat("-Z","Y")
                v.region_3d.view_perspective="ORTHO"
                v.shading.type="MATERIAL"
                v.shading.studiolight_rotate_z=.42
                v.overlay.show_overlays=False
    args.game.parent.mkdir(exist_ok=True,parents=True); args.editable.parent.mkdir(exist_ok=True,parents=True)
    bpy.ops.object.select_all(action="DESELECT")
    for ob in [*meshes,rig]: ob.select_set(True)
    bpy.context.view_layer.objects.active=rig
    bpy.ops.wm.save_as_mainfile(filepath=str(args.editable),compress=True)
    result=bpy.ops.export_scene.gltf(filepath=str(args.game),use_selection=True,export_format="GLB",
        export_animation_mode="ACTIONS",export_force_sampling=True,export_anim_single_armature=True,
        export_anim_slide_to_zero=True,export_optimize_animation_keep_anim_armature=False,
        export_animations=True,export_skins=True,export_all_influences=False,export_yup=True,export_materials="EXPORT")
    assert result=={'FINISHED'} and args.game.stat().st_size>1_000_000
    print("EXPORTED",[(o.name,len(o.data.vertices)) for o in meshes],list(bpy.data.actions.keys()),len(rig.data.bones),args.game)


if __name__=="__main__":
    main()


