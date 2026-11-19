"""Author local-space clips on the existing Harry rig, including a shaft-fitted wand grip."""
from pathlib import Path
import json
import math

import bpy
from mathutils import Matrix, Quaternion, Vector

HERE = Path(__file__).resolve().parent
V = Vector
ONE = V((1, 1, 1))
I = Quaternion()
UP = V((0, 0, 1))
TAU = math.tau


def rotate(axis, angle):
    return Quaternion(axis, angle)


def smooth(x):
    x = min(1, max(0, x))
    return x*x*(3-2*x)


class Pose:
    def __init__(self, rig, rows):
        self.rig = rig
        self.bones = rig.data.bones
        self.local = {b.name: Matrix(rows.get(b.name, Matrix.Identity(4))) for b in self.bones}
        self.relative = {b.name: b.parent.matrix_local.inverted() @ b.matrix_local if b.parent else b.matrix_local.copy() for b in self.bones}

    def parent(self, name):
        b = self.bones[name]
        return self.world(b.parent.name) @ self.relative[name] if b.parent else self.relative[name]

    def world(self, name):
        return self.parent(name) @ self.local[name]

    def orient(self, name, quaternion):
        pos, _, scale = self.local[name].decompose()
        self.local[name] = Matrix.LocRotScale(pos, self.parent(name).to_quaternion().inverted() @ quaternion, scale)

    def rotate_world(self, name, axis, angle):
        self.orient(name, rotate(axis, angle) @ self.world(name).to_quaternion())

    def translate_world(self, name, offset):
        m = self.local[name].copy()
        m.translation += self.parent(name).to_3x3().inverted() @ V(offset)
        self.local[name] = m

    def aim(self, name, target):
        m = self.world(name)
        geo = m.to_quaternion() @ V((0,1,0))
        self.orient(name, geo.rotation_difference((target-m.translation).normalized()) @ m.to_quaternion())

    def ik(self, upper, lower, target, pole):
        shoulder = self.world(upper).translation
        ray = (target-shoulder).normalized()
        a, b = self.bones[upper].length, self.bones[lower].length
        d = min(a+b-.0001, max(abs(a-b)+.0001, (target-shoulder).length))
        pole = (pole - ray*pole.dot(ray)).normalized()
        along = (d*d+a*a-b*b)/(2*d)
        elbow = shoulder + ray*along + pole*math.sqrt(max(0, a*a-along*along))
        self.aim(upper, elbow)
        self.aim(lower, target)

    def mix(self, other, t):
        for n in self.local:
            self.local[n] = self.local[n].lerp(other.local[n], t)
        return self


