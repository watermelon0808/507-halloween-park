"""Fit the distal skin to each shaft by articulating the first two finger joints."""
from mathutils import Quaternion, Vector
from mathutils.bvhtree import BVHTree
from pathlib import Path
import bpy, math

def fit_pose(name, frame):
    scene=bpy.context.scene
    rig=scene.objects['HARRY_PLAYER_RIG']
    rig.animation_data.action=bpy.data.actions[name]
    scene.frame_set(frame)
    # Clip 19 did not key a CMC translation. A previously evaluated cast may
    # otherwise leave its offset on a thumb when starting the ride fit.
    for side in ('L','R'):
        rig.pose.bones['HARRY_Thumb.01.'+side].location=(0,0,0)
    bpy.context.view_layer.update()
    deps=bpy.context.evaluated_depsgraph_get()
    body=scene.objects.get('H20 Hands | continuous skin') or scene.objects['Harry_Continuous_Body']
    skin=body.evaluated_get(deps)
    prop=scene.objects['Harry19_Wand' if name=='cast' else 'broom-wooden-shaft'].evaluated_get(deps)
    shaft=BVHTree.FromPolygons([prop.matrix_world@v.co for v in prop.data.vertices],
                               [list(p.vertices) for p in prop.data.polygons])
    fingers=[]
    rest={}
    original_locations={}
    for side in (['R'] if name=='cast' else ['R','L']):
        for digit in ['Thumb','Index','Middle','Ring','Little']:
            chain=[rig.pose.bones['HARRY_'+digit+'.'+joint+'.'+side] for joint in ('01','02')]
            groups={body.vertex_groups['HARRY_'+digit+'.'+joint+'.'+side].index for joint in ('02','03')}
            points=[v.index for v in skin.data.vertices if sum(g.weight for g in v.groups if g.group in groups)>.5]
            fingers.append((chain,points))
            rest.update({b.name:b.rotation_quaternion.copy() for b in chain})
            if digit=='Thumb':original_locations[chain[0].name]=chain[0].location.copy()
    for iteration in range(24):
        skin=body.evaluated_get(deps)
        pending=[]
        for chain, ids in fingers:
            samples=[]
            for i in ids:
                pos=skin.matrix_world@skin.data.vertices[i].co
                point,norm,_,dist=shaft.find_nearest(pos)
                samples.append((dist*(1 if norm.dot(pos-point)>0 else -1),pos,norm))
            signed,pos,norm=min(samples,key=lambda s:s[0])
            # Leave skin nearly touching without pushing it through the wood.
            residual=.00023-signed
            if abs(residual)<.00008:continue
            gradients=[]
            for bone in chain:
                bm=rig.matrix_world@bone.matrix
                grad=(pos-bm.translation).cross(norm)
                gradients.append((bone,bm.to_quaternion(),grad))
            denom=sum(g.length_squared for _,_,g in gradients)+.000020
            root=chain[0]
            if root.name in original_locations:
                # This rig's thumb chain starts at the knuckle. Approximate the
                # missing carpometacarpal opposition with an arc about the palm.
                transform=rig.matrix_world@root.matrix
                wrist=rig.matrix_world@root.parent.head
                pivot=wrist.lerp(transform.translation,.36)
                carp=(pos-pivot).cross(norm)
                denom+=carp.length_squared
                if carp.length>1e-7:
                    angle=min(.09,max(-.09,.72*residual*carp.length/denom))
                    oppose=Quaternion(carp.normalized(),angle)
                    radius=transform.translation-pivot
                    move=oppose@radius-radius
                    frame_basis=transform.to_3x3()@root.matrix_basis.to_3x3().inverted()
                    loc=root.location+frame_basis.inverted()@move
                    if (loc-original_locations[root.name]).length<.017:
                        root.location=loc
                        orient=transform.to_quaternion()
                        root.rotation_quaternion=root.rotation_quaternion@(orient.inverted()@oppose@orient)
            for bone,orient,grad in gradients:
                if grad.length<1.e-6:continue
                angle=min(.10,max(-.10,.69*residual*grad.length/denom))
                delta=Quaternion(orient.inverted()@grad.normalized(),angle)
                q=(bone.rotation_quaternion@delta).normalized()
                if rest[bone.name].rotation_difference(q).angle < .90:
                    pending.append((bone,q))
        if not pending:break
        for bone,q in pending:bone.rotation_quaternion=q
        bpy.context.view_layer.update()
    return ({key:orig.inverted()@rig.pose.bones[key].rotation_quaternion for key,orig in rest.items()},
            {key:rig.pose.bones[key].location-orig for key,orig in original_locations.items()})

def apply():
    scene=bpy.context.scene
    if scene.get('H20_grip'):raise ValueError('Finger contact correction already present')
    records={}
    for name,frame in [('cast',28),('ride',43)]:
        offsets,translations=fit_pose(name,frame)
        action=bpy.data.actions[name]
        slot=scene.objects['HARRY_PLAYER_RIG'].animation_data.action_slot
        curves=action.layers[0].strips[0].channelbag(slot).fcurves
        for bone,offset in offsets.items():
            path='pose.bones["'+bone+'"].rotation_quaternion'
            tracks=[curves.find(path,index=i) for i in range(4)]
            for values in zip(*(fc.keyframe_points for fc in tracks)):
                t=(values[0].co.x-1)/84.
                ramp=1. if name=='cast' else min(1.,max(0.,min(t/.30,(1-t)/.25)))
                weight=ramp*ramp*(3.-2.*ramp)
                q=Quaternion([v.co.y for v in values])
                fitted=(q@Quaternion().slerp(offset,weight)).normalized()
                fitted.make_compatible(q)
                for value,component in zip(values,fitted):
                    change=component-value.co.y
                    value.co.y=component
                    value.handle_left.y+=change
                    value.handle_right.y+=change
            for fc in tracks:fc.update()
            if bone in translations:
                pbone=scene.objects['HARRY_PLAYER_RIG'].pose.bones[bone]
                for key in tracks[0].keyframe_points:
                    t=(key.co.x-1)/84.
                    ramp=1. if name=='cast' else min(1.,max(0.,min(t/.30,(1-t)/.25)))
                    pbone.location=translations[bone]*(ramp*ramp*(3.-2.*ramp))
                    pbone.keyframe_insert(data_path='location',frame=key.co.x,group=bone)
        records[name]=dict((key,round(math.degrees(q.angle),2)) for key,q in offsets.items())
    scene['H20_grip']=True
    scene.objects['HARRY_PLAYER_RIG'].animation_data.action=bpy.data.actions['idle']
    for side in ('L','R'):
        scene.objects['HARRY_PLAYER_RIG'].pose.bones['HARRY_Thumb.01.'+side].location=(0,0,0)
    scene.frame_set(1)
    return records
