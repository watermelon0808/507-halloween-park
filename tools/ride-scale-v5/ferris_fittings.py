"""Finish the original Ferris assembly without changing any passenger transforms."""
from collections import Counter
from copy import deepcopy
import math
import numpy as np


def material_islands(points, indices):
    _, inv = np.unique(points.round(5), axis=0, return_inverse=True)
    parents = np.arange(int(inv.max()) + 1)
    def find(i):
        while parents[i] != i:
            parents[i] = parents[parents[i]]
            i = parents[i]
        return i
    for tri in inv[indices]:
        a = find(tri[0])
        parents[find(tri[1])] = parents[find(tri[2])] = a
    ids = np.array([find(i) for i in inv])
    return [np.flatnonzero(ids==k) for k in np.unique(ids)]


def triangles_for_cap(x, y, z, radius, depth):
    """Hexagonal bolt head with a chamfer, and a rear skirt seated inside its plate."""
    side = 1 if depth > 0 else -1
    levels = [(z, radius), (z+depth*0.68, radius), (z+depth, radius*.81)]
    rings = [[[x+r*math.cos(a*math.tau/6), y+r*math.sin(a*math.tau/6), h]
              for a in range(6)] for h,r in levels]
    triangles = []
    for ring in range(2):
        for i in range(6):
            j = (i+1)%6
            a,b,c,d = rings[ring][i],rings[ring][j],rings[ring+1][j],rings[ring+1][i]
            triangles.extend([(a,b,c),(a,c,d)])
    for i in range(1,5):
        triangles.extend([(rings[0][0],rings[0][i+1],rings[0][i]),
                          (rings[2][0],rings[2][i],rings[2][i+1])])
    return np.array(triangles if side==1 else [t[::-1] for t in triangles], dtype='<f4')


def stitched_panel():
    """A cloth-covered kick panel folded over a rounded, rigid door insert."""
    rings=[]
    for z,inset in [(-.027,.012),(-.019,0),(.019,0),(.027,.012)]:
        left,right=.021+inset,.879-inset
        low,high=-.62+inset,-.312-inset
        r=.024
        ring=[(left+r,low),(right-r,low),(right,low+r),(right,high-r),
              (right-r,high),(left+r,high),(left,high-r),(left,low+r)]
        rings.append([(x,y,z) for x,y in ring])
    faces=[]
    for a,b in zip(rings,rings[1:]):
        for i in range(8):
            j=(i+1)%8
            faces.extend([(a[i],a[j],b[j]),(a[i],b[j],b[i])])
    for i in range(1,7):
        faces.extend([(rings[0][0],rings[0][i+1],rings[0][i]),(rings[-1][0],rings[-1][i],rings[-1][i+1])])
    return np.array(faces,dtype='<f4')


