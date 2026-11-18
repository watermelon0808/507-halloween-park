"""Independent attempt17 foot patch. No builder import, scene creation or I/O at import.

Coordinates are metres in authored Blender +Z-up/+Y-forward. The caller supplies
the FINAL, already-tailored attempt16d3 BODY; this module never edits its vertices.
Only build_blender_shoes/apply_neutral use Blender, imported lazily.
"""
import math
import numpy as np

CHANGED_REST_BONES = tuple('HARRY_%s.%s' % (part, side)
                           for side in ('L', 'R') for part in ('Thigh', 'Shin', 'Foot', 'Toe'))


def _unique(points):
    return np.unique(np.round(np.asarray(points, dtype=float), 8), axis=0)


def section(vertices, triangles, z, side):
    """Actual triangle-plane crossings, not vertex-density medians.

    At the upper-thigh station the disconnected hands lie beyond |x|=.21m;
    the explicit central-body crop is recorded in the report, never called an
    anatomical ground truth or used to alter source skin.
    """
    v = np.asarray(vertices, float); tri = v[np.asarray(triangles, int)]
    tri = tri[(tri[:, :, 2].min(1) <= z) & (tri[:, :, 2].max(1) >= z)]
    out = []
    for t in tri:
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            if (a[2] < z <= b[2]) or (b[2] < z <= a[2]):
                p = a + (b - a) * ((z - a[2]) / (b[2] - a[2]))
                if p[0] * side > 0 and abs(p[0]) < .21:
                    out.append(p)
    result = _unique(out)
    if len(result) < 12:
        raise ValueError('Insufficient actual foot/leg section at ' + str(z))
    return result


def _center(points):
    return (points.min(0) + points.max(0)) / 2


