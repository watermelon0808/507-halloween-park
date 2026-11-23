from pathlib import Path
import runpy
shared=runpy.run_path(str(Path(__file__).with_name('review_hands.py')))
globals().update({k:v for k,v in shared.items() if not k.startswith('__')})
def role(tag):
 s,f,n=tag
 if n.startswith('Hand_'):return s
 if n in {'Hips','Chest','Spine','Neck','Head'} or n.startswith(('Thigh_','Shin_')):return 'body'
 return None
meta={}
for ob in char:
    cls=hand_classes[ob.name];ob.data.calc_loop_triangles();tris={}
    for tri in ob.data.loop_triangles:
        ids=tuple(tri.vertices);roles=[role(cls[i]) for i in ids];s=next((v for v in roles if v in ('L','R') and roles.count(v)>1),'body' if all(v=='body' for v in roles) else None)
        if s:tris.setdefault(s,[]).append(ids)
    if tris:meta[ob.name]=tris
outcome={}
for clip,a in actions.items():
 frames=set(range(int(a.frame_range[0]),int(a.frame_range[1])+1))
 if clip in {'broom','mount','land'}:frames|={round(i*.4,2) for i in range(math.ceil(a.frame_range[0]/.4),math.floor(a.frame_range[1]/.4)+1)}
 collisions=[]
 for f in sorted(frames):
    pose(clip,f);p={};b=[]
    for name,banks in meta.items():
        ev=bpy.data.objects[name].evaluated_get(graph);v=[ev.matrix_world@pt.co for pt in ev.data.vertices]
        for s,tri in banks.items():
            t=BVHTree.FromPolygons(v,tri,all_triangles=True)
            if s=='body':b.append(t)
            else:p.setdefault(s,[]).append(t)
    for s,trees in p.items():
        n=sum(len(t.overlap(tb)) for t in trees for tb in b)
        if n:collisions.append((f,s,n))
 outcome[clip]=collisions
 if collisions:print('PALM',clip,'max',max(collisions,key=lambda x:x[-1]),'range',collisions[0],collisions[-1],flush=True)
(out/'palm-body.json').write_text(json.dumps(outcome,indent=1),encoding='utf-8')
