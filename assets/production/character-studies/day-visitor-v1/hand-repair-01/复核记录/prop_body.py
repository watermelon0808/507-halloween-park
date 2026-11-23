"""Check the REAL curved broom shaft/bands against body/clothing for the full ride transition."""
from pathlib import Path
import collections,json,math,runpy
shared=runpy.run_path(str(Path(__file__).with_name('review_hands.py')))
globals().update({k:v for k,v in shared.items() if not k.startswith('__')})
def area(b):
    if b in ('Hips',):return 'hips'
    if b in ('Spine','Chest','Neck','Head'):return 'torso'
    if b.startswith('Thigh_'):return b
    if b.startswith(('Shin_','Foot_','Toe_')):return 'lower_leg_'+b[-1]
    return None
parts={}
for obj in char:
    cls=hand_classes[obj.name];obj.data.calc_loop_triangles()
    tris={}
    for tri in obj.data.loop_triangles:
        ids=tuple(tri.vertices);regs=[area(cls[i][2]) for i in ids];key,n=collections.Counter(regs).most_common(1)[0]
        if key and n>=2:tris.setdefault(key,[]).append(ids)
    if tris:parts[obj.name]=tris
to_test=[shaft,bpy.data.objects['broom-bindings'],bpy.data.objects['broom-bristle-tail']]
for mesh in to_test:mesh.data.calc_loop_triangles()
scans={}
for clip in ('mount','broom','land'):
    a=actions[clip];start,end=a.frame_range
    frames=sorted(set(range(math.ceil(start),math.floor(end)+1))|{round(i*.4,2) for i in range(math.ceil(start/.4),math.floor(end/.4)+1)})
    record=[]
    for frame in frames:
        t=pose(clip,frame)
        tests={}
        for o in to_test:
            pts=[o.matrix_world@v.co for v in o.data.vertices]
            tris=[tuple(tr.vertices) for tr in o.data.loop_triangles]
            tests[o.name]=BVHTree.FromPolygons(pts,tris,all_triangles=True)
        cross={}
        for name,regions in parts.items():
            ev=bpy.data.objects[name].evaluated_get(graph)
            pts=[ev.matrix_world@v.co for v in ev.data.vertices]
            for reg,tris in regions.items():
                tree=BVHTree.FromPolygons(pts,tris,all_triangles=True)
                for nm,ptree in tests.items():
                    pairs=tree.overlap(ptree)
                    if not pairs:continue
                    ids=set(i for i,_ in pairs); polys=[tris[i] for i in ids]
                    vid=set(v for tri in polys for v in tri)
                    samples=[pts[v] for v in vid];cent=[]
                    for tri in polys:
                        p,q,r=(pts[i] for i in tri);c=(p+q+r)/3
                        cent.append(c)
                        samples.extend((c,(p+q)/2,(p+r)/2,(q+r)/2,(p+c)/2,(q+c)/2,(r+c)/2))
                    mind,pos=min([(signed_distance(ptree,v),tuple(v)) for v in samples],key=lambda k:k[0])
                    key=reg+'/'+nm
                    cross[key]={'overlap_pairs':len(pairs),'lowest_body_surface_clearance_mm':round(mind*1000,2),'contact_point_xyz_m':[round(x,4) for x in pos],'contact_region_center_xyz_m':[round(sum(v[i] for v in cent)/len(cent),4) for i in range(3)]}
        record.append({'f':frame,'u':round(t if clip=='mount' else 1-t if clip=='land' else 1,5),'cross':cross})
    scans[clip]=record
    keys=sorted({key for r in record for key in r['cross']})
    for k in keys:
        hits=[r for r in record if k in r['cross']];w=min(hits,key=lambda r:r['cross'][k]['lowest_body_surface_clearance_mm'])
        print('RESULT',clip,k,hits[0]['f'],hits[-1]['f'],w['f'],w['cross'][k],flush=True)
(out/'prop-body.json').write_text(json.dumps(scans,indent=1),encoding='utf-8')
