"""Verification in Blender's actual reopened master. See observations for hints specific to the shared bedding."""
from pathlib import Path
import bpy, sys,json,math,collections
sys.path.insert(0,'C:/Users/ROG/Desktop/GPT SKILL LIST/skills/blender-asset-qa/scripts')
import qa_check
from mathutils import Vector
out=Path(__file__).resolve().parent
objects=[o.name for o in bpy.context.scene.objects if o.type=='MESH']
res=qa_check.run(objects=objects,profile='game',eps=.0006,tol=.002,max_tris=140000)
(out/'qa.json').write_text(json.dumps(res,ensure_ascii=False,indent=2),encoding='utf8')
print('QA',res['pass'],str(res['errors'])[:1000],str(res['warnings'])[:450])
def height(x,z):
    r=bpy.context.scene.ray_cast(bpy.context.evaluated_depsgraph_get(),Vector((x,-z,6.0)),Vector((0,0,-1)),distance=3)
    return (r[1].z,r[4].name) if r[0] else None
# Every 20cm in the physically accessible pavement, with the flowerbed aperture explicitly excluded.
bad=[]; hitcount=0; void=[]; below=[]
for xi in range(-98,100):
    for zi in range(171,320):
        x,z=xi/5+.037,zi/5+.061
        if x>20 or z>64:continue
        h=height(x,z);r=math.hypot(x,z-49)
        if r<5.97:
            if h:void.append((x,z))
        elif r>6.03:
            if not h:bad.append((x,z))
            else:
                hitcount+=1
                if h[0]<4.015 and x>-18.55:below.append((x,z,h))
step=[(x,height(x,49.17)) for x in [-19.75,-19.3,-18.8]]
result={'sampledCoverageGridMetres':.20,'holeIntrusions':void,'unexpectedHoles':bad,'covered':hitcount,
        'finishedSurfaceTooLowOutsideStepJunction':below,'stepProbes':step,'samplesOnInnerRadiusExcludedBandMetres':[5.97,6.03]}
(out/'walking-surface.json').write_text(json.dumps(result,indent=2),encoding='utf8')
print('WALK',len(void),len(bad),len(below),hitcount,step)