def finished_geometry(doc, payload):
    streams = {}
    original_acc = deepcopy(doc['accessors'])
    original_views = deepcopy(doc['bufferViews'])
    variants = {}
    def array(i):
        acc = original_acc[i]
        view = original_views[acc['bufferView']]
        assert 'byteStride' not in view and not acc.get('byteOffset')
        return np.frombuffer(payload, dtype={5123:'<u2',5125:'<u4',5126:'<f4'}[acc['componentType']],
            count=acc['count']*{'VEC3':3,'VEC2':2,'SCALAR':1}[acc['type']], offset=view.get('byteOffset',0)
            ).reshape(acc['count'],-1).copy()
    def replace(i, values):
        packed=values.tobytes()
        for existing in variants.get(i, []):
            if streams[doc['accessors'][existing]['bufferView']] == packed:
                return existing
        if i in variants:
            acc=deepcopy(original_acc[i])
            view=deepcopy(original_views[acc['bufferView']])
            acc['bufferView']=len(doc['bufferViews'])
            doc['bufferViews'].append(view)
            target=len(doc['accessors'])
            doc['accessors'].append(acc)
        else:
            target=i
            acc=doc['accessors'][target]
        acc['count']=len(values)
        if 'min' in acc: acc['min']=values.min(axis=0).reshape(-1).tolist()
        if 'max' in acc: acc['max']=values.max(axis=0).reshape(-1).tolist()
        streams[acc['bufferView']] = packed
        variants.setdefault(i,[]).append(target)
        return target
    totals=Counter()
    for node in doc['nodes']:
        name=node['name']
        if 'mesh' not in node: continue
        for part in doc['meshes'][node['mesh']]['primitives']:
            attr=part['attributes']
            pts,norm,uv=[array(attr[k]) for k in ['POSITION','NORMAL','TEXCOORD_0']]
            indices=array(part['indices']).reshape(-1,3)
            unbolt=np.zeros(len(pts),dtype=bool)
            if name.startswith('W1_cabin_pivot'):
                for group in material_islands(pts,indices):
                    p=pts[group].copy()
                    x,y,z=p.mean(axis=0)
                    # The occupied bench faces the lake. Turn the spare facing
                    # bench toward the aisle so guests look through the glazing.
                    furniture=(name.endswith('wood') and len(group)==216 or
                               name.endswith('cloth') and len(group)==216 or
                               name.endswith('iron') and len(group)==16 and -.5<y<-.35 or
                               name.endswith('bronze') and (
                                 len(group)==128 and -.38<y<-.28 or len(group)==16 and -.3<y<-.2))
                    if not furniture:
                        if name.endswith('cloth') and p[:,1].max()<-.45:
                            # The original shell was enlarged with the whole ride.
                            # A one-metre sill with glass above gives the seated
                            # visitor a view of the actual park below.
                            pts[group,1]-=.245*np.clip((p[:,1]+1.14)/.65,0,1)
                            if len(group)==90 and z>.75:
                                # The hinged door already supplies this panel.
                                # Remove the old stationary face from its doorway.
                                unbolt[group]=True
                        elif name.endswith('bronze') and -.56<y<-.46 and len(group) in (96,512):
                            pts[group,1]-=.245
                        continue
                    p[:,1]=-.60+(p[:,1]+.60)*.58
                    n=norm[group].copy()
                    n[:,1]/=.58
                    if z>0:
                        p[:,0],p[:,2]=.77+.68*(p[:,2]-.47),-.042-.66*p[:,0]
                        n[:,0],n[:,2]=n[:,2]/.68,-n[:,0]/.66
                    else:
                        p[:,2]+=.115  # Existing hip marker rests over the seat pan.
                    norm[group]=n/np.maximum(np.linalg.norm(n,axis=1)[:,None],1e-12)
                    pts[group]=p
            if name.startswith('W1_door') and name.endswith('bronze'):
                for group in material_islands(pts,indices):
                    p=pts[group]
                    if len(group)==128:
                        pts[group]+=np.array([.053,0,-.049])
                    elif np.ptp(p[:,1])>1.5:
                        pts[group,1]=p[:,1]-.65*np.clip(1-p[:,1]/1.72,0,1)
                    elif p[:,1].max()<.08:
                        pts[group,1]-=.64
                    elif .32<p[:,1].min() and p[:,1].max()<.5:
                        pts[group,1]-=.712
            elif name.startswith('W1_door') and name.endswith('glass'):
                # Keep a full-height door. Its pane now reaches the low kick
                # plate, clearing the forward sightline on a real-scale rider.
                pts[:,1]-=.725*np.clip((1.65-pts[:,1])/1.20,0,1)
            elif name.startswith('W1_cabin_pivot') and name.endswith('glass'):
                # Narrow gasket setback between the timber seat back and new glazing.
                pts[:,2]*=.985
                pts[:,1]-=.245*np.clip((1.26-pts[:,1])/1.72,0,1)
            elif name.startswith('W1_cabin_pivot') and name.endswith('bronze'):
                for group in material_islands(pts,indices):
                    if len(group)==32 and pts[group,2].max()<-.9:pts[group,2]+=.025
            elif name=='W1_ride-ferris__E2_iron':
                for group in material_islands(pts,indices):
                    p=pts[group]
                    if len(group)==128 and p[:,1].min()>3.4 and p[:,1].max()<4.0:
                        pts[group,1]=3.73+(p[:,1]-3.73)*1.35
            pos=pts[indices].astype(float)
            weighted=np.cross(pos[:,1]-pos[:,0],pos[:,2]-pos[:,0])
            usable=np.linalg.norm(weighted,axis=1)>2e-9
            # Identical posts at rail corners in the source share the same winding.
            _,point_id=np.unique(pts.round(6),axis=0,return_inverse=True)
            face_keys=np.sort(point_id[indices],axis=1)
            _,first=np.unique(face_keys,axis=0,return_index=True)
            keep=np.zeros(len(indices),dtype=bool);keep[first]=True;keep&=usable
            totals['zero_area_triangles_removed']+=int((~usable).sum())
            totals['duplicate_triangles_removed']+=int((~keep & usable).sum())
            if unbolt.any():
                keep&=~unbolt[indices].all(axis=1)
                totals['fixed_door_infills_removed']+=1
            if name.startswith('W1_cabin_pivot') and name.endswith('bronze'):
                center=pos.mean(axis=1)
                opening=(np.abs(center[:,0])<.49)&(center[:,2]>.7)&(center[:,1]>-.81)&(center[:,1]<-.68)
                keep&=~opening
            faces=indices[keep].copy()
            pos=pts[faces]
            orig=uv[faces].astype(float)
            du,dv=orig[:,1]-orig[:,0],orig[:,2]-orig[:,0]
            bad=np.abs(du[:,0]*dv[:,1]-du[:,1]*dv[:,0])<1e-10
            # Existing wall-grain/roof UV islands stay intact. Give each collapsed
            # cylinder cap an orientation-preserving planar patch from the tiled PBR.
            def projections(tris):
                vec=np.cross(tris[:,1]-tris[:,0],tris[:,2]-tris[:,0])
                axes=np.argmax(abs(vec),axis=1)
                patch=np.empty((len(tris),3,2),dtype='<f4')
                for axis in range(3):
                    mask=axes==axis
                    if np.any(mask):
                        coords=tris[mask][:,:,[(axis+1)%3,(axis+2)%3]].copy()
                        # Repeat at physical scale without letting long beam UVs drift.
                        # A common integer tile offset preserves derivatives.
                        coords*=.48
                        coords-=np.floor(coords[:,0:1,:])
                        patch[mask]=coords
                return patch
            extras=[]
            if name.startswith('W1_door') and name.endswith('cloth'):
                # Legacy beveled door inserts contain sub-micron folded faces.
                # Fit a fresh chamfered retainer inside the existing hinged frame.
                faces=faces[:0]
                bad=bad[:0]
                extras.append(stitched_panel())
                totals['door_inserts_rebuilt']+=1
            if name=='W1_rotor__E2_bronze':
                for sign in (-1,1):
                    for i in range(12):
                        a=i*math.tau/12
                        extras.append(triangles_for_cap(math.cos(a)*1.33,math.sin(a)*1.33,
                                                        sign*.468,.069,sign*.10))
                totals['visible_hub_bolts']=24
            # Split only corrected caps at UV seams so adjacent authored side UVs survive.
            if bad.any():
                new=pos[bad]
                new_i=np.arange(new.shape[0]*3).reshape(-1,3)+len(pts)
                patch=projections(new)
                pts=np.concatenate([pts,new.reshape(-1,3)])
                norm=np.concatenate([norm,norm[faces[bad]].reshape(-1,3)])
                uv=np.concatenate([uv,patch.reshape(-1,2)])
                faces[bad]=new_i
            totals['uv_triangles_repaired']+=int(bad.sum())
            if extras:
                new=np.concatenate(extras)
                n=np.cross(new[:,1]-new[:,0],new[:,2]-new[:,0])
                n/=np.linalg.norm(n,axis=1,keepdims=True)
                new_i=np.arange(new.shape[0]*3).reshape(-1,3)+len(pts)
                faces=np.concatenate([faces,new_i])
                pts=np.concatenate([pts,new.reshape(-1,3)])
                uv=np.concatenate([uv,projections(new).reshape(-1,2)])
                norm=np.concatenate([norm,np.repeat(n,3,axis=0)])
            full=np.concatenate([pts[faces].reshape(-1,3),norm[faces].reshape(-1,3),uv[faces].reshape(-1,2)],axis=1)
            unique,index=np.unique(full,axis=0,return_inverse=True)
            assert len(unique)<65536 or indices.dtype.itemsize==4
            attr['POSITION']=replace(attr['POSITION'],np.ascontiguousarray(unique[:,:3],dtype='<f4'))
            attr['NORMAL']=replace(attr['NORMAL'],np.ascontiguousarray(unique[:,3:6],dtype='<f4'))
            attr['TEXCOORD_0']=replace(attr['TEXCOORD_0'],np.ascontiguousarray(unique[:,6:],dtype='<f4'))
            part['indices']=replace(part['indices'],index.reshape(-1,1).astype(indices.dtype))
    fresh = bytearray()
    for i,view in enumerate(doc['bufferViews']):
        start=view.get('byteOffset',0)
        data=streams.get(i,payload[start:start+view['byteLength']])
        fresh.extend(b'\x00'*(-len(fresh)%4))
        view.update(byteOffset=len(fresh),byteLength=len(data))
        fresh.extend(data)
    doc['buffers'][0]['byteLength']=len(fresh)
    fresh.extend(b'\x00'*(-len(fresh)%4))
    return fresh,totals
