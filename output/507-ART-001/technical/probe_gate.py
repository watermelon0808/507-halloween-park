"""Measure rays on runtime GLB surfaces, in world meters. Run in a new Blender background process."""
from pathlib import Path
from math import sqrt
import sys,json,hashlib,bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

args=sys.argv[sys.argv.index('--')+1:]
source,mode,dest=Path(args[0]),args[1],Path(args[2])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
surfaces=[]
def convert(v):
    x,y,z=v
    if mode=='baseline':
        scale=(18.6-4.064)/(22.5-4.064)
        return (x-.23,z*scale+4.064*(1-scale),-y+5.38)
    return (x,z,-y)
for ob in bpy.context.scene.objects:
    if ob.type!='MESH':continue
    pos=[convert(ob.matrix_world@v.co) for v in ob.data.vertices]
    faces=[p.vertices[:] for p in ob.data.polygons]
    node=ob;season=None
    while node:
        season=node.get('season') or node.get('mode') or season
        node=node.parent
    surfaces.append((ob.name,season,BVHTree.FromPolygons(pos,faces)))
def cast(start,end,phase):
    ray=Vector(end)-Vector(start);dist=ray.length;hits=[]
    for name,season,tree in surfaces:
        if season and phase!=season:continue
        hit,_,_,d=tree.ray_cast(start,ray.normalized(),dist)
        if hit is not None:hits.append((round(d,4),name,[round(x,4) for x in hit]))
    return min(hits) if hits else None
checks=[]
# Real geometry continuous through the gate; excludes the forecourt outside the building.
for phase in ('day','night'):
    for height in (.12,.90,1.65,2.50):
        for x in [-6.98,-5.25,-3.5,-1.75,0,1.75,3.5,5.25,6.98]:
            start=(x,4.064+height,36);end=(x,4.064+height,14)
            checks.append(dict(phase=phase,eyeHeight=height,x=x,hit=cast(start,end,phase)))
rays=[]
eye=(0,6.264,64)
for phase in ('day','night'):
    for u,v in [(0,0),(-.70,0),(.70,0),(0,.70),(0,-.70)]:
        glass=Vector((u,18.6+v,29.4))
        end=Vector(eye)+(glass-Vector(eye))*1.5
        rays.append(dict(phase=phase,u=u,v=v,hit=cast(eye,end,phase)))
def check_section(phase):
    heights=[round(.025*i,4) for i in range(1,101)]
    offsets=[-6.999]+[i*.05 for i in range(-139,140)]+[6.999]
    hits=[]
    for h in heights:
        for x in offsets:
            hit=cast((x,4.064+h,36),(x,4.064+h,14),phase)
            if hit: hits.append((round(x,3),h,hit[1]))
    return {'rays':len(heights)*len(offsets),'blocked':len(hits),'firstBlocked':hits[:12],
            'blockedXRange':([min(row[0] for row in hits),max(row[0] for row in hits)] if hits else None)}
dense={phase:check_section(phase) for phase in ('day','night')}
report={'asset':source.name,'sha256':hashlib.sha256(source.read_bytes()).hexdigest(),
        'modelCoordinates':'Three world xyz, ground 4.064, positive z points toward approach',
        'walkSpaceChecks':checks,'walkSpaceClear':all(not v['hit'] for v in checks),
        'clearWidthTest':{'width':14,'lateralStepM':.05,'heightStepM':.025,'minHeight':.025,'maxHeight':2.5,
                        'extremeRaysX':[-6.999,6.999],'fromZ':36,'toZ':14,'results':dense},
        'ringSightlines':rays,'observer':eye,'scope':'gate mesh only; baseline GLB omits JS ring and moon face; no collision system or character'}
dest.write_text(json.dumps(report,indent=2),encoding='utf-8')
print('WALK',report['walkSpaceClear'],[(v['phase'],v['hit'] and v['hit'][1]) for v in rays])

