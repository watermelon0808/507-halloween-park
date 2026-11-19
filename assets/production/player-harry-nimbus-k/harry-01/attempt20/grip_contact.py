"""Measure the visible distal fingers against the evaluated handle surfaces in world space."""
import bpy, json
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from pathlib import Path

def measure(action, frame, selections=None):
    scene=bpy.context.scene
    scene.objects['HARRY_PLAYER_RIG'].animation_data.action=bpy.data.actions[action]
    scene.frame_set(frame)
    deps=bpy.context.evaluated_depsgraph_get()
    skin=scene.objects.get('H20 Hands | continuous skin') or scene.objects['Harry_Continuous_Body']
    body=skin.evaluated_get(deps)
    prop=scene.objects['Harry19_Wand' if action=='cast' else 'broom-wooden-shaft'].evaluated_get(deps)
    world=[prop.matrix_world@v.co for v in prop.data.vertices]
    tree=BVHTree.FromPolygons(world,[list(p.vertices) for p in prop.data.polygons])
    rows={}
    for side in (('R',) if action=='cast' else ('L','R')):
        for finger in ('Thumb','Index','Middle','Ring','Little'):
            key=side+' '+finger
            if selections is None:selections={}
            if key not in selections:
                groups={body.vertex_groups['HARRY_'+finger+'.'+joint+'.'+side].index for joint in ['02','03']}
                selections[key]=[v.index for v in body.data.vertices if sum(g.weight for g in v.groups if g.group in groups)>=.5]
            offsets=[]
            for i in selections[key]:
                v=body.data.vertices[i]
                p=body.matrix_world@v.co
                hit,normal,index,dist=tree.find_nearest(p)
                if hit is None:continue
                # The signed result depends on the prop's polygon winding.
                offsets.append(dist*(1 if normal.dot(p-hit)>=0 else -1))
            if offsets:
                rows[side+' '+finger]={'sampledSkinVertices':len(offsets),'closestSurfaceDistance_mm':round(min(abs(x) for x in offsets)*1000,3),
                    'within2mm':sum(abs(x)<=.002 for x in offsets),'minSigned_mm':round(min(offsets)*1000,3),'maxSigned_mm':round(max(offsets)*1000,3)}
    return rows

if __name__=='__main__':
    import sys
    selections={}
    result={key:measure(*args,selections) for key,args in {'castRelease':('cast',28),'rideHold':('ride',43)}.items()}
    for action,frames in [('cast',range(1,56)),('ride',range(27,65))]:
        values=[measure(action,frame,selections) for frame in frames]
        result[action+'Range']={'first':frames.start,'last':frames.stop-1,'frames':len(values),
            'deepestSignedSample_mm':min(r['minSigned_mm'] for f in values for r in f.values()),
            'largestNearestSample_mm':max(r['closestSurfaceDistance_mm'] for f in values for r in f.values()),
            'everyDigitHasSkinWithin2mm':all(r['within2mm']>0 for f in values for r in f.values())}
    p=Path(sys.argv[sys.argv.index('--')+1])
    p.write_text(json.dumps(result,indent=2),encoding='utf8')
