"""Separate the locally parallel overlaps in the authored layered groom, in metres."""
import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

def apply(tolerance=.000048, iterations=10):
    objects=sorted((o for o in bpy.context.scene.objects if o.name.startswith('H20 Hair |')),key=lambda o:('brushed' not in o.name,'loose' in o.name))
    if len(objects)!=3:
        raise ValueError("Expected the root body, locks and fine strands")
    if objects[0].get('local_depth_checked'):
        return {'alreadySpaced':True}
    verts=[];seed=[]
    for ob in objects:
        verts.extend(v.co.copy() for v in ob.data.vertices)
    origin=Vector((0,.031,1.476))
    lift=[Vector(((v.x-origin.x)/.085**2,(v.y-origin.y)/.105**2,(v.z-origin.z)/.109**2)).normalized() for v in verts]
    weights=[0.0]*len(verts)
    for turn in range(iterations):
        tris=[];offset=0
        for ob in objects:
            bm=bmesh.new();bm.from_mesh(ob.data)
            for v in bm.verts:v.co=verts[offset+v.index]
            bm.normal_update()
            bmesh.ops.triangulate(bm,faces=list(bm.faces))
            tris.extend(tuple(offset+v.index for v in f.verts) for f in bm.faces)
            bm.free();offset+=len(ob.data.vertices)
        tri_sets=[set(t) for t in tris]
        tree=BVHTree.FromPolygons(verts,tris,all_triangles=True)
        normal=[(verts[b]-verts[a]).cross(verts[c]-verts[a]).normalized() for a,b,c in tris]
        hits=set()
        for i,(a,b,c) in enumerate(tris):
            va,vb,vc=verts[a],verts[b],verts[c]
            mid=(va+vb+vc)/3
            for p in (mid,mid.lerp(va,.6),mid.lerp(vb,.6),mid.lerp(vc,.6)):
                for loc,_,j,d in tree.find_nearest_range(p,tolerance):
                    if i==j or tri_sets[i]&tri_sets[j] or abs(normal[i].dot(normal[j]))<.9988:
                        continue
                    # The closest point must lie on the projected triangle, not
                    # merely on its boundary beside the other ribbon.
                    a2,b2,c2=(verts[k] for k in tris[j]);n2=normal[j]
                    if any((v-u).cross(p-u).dot(n2)<-2e-9 for u,v in ((a2,b2),(b2,c2),(c2,a2))):
                        continue
                    hits.add((min(i,j),max(i,j)))
        seed.append(len(hits))
        if not hits:
            break
        moved=set()
        for i,j in hits:
            # Keep the lower modelling layer and move the overlying strand.
            # A stable per-strip priority avoids shuffling lock order between passes.
            target=i if max(tris[i])>max(tris[j]) else j
            moved.update(tris[target])
        for v in moved:
            amount=.000174+.000029*((v*37+turn*13)%11)/10
            weights[v]+=amount
            verts[v]+=lift[v]*amount
    offset=0
    for obj in objects:
        for v in obj.data.vertices:
            v.co=verts[offset+v.index]
        offset+=len(obj.data.vertices);obj.data.update()
    objects[0]['local_depth_checked']=True
    return {'parallelPairsByPass':seed,'movedVertices':sum(x>0 for x in weights),'maxLiftMm':round(max(weights)*1000,3)}
