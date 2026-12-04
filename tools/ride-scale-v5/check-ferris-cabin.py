"""Measure the source gondola window, physical pin, outer shell and station contacts."""
import argparse
import json
import math
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def geometry(obj):
    obj.data.calc_loop_triangles()
    positions=np.asarray([v.co[:] for v in obj.data.vertices])
    faces=np.asarray([t.vertices[:] for t in obj.data.loop_triangles])
    return positions,faces


def tree(points,faces):
    return BVHTree.FromPolygons(points.tolist(),faces.tolist(),all_triangles=True)


def listed_in_parent(objs,parent):
    all_p,all_f=[],[]
    n=0
    inv=parent.matrix_world.inverted()
    for obj in objs:
        p,f=geometry(obj)
        m=np.array(inv @ obj.matrix_world)
        all_p.append(p@m[:3,:3].T+m[:3,3])
        all_f.append(f+n)
        n+=len(p)
    return np.concatenate(all_p),np.concatenate(all_f)


def rotation(angle):
    c,s=math.cos(angle),math.sin(angle)
    return np.array([[c,0,s],[0,1,0],[-s,0,c]])


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--out",type=Path,required=True)
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    scene=bpy.context.scene
    scene.frame_set(0)
    objs=scene.objects
    rotor=objs["rotor"]
    hinge=objs["cabin_pivot-ferris-00"]
    seat=objs["seat-ferris-00"]
    wheel=next(c for c in rotor.children if c.type=="MESH")
    wp,wf=geometry(wheel)
    cp,cf=listed_in_parent([c for c in hinge.children if c.type=="MESH"],hinge)
    sp,sf=listed_in_parent([o for o in rotor.parent.children if o.type=="MESH"],rotor.parent)
    axle=np.array(rotor.location)
    h0=np.array(hinge.location)
    cbvh=tree(cp,cf)
    wbvh=tree(wp,wf)
    sbvh=tree(sp,sf)
    eye=seat.location+Vector((0,0,.67))
    windows=[]
    for heading in (-15,-7,0,7,15):
        for pitch in (-9,0,9):
            yaw,el=map(math.radians,(heading,pitch))
            d=Vector((math.sin(yaw)*math.cos(el),-math.cos(yaw)*math.cos(el),math.sin(el)))
            hit=cbvh.ray_cast(eye,d,5)
            windows.append({"yaw":heading,"pitch":pitch,"clear":hit[0] is None})
    seat_hit=cbvh.ray_cast(seat.location,(0,0,-1),2)
    head_hit=cbvh.ray_cast(eye,(0,0,1),3)
    end_samples=97
    pin_only,no_pin,body_hits,fixed_hits,view_hits=[],[],[],[],[]
    for frame in range(end_samples):
        phi=math.tau*frame/(end_samples-1)
        r=rotation(phi)
        position=r@h0
        in_wheel=(cp+position)@r
        blocked=0
        for j in windows:
            yaw,el=map(math.radians,(j["yaw"],j["pitch"]))
            d=np.array([math.sin(yaw)*math.cos(el),-math.cos(yaw)*math.cos(el),math.sin(el)])
            obs=wbvh.ray_cast(Vector((np.array(eye)+position)@r),Vector(d@r),5)
            blocked+=int(obs[0] is not None)
        if blocked:
            view_hits.append({"frame":frame,"occludedByWheel":blocked})
        overlap=wbvh.overlap(tree(in_wheel,cf))
        if not overlap:
            no_pin.append(frame)
        else:
            idx=np.unique([b for a,b in overlap])
            surfaces=cp[cf[idx]]
            lowest=float(surfaces[:,:,2].min())
            pin_only.append(round(lowest,3))
            if lowest<-.28:
                body_hits.append({"frame":frame,"triangles":len(idx),"lowestLocalZ":round(lowest,3)})
        against_station=sbvh.overlap(tree(cp+position+axle,cf))
        if against_station:
            ids=np.unique([a for a,b in against_station])
            vs=sp[sf[ids]].reshape(-1,3)
            fixed_hits.append({"frame":frame,"pairs":len(against_station),
                               "range":[vs.min(0).round(3).tolist(),vs.max(0).round(3).tolist()]})
    result={"file":Path(bpy.data.filepath).name,"phaseSamples":end_samples,"sightlines":windows,
            "clearSightlines":sum(w["clear"] for w in windows),
            "hipToSeatSurfaceM":seat_hit[-1],"eyeToActualRoofM":head_hit[-1],
            "pinFramesWithoutMeshContact":no_pin,"rimVsCabinBelowPin":body_hits,
            "minimumContactVertexCabinLocalZ":min(pin_only,default=None),
            "cabinVsFixedFrame":fixed_hits,"nearWheelObstructingWindow":view_hits,
            "wheelSightlineTests":end_samples*len(windows)}
    args.out.write_text(json.dumps(result,indent=2),encoding="utf8")
    print({k:v for k,v in result.items() if k not in ("sightlines","rimVsCabinBelowPin","cabinVsFixedFrame")})
    print("phases with contact below pin:",len(body_hits),"with support:",len(fixed_hits))


if __name__=="__main__":
    main()
