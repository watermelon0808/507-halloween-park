"""Measure this revision's evaluated mesh and contact markers over each clip."""
import bpy
import json
import numpy as np
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE=Path(__file__).resolve().parent

def points(obj):
    ob=obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    verts=ob.data.vertices
    a=np.empty(3*len(verts),np.float32)
    verts.foreach_get('co',a)
    w=np.asarray(ob.matrix_world)
    return a.reshape(-1,3)@w[:3,:3].T+w[:3,3]

def run(dest):
    s=bpy.context.scene
    rig=s.objects['HARRY_PLAYER_RIG']
    shoes=[next(o for o in s.objects if 'Laced school oxford '+side in o.name) for side in ['L','R']]
    gown=s.objects['H19 Open school gown | sleeves and skirt']
    knit=s.objects['H19 Charcoal V-neck | knitted neck and waistband']
    prof=json.loads((HERE.parent/'attempt17c'/'pose-contact-three-profile.json').read_text())
    info={'clips':{},'rideContact':{},'units':'metres'}
    for name in ['idle','walk','run','turn','cast','ride']:
        action=bpy.data.actions[name];rig.animation_data.action=action
        first,last=[round(n) for n in action.frame_range]
        floor=[]; mats=[]; intersections=[]
        for f in range(first,last+1):
            s.frame_set(f)
            values=[float(np.min(points(o)[:,2])) for o in shoes]
            floor.append(values)
            mats.append(np.stack([np.asarray(b.matrix) for b in rig.pose.bones]))
            deps=bpy.context.evaluated_depsgraph_get()
            knit_mesh=knit.evaluated_get(deps).data
            overlaps=BVHTree.FromObject(gown,deps).overlap(BVHTree.FromObject(knit,deps))
            centers=[knit_mesh.polygons[j].center for _,j in overlaps]
            intersections.append(sum(abs(p.x)>.11 and .92<p.z<1.17 for p in centers))
        a=np.asarray(mats)
        floor=np.asarray(floor)
        info['clips'][name]={'sampledFrames':len(floor),'durationSeconds':(last-first)/s.render.fps,
            'lowestSoleZ_ever':float(floor.min()),'highestLowerSoleZ':float(floor.min(axis=1).max()),
            'leftRightSoleMinMax':[[float(floor[:,k].min()),float(floor[:,k].max())] for k in [0,1]],
            'loopEndpointMaxMatrixDelta':float(np.abs(a[-1]-a[0]).max()),
            'finite':bool(np.isfinite(a).all() and np.isfinite(floor).all()),
            'sweaterGownSideIntersectionPairs_maxOverFrames':max(intersections)}
    rig.animation_data.action=bpy.data.actions['ride'];s.frame_set(43)
    for side in ['L','R']:
        target=Vector(prof['actualNimbusContact']['hands'][side]['palmTargetBlender'])
        palm=s.objects['HARRY_HAND_SOCKET.'+side].matrix_world.translation
        b=rig.pose.bones['HARRY_Shin.'+side]
        info['rideContact'][side]={'handSocket':list(palm),'archivedShaftPalmTarget':list(target),
            'socketToPalmTarget_m':(palm-target).length,'kneeWorld':list(rig.matrix_world@b.head),
            'footSoleZ':float(points(shoes[0 if side=='L' else 1])[:,2].min())}
    info['rideContact']['broomRoot']=[list(row) for row in s.objects['BROOM_MODEL'].matrix_world]
    info['rideContact']['seatSocket']=list(s.objects['HARRY_BROOM_SEAT_SOCKET'].matrix_world.translation)
    info['rideContact']['scope']='The hand metric measures palm markers against measured shaft offsets; it does not certify per-finger collision.'
    info['rideContact']['robeMorphs']={ob.name:{k.name:k.value for k in ob.data.shape_keys.key_blocks if k!=ob.data.shape_keys.reference_key}
        for ob in s.objects if ob.type=='MESH' and ob.data.shape_keys and ob.data.shape_keys.key_blocks and not ob.hide_render}
    Path(dest).write_text(json.dumps(info,indent=2),encoding='utf8')
    return info