def _hull(points):
    pts = sorted(set(map(tuple, np.asarray(points, float))))
    def cross(o, a, b):
        return (a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0])
    lo = []; hi = []
    for p in pts:
        while len(lo) > 1 and cross(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(hi) > 1 and cross(hi[-2], hi[-1], p) <= 0: hi.pop()
        hi.append(p)
    return np.array(lo[:-1] + hi[:-1], float)


def _rays_outline(points, origin, n=64, clearance=.006):
    """Convex support envelope with exact supporting-line offset; CCW rays."""
    directions = np.array([(math.cos(i*math.tau/n), math.sin(i*math.tau/n)) for i in range(n)])
    relative = np.asarray(points) - origin
    support = (relative @ directions.T).max(0) + clearance
    if support.min() <= 0: raise ValueError('Opening is outside foot support polygon')
    # Radius of each ray against ALL halfplanes, including offset side planes.
    radii = []
    for ray in directions:
        dots = directions @ ray; positive = dots > 1e-10
        radii.append(float(np.min(support[positive] / dots[positive])))
    return directions, np.array(radii)


def polygon_area_heading(points):
    """Principal axis of the actual filled sole, independent of vertex density."""
    p=np.asarray(points,float);q=np.roll(p,-1,axis=0)
    cross=p[:,0]*q[:,1]-q[:,0]*p[:,1];area=cross.sum()/2
    if area<=1e-8:raise ValueError('Sole footprint must be a positive CCW area')
    center=((p+q)*cross[:,None]).sum(0)/(6*area)
    xx=((p[:,0]**2+p[:,0]*q[:,0]+q[:,0]**2)*cross).sum()/12/area-center[0]**2
    yy=((p[:,1]**2+p[:,1]*q[:,1]+q[:,1]**2)*cross).sum()/12/area-center[1]**2
    xy=((2*p[:,0]*p[:,1]+p[:,0]*q[:,1]+q[:,0]*p[:,1]+2*q[:,0]*q[:,1])*cross).sum()/24/area-center[0]*center[1]
    values,vectors=np.linalg.eigh([[xx,xy],[xy,yy]]);axis=vectors[:,-1]
    if axis[1]<0:axis=-axis
    if values[-1]<values[0]*1.5:raise ValueError('Sole principal axis is ambiguous')
    return math.degrees(math.atan2(axis[0],axis[1]))


def fit_final_body(vertices, triangles, *, target_splay_degrees=7, floor_z=.0003008):
    """Measure actual final skin and return serializable binding/neutral frames."""
    v = _unique(vertices); original = np.asarray(vertices, float)
    frames = {}; reports = {}
    for side, sign in [('L', -1), ('R', 1)]:
        stations = {str(z): section(original, triangles, z, sign)
                    for z in [.12, .135, .15, .20, .35, .435, .50, .65, .70]}
        ankle = np.mean([_center(stations['0.12']), _center(stations['0.135'])], axis=0)
        ankle[2] = .1275
        knee = _center(stations['0.435']); knee[2] = .435
        # Hip joint is an estimate inside the measured proximal-thigh section.
        # It is NOT the median of the toes, nor a claim to an internal scan.
        hip = _center(stations['0.7']); hip[2] = .79
        foot = v[(v[:, 2] < .105) & (v[:, 0]*sign > 0)]
        if len(foot) < 100: raise ValueError('Missing final foot surface')
        cov = np.cov(foot[:, :2].T); _, eig = np.linalg.eigh(cov)
        axis = eig[:, -1]
        if axis[1] < 0: axis = -axis
        yaw = math.degrees(math.atan2(axis[0], axis[1]))
        transverse = np.array([axis[1], -axis[0]])
        center = foot[:, :2].mean(0); along = (foot[:, :2]-center) @ axis
        lo, hi = float(along.min()), float(along.max())
        heel_xy = center + axis*(lo+.12*(hi-lo))
        ball_xy = center + axis*(lo+.69*(hi-lo))
        toe_xy = center + axis*(lo+.93*(hi-lo))
        ball = np.r_[ball_xy, .046]; toe = np.r_[toe_xy, .038]
        collar_z = .135
        opening_points = stations['0.135'][:, :2]
        origin = _center(stations['0.135'])[:2]
        dirs, inner = _rays_outline(opening_points, origin, clearance=.0050)
        # Include the whole low skin below the collar, not just the sole/toes.
        cover = v[(v[:, 2] <= collar_z+1e-7) & (v[:, 0]*sign > 0)]
        _, outer = _rays_outline(cover[:, :2], origin, clearance=.0060)
        # The low boot needs a visible welt beside its throat even where the
        # ankle section is the widest local skin point. Six mm is authored
        # leather/sole wall width, not a relaxed skin-intersection tolerance.
        outer = np.maximum(outer, inner+.0060)
        if np.min(outer-inner) < .001:
            raise ValueError('Invalid shoe mouth / lower support relationship')
        shoe_yaw=polygon_area_heading(origin+dirs*outer[:,None])
        frames[side] = {'side': side, 'sign': sign, 'ankle': ankle.tolist(), 'knee': knee.tolist(),
            'hip': hip.tolist(), 'ball': ball.tolist(), 'toe': toe.tolist(), 'heelXY': heel_xy.tolist(),
            'axis': axis.tolist(), 'transverse': transverse.tolist(), 'restYawDegrees': shoe_yaw,
            'skinPcaYawDegrees': yaw, 'soleAreaYawDegrees': shoe_yaw,
            'neutralYawDegrees': sign*target_splay_degrees,
            # atan2(x,y) is a clockwise heading from +Y, whereas positive
            # Blender Z rotation is counterclockwise from +X. Their signs are
            # opposite: actual rotated sole heading = rest heading - delta.
            'neutralWorldZDeltaRadians': math.radians(shoe_yaw-sign*target_splay_degrees),
            'originXY': origin.tolist(), 'directions': dirs.tolist(), 'innerRadii': inner.tolist(),
            'outerRadii': outer.tolist(), 'collarZ': collar_z, 'floorZ': floor_z,
            'coverSkinPoints': cover.tolist(), 'footLengthMeters': hi-lo}
        reports[side] = {'sectionCenters': {z: _center(p).tolist() for z, p in stations.items()},
            'sectionSamples': {z: len(p) for z, p in stations.items()}, 'restYawDegrees': shoe_yaw,
            'skinPcaYawDegrees': yaw, 'soleAreaYawDegrees': shoe_yaw,
            'authoredNeutralYawDegrees': sign*target_splay_degrees,
            'oldAnkleX': sign*.1821762, 'ankleXCorrectionMeters': float(ankle[0]-sign*.1821762),
            'oldKneeX': sign*.1821762, 'kneeXCorrectionMeters': float(knee[0]-sign*.1821762),
            'oldHipX': sign*.1821762*.9, 'hipXCorrectionMeters': float(hip[0]-sign*.1821762*.9),
            'footSurfaceSamples': len(foot), 'coveredSkinSamples': len(cover),
            'hipMethod': 'Inside proximal-thigh z=.70 triangle contour midpoint, assigned joint height .79; internal anatomical estimate, not scan data.'}
    return frames, {'schema': 'harry-foot-binding-and-neutral-1', 'units': 'metres',
        'axes': 'Blender +Z up,+Y forward', 'sourceSkinCoordinatesEdited': False,
        'bindingRest': reports, 'authoredNeutralPose': {'targetSplayDegreesEachSide': target_splay_degrees,
        'method': 'Foot local delta conjugates a world +Z yaw about measured ankle; target heading is the filled sole polygon area principal axis, not repeated skin vertices. Source skin and binding rest stay unrotated. All review poses use this explicit neutral.'},
        'changedRestBones': list(CHANGED_REST_BONES),
        'limits': ['Hip centre is surface-based anatomical estimate.', 'Finite skin coverage checks and render review still required.',
                   'Old attempt15/16 leg rest profiles must not be paired with the new GLB.']}


def shoe_geometry(frame):
    """A planar outsole, heel/forefoot pads and open leather upper; no ellipse tube."""
    dirs = np.asarray(frame['directions']); origin = np.array(frame['originXY'])
    ri = np.array(frame['innerRadii']); ro = np.array(frame['outerRadii']); n = len(dirs)
    floor = frame['floorZ']; collar = frame['collarZ']; skin = np.array(frame['coverSkinPoints'])
    # Outer-to-inner loft rings. The mouth has no cap. Height constraints are
    # propagated to all four surrounding nodes; samples cannot sit above a
    # bilinear cell just because a vertex-density average underestimates them.
    us = np.array([1, .94, .82, .65, .44, .20, 0.])
    baseline = np.array([.015, .035, .055, .071, .092, .120, collar])
    heights = np.repeat(baseline[:, None], n, axis=1)
    for p in skin:
        d = p[:2]-origin; angle = math.atan2(d[1], d[0]) % math.tau
        a = angle/math.tau*n; j = int(a) % n; k = (j+1)%n; f = a-math.floor(a)
        inner = ri[j]*(1-f)+ri[k]*f; outer = ro[j]*(1-f)+ro[k]*f
        u = (np.linalg.norm(d)-inner)/(outer-inner)
        if u <= 0: continue  # actual ankle is inside the deliberately open throat
        if u > 1+1e-5: raise ValueError('Skin outside sole support')
        cell = max(0, min(len(us)-2, int(np.searchsorted(-us, -u))-1))
        for row in (cell, cell+1):
            if row == 0: continue  # bottom ring is a true welt attachment
            for col in (j,k): heights[row,col] = max(heights[row,col], p[2]+.007)
    # Local max smoothing retains every clearance constraint while avoiding spikes.
    for row in range(1,len(us)-1):
        heights[row] = np.maximum.reduce([heights[row],np.roll(heights[row],1),np.roll(heights[row],-1)])
    heights[-1] = collar
    upper_v = []
    for row,u in enumerate(us):
        radii = ri+(ro-ri)*u
        upper_v.extend(np.c_[origin+dirs*radii[:,None],heights[row]].tolist())
    # Turn the rim inward/down 1.1mm: genuine open edge, not a black capped cavity.
    upper_v.extend(np.c_[origin+dirs*(ri-.0011)[:,None],np.full(n,collar-.0011)].tolist())
    upper_v.extend(np.c_[origin+dirs*(ri-.0011)[:,None],np.full(n,collar-.011)].tolist())
    upper_f = []
    for row in range(len(us)+1):
        for j in range(n):
            a=row*n+j; b=row*n+(j+1)%n
            upper_f.append((a,b,b+n,a+n))
    outline = origin+dirs*ro[:,None]
    def prism(poly,bottom,top):
        count=len(poly); vv=np.r_[np.c_[poly,np.full(count,bottom)],np.c_[poly,np.full(count,top)]]
        ff=[tuple(range(count-1,-1,-1)),tuple(range(count,count*2))]
        ff.extend((j,(j+1)%count,(j+1)%count+count,j+count) for j in range(count))
        return {'vertices':vv.tolist(),'faces':ff}
    sole = prism(outline,floor+.003,floor+.0145)
    # Measured foot axis and an actual clipped footprint make a defined heel
    # instead of a second small decorative oval floating under the shoe.
    axis=np.array(frame['axis']); along=(outline-np.array(frame['heelXY']))@axis
    length=along.max()-along.min()
    def clip(poly,limit,keep_low):
        out=[]
        for a,b in zip(poly,np.roll(poly,-1,axis=0)):
            da=(a-np.array(frame['heelXY']))@axis-limit
            db=(b-np.array(frame['heelXY']))@axis-limit
            ia=da<=0 if keep_low else da>=0; ib=db<=0 if keep_low else db>=0
            if ia:out.append(a)
            if ia!=ib:out.append(a+(b-a)*da/(da-db))
        return np.array(out)
    heel = prism(clip(outline,along.min()+length*.31,True),floor,floor+.006)
    pad = prism(clip(outline,along.min()+length*.61,False),floor,floor+.004)
    return {'upper':{'vertices':upper_v,'faces':upper_f},'welt':sole,'heel':heel,'forefootPad':pad,
            'loft':{'u':us.tolist(),'heights':heights.tolist()},
            'opening':{'center':origin.tolist(),'radii':ri.tolist(),'z':collar}}


def leg_bones(frame, bone):
    """Call only inside the existing edit-mode rig builder; exactly eight names."""
    s=frame['side']; hip=frame['hip']; knee=frame['knee']; ankle=frame['ankle']; ball=frame['ball']; toe=frame['toe']
    bone('HARRY_Thigh.'+s,hip,knee,'HARRY_Pelvis','thigh.'+s)
    bone('HARRY_Shin.'+s,knee,ankle,'HARRY_Thigh.'+s,'shin.'+s)
    bone('HARRY_Foot.'+s,ankle,ball,'HARRY_Shin.'+s,'foot.'+s)
    bone('HARRY_Toe.'+s,ball,toe,'HARRY_Foot.'+s,'toe.'+s)


def build_blender_shoes(frames, object_mesh, curve_mesh, atlas_uv, materials):
    """No subdivisions: keep flat contact pads and the real open throat intact."""
    objects=[]
    for side,frame in frames.items():
        geo=shoe_geometry(frame)
        for part in ['upper','welt','heel','forefootPad']:
            g=geo[part]
            obj=object_mesh('Harry_Fitted_Leather_Shoe_'+side+'_'+part,g['vertices'],g['faces'],materials['leather'])
            obj['rigidBone']='HARRY_Foot.'+side
            obj['footPatchPart']=part
            atlas_uv(obj,'leather')
            # Keep planar sole/heel surfaces visually planar; leather upper smooth.
            for p in obj.data.polygons:p.use_smooth=part=='upper'
            objects.append(obj)
        # Lace crossings follow the actual upper grid just forward of the throat.
        from mathutils import Vector
        center=np.array(frame['originXY']); axis=np.array(frame['axis']); cross=np.array(frame['transverse'])
        hv=np.array(geo['upper']['vertices']); faces=geo['upper']['faces']
        def roof(xy):
            best=None
            for face in faces:
                for inds in [(face[0],face[1],face[2]),(face[0],face[2],face[3])]:
                    tri=hv[list(inds)]; a,b,c=tri[:,:2]
                    m=np.column_stack((b-a,c-a)); det=np.linalg.det(m)
                    if abs(det)<1e-12:continue
                    st=np.linalg.solve(m,xy-a)
                    if st.min()>=-1e-7 and st.sum()<=1+1e-7:
                        z=tri[0,2]+st[0]*(tri[1,2]-tri[0,2])+st[1]*(tri[2,2]-tri[0,2])
                        best=z if best is None else max(best,z)
            if best is None:raise ValueError('Lace leaves actual vamp surface')
            return best+.0014
        for k in range(4):
            mid=center+axis*(.038+k*.012); points=[]
            for off in [-.018,0,.018]:
                xy=mid+cross*off; points.append(Vector((xy[0],xy[1],roof(xy))))
            obj=curve_mesh('Harry_Fitted_Shoe_Lace_'+side+'_'+str(k),points,.0008,materials['metal'],resolution=2)
            obj['rigidBone']='HARRY_Foot.'+side; atlas_uv(obj,'metal'); objects.append(obj)
    return objects


def neutral_basis(rig, frames):
    from mathutils import Quaternion,Vector
    result={}
    for side,f in frames.items():
        rest=rig.data.bones['HARRY_Foot.'+side].matrix_local.to_quaternion()
        world=Quaternion(Vector((0,0,1)),f['neutralWorldZDeltaRadians'])
        result['HARRY_Foot.'+side]=rest.inverted() @ world @ rest
    return result


def apply_neutral(rig, frames):
    """Invoke after every full pose reset, including standing, raised and riding."""
    for name,q in neutral_basis(rig,frames).items():
        p=rig.pose.bones[name]; p.rotation_mode='QUATERNION'; p.rotation_quaternion=q


def apply_skin_foot_weights(body):
    """Match skin and rigid shoe below ankle, blend to shin above; no vertex edits.

    The old generic nearest-four-bones blend could otherwise make a rigid shoe
    rotate while some toe skin stayed behind. Only original vertices below .16m
    change weights; never palms, hair, torso, knees or mesh topology.
    """
    affected=0
    for v in body.data.vertices:
        if v.co.z>=.16:continue
        side='R' if v.co.x>0 else 'L'; t=max(0,min(1,(.16-v.co.z)/.06)); t=t*t*(3-2*t)
        for member in list(v.groups):body.vertex_groups[member.group].remove([v.index])
        for name,weight in [('HARRY_Foot.'+side,t),('HARRY_Shin.'+side,1-t)]:
            if weight>1e-8:
                group=body.vertex_groups.get(name) or body.vertex_groups.new(name=name)
                group.add([v.index],weight,'REPLACE')
        affected+=1
    return {'verticesReweightedBelowZ':.16,'affectedVertices':affected,'sourceCoordinatesEdited':False,
            'minimumFullFootWeightBelowZ':.10,'toeBoneRemainsForRuntimeButNoIndependentToeCurlInThisShoe':True}
