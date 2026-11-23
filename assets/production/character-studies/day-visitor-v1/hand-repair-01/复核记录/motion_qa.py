"""Evaluate actual mesh-tip displacement, two-hand contacts, and local phalanx motion."""
from pathlib import Path
import json, math, runpy
shared=runpy.run_path(str(Path(__file__).with_name('review_hands.py')))
globals().update({k:v for k,v in shared.items() if not k.startswith('__')})
skin_parts={}
for ob in char:
    cls=hand_classes[ob.name]
    ob.data.calc_loop_triangles()
    groups={}
    for tri in ob.data.loop_triangles:
        labels=[cls[i] for i in tri.vertices]
        if all(z[0]==labels[0][0] and (z[1] or z[2].startswith('Hand_')) for z in labels):
            groups.setdefault(labels[0][0],[]).append(tuple(tri.vertices))
    skin_parts[ob.name]=groups
tips={}
for s in 'LR':
    for name in digit_names:
        joints=[b for b in rig.data.bones if b.name.endswith('_'+s) and finger_of(b.name)==name]
        tip=max(joints,key=lambda b:len(b.parent_recursive))
        tipw=rig.matrix_world@tip.tail_local
        options=[((ob.matrix_world@v.co-tipw).length,ob.name,v.index) for ob in char for v in ob.data.vertices if hand_classes[ob.name][v.index][:2]==(s,name)]
        dx,obj,vid=min(options)
        tips[s+'/'+name]=(obj,vid,s)
stats={}
for clip,act in actions.items():
    lastQ={};lastP={};qworst=[0];pworst=[0];cross=[];distance={};wpos={}
    for frame in range(math.ceil(act.frame_range[0]),math.floor(act.frame_range[1])+1):
        pose(clip,frame)
        for b in rig.pose.bones:
            if not finger_of(b.name):continue
            q=b.matrix_basis.to_quaternion().normalized()
            if b.name in lastQ:
                deg=2*math.degrees(math.acos(min(1,abs(q.dot(lastQ[b.name])))))
                if deg>qworst[0]:qworst=[round(deg,3),frame,b.name]
            lastQ[b.name]=q
        evalOb={ob.name:ob.evaluated_get(graph) for ob in char}
        trees={'L':[],'R':[]}
        for ob in char:
            if not skin_parts[ob.name]:continue
            ev=evalOb[ob.name]
            verts=[ev.matrix_world@v.co for v in ev.data.vertices]
            for side,tri in skin_parts[ob.name].items():
                if side:trees[side].append(BVHTree.FromPolygons(verts,tri,all_triangles=True))
        n=sum(len(x.overlap(y)) for x in trees['L'] for y in trees['R'])
        if n:cross.append([frame,n])
        for ident,(name,vid,side) in tips.items():
            ev=evalOb[name]
            v=ev.matrix_world@ev.data.vertices[vid].co
            local=(rig.matrix_world@hands[side].matrix).inverted_safe()@v
            if ident in lastP:
                mm=(local-lastP[ident]).length*1000
                if mm>pworst[0]:pworst=[round(mm,3),frame,ident]
            if ident not in wpos:wpos[ident]=v.copy()
            distance[ident]=max(distance.get(ident,0),(v-wpos[ident]).length)
            lastP[ident]=local
    stats[clip]={'local_phalanx_angular_step_deg_frame_bone':qworst,'skin_tip_step_in_wrist_space_mm_frame_digit':pworst,'left_right_skin_cross_frame_triangles':cross,'max_world_excursion_of_each_skin_tip_mm':{k:round(v*1000,2) for k,v in distance.items()}}
Path(out/'motion-scan.json').write_text(json.dumps(stats,indent=1),encoding='utf-8')
for n,rec in stats.items():print('CHECK',n,list(rec.values())[:3],flush=True)