def make_wand(rig, ride):
    """Map an authored wand through the real hand's closed-grip frame."""
    rh = 'HARRY_Hand.R'
    mat = ride.world(rh)
    back = rig.data.bones[rh].matrix_local @ mat.inverted()
    origin = V((-.003, .485, .789))
    grip = back @ origin
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    eb = rig.data.edit_bones.new('HARRY_WandProp')
    eb.parent = rig.data.edit_bones[rh]
    eb.head, eb.tail = grip, back @ (origin + V((0,.10,0)))
    bpy.ops.object.mode_set(mode='OBJECT')
    # A turned holly handle with two grip beads and an irregular tapered shaft.
    profile = [(-.054,.0018),(-.052,.0055),(-.046,.0073),(-.041,.0065),(-.039,.0058),
               (-.036,.0061),(-.030,.0051),(.006,.0047),(.026,.0053),(.032,.0061),
               (.037,.0055),(.039,.0044),(.043,.0041),(.054,.0039),(.086,.0046),
               (.093,.0052),(.099,.0037),(.133,.0033),(.166,.0030),(.213,.0025),
               (.251,.0019),(.272,.0012),(.279,.00065)]
    points, faces, uv = [], [], []
    count = 14
    for j,(y,r) in enumerate(profile):
        for i in range(count):
            a = TAU*i/count
            rr = r*(1+.045*math.cos(3*a+y*36)+.028*math.sin(5*a-y*24))
            bend = max(0,y-.04)
            p = origin+V((rr*math.cos(a)+.025*bend*math.sin(y*23), y,
                          rr*math.sin(a)+.020*bend*math.sin(y*15)))
            points.append(back @ p)
            if j:
                n=(i+1)%count
                faces.append(((j-1)*count+i,j*count+i,j*count+n,(j-1)*count+n))
                v0,v1=(j-1)/(len(profile)-1),j/(len(profile)-1)
                uv.append([(i/count,v0),(i/count,v1),((i+1)/count,v1),((i+1)/count,v0)])
    # Reverse winding for the Y-oriented section including the two caps.
    for j,reverse in [(0,False),(len(profile)-1,True)]:
        order=list(range(count))
        if reverse: order.reverse()
        faces.append(tuple(j*count+i for i in order))
        uv.append([(.5+.49*math.cos(TAU*i/count),.5+.49*math.sin(TAU*i/count)) for i in order])
    mesh=bpy.data.meshes.new('Turned holly wand')
    mesh.from_pydata(points,[],faces)
    mesh.update()
    u=mesh.uv_layers.new(name='Grain')
    for poly,coords in zip(mesh.polygons,uv):
        poly.use_smooth=len(poly.vertices)==4
        for loop,xy in zip(poly.loop_indices,coords): u.data[loop].uv=xy
    wand=bpy.data.objects.new('Harry19_Wand',mesh)
    rig.users_collection[0].objects.link(wand)
    wand.parent=rig
    group=wand.vertex_groups.new(name='HARRY_WandProp')
    group.add(list(range(len(points))),1.0,'REPLACE')
    mod=wand.modifiers.new('Grip','ARMATURE'); mod.object=rig
    material = bpy.data.materials.new('Waxed holly wood')
    material.diffuse_color=(.100,.050,.026,1)
    material.use_nodes=True
    shader=next(n for n in material.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value=material.diffuse_color
    shader.inputs['Roughness'].default_value=.43
    mesh.materials.append(material)
    return wand


def author():
    scene=bpy.context.scene
    rig=scene.objects['HARRY_PLAYER_RIG']
    path=HERE.parent/'attempt17c'/'rig-profile.json'
    basis=json.loads(path.read_text(encoding='utf8'))['clothTopologyAndWeights']['attempt17ReviewPoseBasisRows']
    def neutral(): return Pose(rig,basis['stand'])
    def seated(): return Pose(rig,basis['riding'])
    prop=make_wand(rig,seated())
    rest=neutral()
    grip_pose=seated()
    ride_hand=grip_pose.world('HARRY_Hand.R').to_quaternion()
    wand_grip=seated()
    for digit in ('Index','Middle','Ring','Little','Thumb'):
        targets=([(-.39,0,-.92),(.88,0,-.47),(.78,0,.62)] if digit!='Thumb'
                 else [(-.87,.25,-.42),(-.82,.42,-.36),(-.70,.65,-.26)])
        for joint, direction in enumerate(targets,1):
            bone='HARRY_'+digit+'.'+str(joint).zfill(2)+'.R'
            wand_grip.aim(bone,wand_grip.world(bone).translation+V(direction))
    feet={s:rest.world('HARRY_Foot.'+s) for s in ['L','R']}
    def relaxed(p):
        for s,sign in [('L',-1),('R',1)]:
            p.ik('HARRY_UpperArm.'+s,'HARRY_Forearm.'+s,V((sign*.238,.105,.79)),V((sign*.40,-1,0)))
        return p
    def idle(t):
        p=relaxed(neutral())
        w=math.sin(t*TAU)
        p.rotate_world('HARRY_Chest',(1,0,0),.010*w)
        p.rotate_world('HARRY_Head',(0,0,1),.026*w)
        p.rotate_world('HARRY_Neck',(1,0,0),-.008*w)
        return p
    def leg(p,s,target,rot,pole):
        p.ik('HARRY_Thigh.'+s,'HARRY_Shin.'+s,target,pole)
        p.orient('HARRY_Foot.'+s,rot)
    def gait(t,fast):
        p=neutral()
        w=TAU*t
        p.translate_world('HARRY_Pelvis',(.017*math.cos(w),0,-.039+.013*math.cos(2*w) if not fast else -.069+.033*math.cos(2*w)))
        p.rotate_world('HARRY_Chest',(1,0,0),-.10 if not fast else -.27)
        p.rotate_world('HARRY_Pelvis',(0,0,1),.055*math.sin(w))
        p.rotate_world('HARRY_Chest',(0,0,1),-.12*math.sin(w))
        p.rotate_world('HARRY_Head',(1,0,0),.06 if not fast else .18)
        for s,sign in [('L',-1),('R',1)]:
            phase=(t+(0 if s=='L' else .5))%1
            a=TAU*phase
            reach=(.173 if not fast else .239)*math.cos(a)
            lift=max(0,-math.sin(a))
            height=(.075 if not fast else .186)*lift**1.55
            airborne=max(0, (abs(math.cos(a))-.85)/.15)*.021 if fast else 0
            foot=feet[s]
            pitch=.15*math.cos(a)+.10*lift if not fast else .22*math.cos(a)+.23*lift
            # Lift the ankle as the sole rocks from heel to ball.
            ground_comp=max(0,pitch)*.048+max(0,-pitch)*.126
            dest=foot.translation+V((-sign*.023,reach,height+airborne+ground_comp))
            leg(p,s,dest,rotate((1,0,0),pitch) @ foot.to_quaternion(),V((sign*.09,1,0)))
            hand_y=.085-(.137 if not fast else .195)*math.cos(a)
            p.ik('HARRY_UpperArm.'+s,'HARRY_Forearm.'+s,
                 V((sign*(.23 if not fast else .211),hand_y,.82 if not fast else .950-.11*math.cos(a))),V((sign*.25,-.83,-.65)))
            if fast:
                hand='HARRY_Hand.'+s
                resting_axis=rest.world(hand).to_quaternion() @ V((0,1,0))
                direction=V((sign*.06,.49-.32*math.cos(a),-.78+.32*(-math.cos(a)))).normalized()
                p.orient(hand,resting_axis.rotation_difference(direction) @ rest.world(hand).to_quaternion())
            for digit in ('Index','Middle','Ring','Little','Thumb'):
                for j in ('01','02','03'):
                    name='HARRY_'+digit+'.'+j+'.'+s
                    p.local[name]=p.local[name].lerp(grip_pose.local[name],.29 if fast else .15)
            for panel,factor in [('Front',.36),('Back',.23)]:
                p.rotate_world('HARRY_Robe'+panel+'.'+s,(1,0,0),factor*(reach/.239)-.09*lift)
        return p
    def turning(t):
        p=neutral()
        phase=t*2 if t<.5 else (1-t)*2
        yaw=math.pi*.5*smooth(phase)
        p.rotate_world('HARRY_Root',(0,0,1),yaw)
        p.translate_world('HARRY_Pelvis',(.015*math.sin(TAU*phase),0,-.022*math.sin(math.pi*phase)))
        p.rotate_world('HARRY_Chest',(0,0,1),.13*math.sin(TAU*phase))
        p.rotate_world('HARRY_Head',(0,0,1),.19*math.sin(TAU*phase))
        for s,sign in [('L',-1),('R',1)]:
            step=min(1,max(0,phase*2-(0 if s=='L' else 1)))
            q=rotate(UP,math.pi*.5*smooth(step))
            dest=q @ feet[s].translation + V((0,0,.045*math.sin(math.pi*step)))
            leg(p,s,dest,q @ feet[s].to_quaternion(),rotate(UP,yaw) @ V((sign*.1,1,0)))
            target=rotate(UP,yaw) @ V((sign*.24,.10+sign*.05*math.sin(TAU*phase),.80))
            p.ik('HARRY_UpperArm.'+s,'HARRY_Forearm.'+s,target,rotate(UP,yaw) @ V((sign*.45,-1,0)))
        return p
    def casting(t):
        # Preparation, cocked wrist, forward release, follow-through, recovery.
        frames=[(0,(.245,.095,.80),(.30,.42,-.85),0),(.18,(.23,.23,1.13),(.22,.30,.93),-.12),
                (.36,(.26,.15,1.40),(.19,-.12,.97),-.24),(.48,(.19,.39,1.33),(-.10,.97,.21),.12),
                (.57,(.15,.46,1.27),(-.18,.98,.055),.20),(.70,(.16,.42,1.25),(-.12,.99,.06),.16),
                (.85,(.23,.25,.99),(.33,.83,-.43),.04),(1,(.245,.095,.80),(.30,.42,-.85),0)]
        k=next(i for i in range(1,len(frames)) if t<=frames[i][0]+1e-9)
        a,b=frames[k-1],frames[k]; mix=smooth((t-a[0])/(b[0]-a[0]))
        wrist=V(a[1]).lerp(V(b[1]),mix)
        axis=V(a[2]).lerp(V(b[2]),mix).normalized()
        twist=a[3]*(1-mix)+b[3]*mix
        p=relaxed(neutral())
        p.rotate_world('HARRY_Chest',UP,twist)
        p.rotate_world('HARRY_Head',UP,-.45*twist)
        p.ik('HARRY_UpperArm.R','HARRY_Forearm.R',wrist,V((1,-.22,-.55)))
        p.orient('HARRY_Hand.R',V((0,1,0)).rotation_difference(axis) @ ride_hand)
        for n in p.local:
            if n.endswith('.R') and any(x in n for x in ('Index','Middle','Ring','Little','Thumb')):
                p.local[n]=wand_grip.local[n].copy()
        p.rotate_world('HARRY_RobeBack.R',UP,-.06*twist)
        return p
    def riding(t):
        ramp=smooth(t/.30) if t<.30 else smooth((1-t)/.25) if t>.75 else 1.
        flight=seated()
        for s,sign in [('L',-1),('R',1)]:
            # The archived pose folded the knees behind the pelvis. Position
            # the ankles behind the seat and route both knees forwards/out.
            ankle=V((sign*.135,-.15,.414))
            leg(flight,s,ankle,rotate((1,0,0),-.25) @ feet[s].to_quaternion(),V((sign*.42,1,0)))
            knee=flight.world('HARRY_Shin.'+s).translation
            helper='HARRY_RobeFront.'+s
            flight.aim(helper,V((sign*(abs(knee.x)+.035),knee.y+.09,knee.z-.22)))
            helper='HARRY_RobeBack.'+s
            flight.aim(helper,V((sign*.14,-.23,.27)))
        p=relaxed(neutral()).mix(flight,ramp)
        p.rotate_world('HARRY_Head',UP,.062*math.sin(TAU*t)*ramp)
        return p
    spec=[('idle',72,idle),('walk',28,lambda t:gait(t,False)),('run',18,lambda t:gait(t,True)),
          ('turn',64,turning),('cast',54,casting),('ride',84,riding)]
    scene.render.fps=24
    anim=rig.animation_data_create()
    assert not anim.nla_tracks and not anim.action, 'Use the clean pre-animation study'
    mapping={}
    for name,length,func in spec:
        act=bpy.data.actions.new(name)
        act.use_fake_user=True
        anim.action=act
        previous={}
        for frame in sorted(set(range(0,length+1,2))|{length}):
            p=func(frame/length)
            if name!='cast':
                p.local['HARRY_WandProp']=Matrix.Diagonal((.00001,.00001,.00001,1))
            for bone in rig.pose.bones:
                n=bone.name
                pos,rot,scale=p.local[n].decompose()
                if n in previous: rot.make_compatible(previous[n])
                previous[n]=rot.copy()
                bone.rotation_mode='QUATERNION'
                bone.rotation_quaternion=rot
                bone.location=pos
                bone.scale=scale
                bone.keyframe_insert(data_path='rotation_quaternion',frame=frame+1,group=n)
                if n in ('HARRY_Pelvis','HARRY_Root'):
                    bone.keyframe_insert(data_path='location',frame=frame+1,group=n)
                if n=='HARRY_WandProp':
                    bone.keyframe_insert(data_path='scale',frame=frame+1,group=n)
        mapping[name]=length+1
    anim.action=bpy.data.actions['idle']
    scene.frame_start,scene.frame_end=1,73
    scene.frame_set(1)
    return mapping
