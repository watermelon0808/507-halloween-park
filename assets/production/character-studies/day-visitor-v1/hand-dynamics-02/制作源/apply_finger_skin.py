"""Apply the localized, pose-fitted finger weights to the review avatar in Blender.

The companion NPZ contains only selected hand vertices in their original vertex order.
No bone transformations, arm volumes, actions, meshes or material settings are replaced.
"""
from pathlib import Path
import bpy,numpy as np

def apply_finger_skin(arms=None,weights_path=None):
    arms=arms or bpy.data.objects["VisitorArms"]
    data=np.load(weights_path or Path(__file__).with_name("finger_skin_weights.npz"))
    names=data['group_names'].tolist()
    allowed=set(str(x) for x in names)
    mapping={n:arms.vertex_groups[n] for n in names}
    count=0
    for vid,ref_co,indices,values in zip(data['vid'],data['rest'],data['groups'],data['weights']):
        v=arms.data.vertices[int(vid)]
        if np.linalg.norm(np.asarray(v.co,dtype='f')-ref_co)>.0002:
            raise ValueError(f'Hand vertex order or scale changed at {vid}. Apply to the final 1.76 m review mesh.')
        old=[(arms.vertex_groups[g.group].name,g.weight) for g in v.groups]
        # An independently rebuilt wrist can retain reserved forearm influence at the join.
        reserved=sum(val for nm,val in old if nm not in allowed)
        budget=max(0,1-reserved)
        for nm,val in old:
            if nm in allowed:mapping[nm].remove([int(vid)])
        for gid,fraction in zip(indices,values):
            if fraction>0 and budget>0:
                mapping[names[int(gid)]].add([int(vid)],float(budget*fraction),'REPLACE')
        count+=1
    arms.data.update()
    return count
