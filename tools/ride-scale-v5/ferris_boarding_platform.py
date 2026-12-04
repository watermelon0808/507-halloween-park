"""Machine-local, source-derived Ferris boarding ramp. Blender metres, Z up."""
from collections import Counter, defaultdict
import math

import bpy
import numpy as np
from mathutils import Vector
from mathutils.geometry import tessellate_polygon


DECK, LANDING = 8.58, 9.797
SOUTH, NORTH = -7.39, -5.74
HALF = .81
END = np.array([-HALF, -6.46])
START = END - np.array([math.sqrt(15**2 - 2.04**2), 2.04])
AXIS = (END - START) / 15
SIDE = np.array([-AXIS[1], AXIS[0]])


def _arrays(obj):
    mesh = obj.data
    mesh.calc_loop_triangles()
    def fetch(seq, key, n, dtype):
        data = np.empty(len(seq)*n, dtype=dtype)
        seq.foreach_get(key, data)
        return data.reshape(-1, n)
    points = fetch(mesh.vertices, 'co', 3, 'float32').astype(float)
    faces = fetch(mesh.loop_triangles, 'vertices', 3, 'int32')
    loops = fetch(mesh.loop_triangles, 'loops', 3, 'int32')
    uv = fetch(mesh.uv_layers.active.uv, 'vector', 2, 'float32')[loops]
    return points, faces, uv


def _clip(tri, uv, lo, hi):
    """Clip source faces retaining interpolated atlas coordinates across every cut."""
    lo, hi = np.asarray(lo), np.asarray(hi)
    maybe = ((tri.min(1) <= hi) & (tri.max(1) >= lo)).all(1)
    data = np.concatenate((tri[maybe], uv[maybe]), axis=2)
    for axis in range(3):
        for bound, sign in ((lo[axis], 1), (hi[axis], -1)):
            dist = (data[:,:,axis] - bound) * sign
            inside = dist >= -1e-9
            complete = data[inside.all(1)]
            fragments = []
            for index in np.flatnonzero(inside.any(1) & ~inside.all(1)):
                face = data[index]
                loop = []
                for a, b in ((2,0),(0,1),(1,2)):
                    va, vb = inside[index,a], inside[index,b]
                    if va != vb:
                        t = dist[index,a] / (dist[index,a]-dist[index,b])
                        p = face[a] + t*(face[b]-face[a])
                        p[axis] = bound
                        loop.append(p)
                    if vb:
                        loop.append(face[b])
                fragments.extend(([loop[0],loop[j],loop[j+1]] for j in range(1,len(loop)-1)))
            data = np.concatenate((complete,np.asarray(fragments).reshape(-1,3,5)))
    return data[:,:,:3], data[:,:,3:]


def _boundary(tri):
    pts,inv = np.unique(tri.reshape(-1,3).round(6),axis=0,return_inverse=True)
    f = inv.reshape(-1,3)
    ed = np.concatenate((f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]))
    sorted_edges = np.sort(ed,axis=1)
    _, first, count = np.unique(sorted_edges,axis=0,return_index=True,return_counts=True)
    return pts, ed[first[count==1]]


def _closed_cuts(tri,uv):
    """Cap only the sections exposed by sawing the original rail/edge piece."""
    pts,ed = _boundary(tri)
    if not len(ed):
        return tri,uv
    nxt=defaultdict(list)
    for a,b in ed:
        nxt[int(b)].append(int(a))
    caps=[]; corners=[]
    while nxt:
        start=next(iter(nxt)); loop=[start]; cur=start
        while cur in nxt:
            pending=nxt[cur]; new=pending.pop()
            if not pending: del nxt[cur]
            cur=new
            if cur==start: break
            loop.append(cur)
        if cur!=start or len(loop)<3: continue
        poly=pts[loop]
        inds=tessellate_polygon([[Vector(p) for p in poly]])
        if not inds:continue
        normal=np.linalg.svd(poly-poly.mean(0),full_matrices=False)[2][-1]
        directions=np.flatnonzero(np.arange(3)!=abs(normal).argmax())
        near=int(np.argmin(((tri.mean(1)-poly.mean(0))**2).sum(1)))
        tex=uv[near].mean(0)
        for ix in inds:
            t=poly[list(ix)];caps.append(t)
            corners.append(tex+(t-poly.mean(0))[:,directions]*.002)
    if not caps:return tri,uv
    return np.concatenate((tri,caps)),np.concatenate((uv,corners))


def _object(name, chunks, parent, collection, mat):
    tri=np.concatenate([x for x,_ in chunks]); uv=np.concatenate([u for _,u in chunks])
    pts,inv=np.unique(tri.reshape(-1,3).round(6),axis=0,return_inverse=True)
    faces=inv.reshape(-1,3)
    norm=np.cross(pts[faces[:,1]]-pts[faces[:,0]],pts[faces[:,2]]-pts[faces[:,0]])
    keep=np.linalg.norm(norm,axis=1)>1e-10
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(pts.tolist(),[],faces[keep].tolist())
    if mesh.validate():raise RuntimeError('Invalid boarding surface: '+name)
    mesh.materials.append(mat)
    tex=uv[keep].astype('float32')
    d1=tex[:,1].astype(float)-tex[:,0];d2=tex[:,2].astype(float)-tex[:,0]
    bad=abs(d1[:,0]*d2[:,1]-d1[:,1]*d2[:,0])<2e-12
    tex[bad]=np.clip(tex[bad].mean(1),.00002,.99998)[:,None,:]+np.array([[-1,-1],[1,-1],[0,1]])*.00001
    mesh.uv_layers.new(name='UVMap').uv.foreach_set('vector',tex.ravel())
    if "handrails" in name:
        # Close the original baluster grooves after cutting the donor to length.
        import bmesh
        bm=bmesh.new();bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.000015)
        bmesh.ops.dissolve_degenerate(bm,edges=list(bm.edges),dist=.000007)
        uv_layer=bm.loops.layers.uv.active
        uvs={v:next((l[uv_layer].uv.copy() for l in v.link_loops),None) for v in bm.verts}
        holes=bmesh.ops.holes_fill(bm,edges=[e for e in bm.edges if e.is_boundary],sides=0)['faces']
        for face in holes:
            for loop in face.loops:
                if uvs[loop.vert] is not None:loop[uv_layer].uv=uvs[loop.vert]
        if holes:bmesh.ops.triangulate(bm,faces=holes)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bm.to_mesh(mesh);bm.free()
    mesh.set_sharp_from_angle(angle=math.radians(52))
    ob=bpy.data.objects.new(name,mesh);collection.objects.link(ob);ob.parent=parent
    ob['donor']='Original Tripo station deck, perimeter fascia and balustrade, same texture atlas'
    return ob


class _Stock:
    def __init__(self,station):
        points,faces,self.uv=_arrays(station)
        self.tri=points[faces]
        n=np.cross(self.tri[:,1]-self.tri[:,0],self.tri[:,2]-self.tri[:,0])
        upward=n[:,2]/np.maximum(1e-12,np.linalg.norm(n,axis=1))>.80
        self.top=self.tri[upward];self.top_uv=self.uv[upward]
        # A five-metre portion of the already resized east perimeter rail.
        # Its axis follows the sloping plan line, so both faces of the original
        # grip and the slender vertical wood/metal members are retained.
        x,y,z=self.tri.transpose(2,0,1)
        rail=np.stack((y+6.60, x-(14.25+.172*y), z-8.635),axis=2)
        self.rail,self.rail_uv=_clip(rail,self.uv,[0.,-.38,0.],[5.,.38,1.25])
        # True outside face of a southern station deck beam including its
        # raised mouldings. Use local forward (−Y) as the exposed face.
        face_dir=n[:,1]/np.maximum(1e-12,np.linalg.norm(n,axis=1))
        outer=face_dir < -.28
        fascia=np.stack((x+2.1,-y-(12.65+.080*x),z-7.22),axis=2)
        self.fascia,self.fascia_uv=_clip(fascia[outer],self.uv[outer],[0.,-.26,0.],[4.2,.40,1.18])
        if min(len(self.rail),len(self.fascia))<25:raise ValueError('Station source does not match original panel stock')

    def surface(self,x0,x1,center_y,slope,half_width,height,thickness,source_rect=None):
        """Copy the surveyed source floor footprint; the new underside and cut edges close it."""
        tri=self.top.copy()
        if source_rect is None:
            x,y,z=tri.transpose(2,0,1)
            local=np.stack((x,y-(center_y+slope*(x-x0)),z),axis=2)
            part,uv=_clip(local,self.top_uv,[x0,-half_width,8.38],[x1,half_width,8.78])
            xx=part[:,:,0]; yy=center_y+slope*(xx-x0)+part[:,:,1]
        else:
            sx,sy=source_rect
            local=tri-np.array((sx,sy,0.))
            part,uv=_clip(local,self.top_uv,[0.,-half_width,8.38],[x1-x0,half_width,8.78])
            xx=part[:,:,0]+x0;yy=center_y+part[:,:,1]
        zz=height(xx,yy,part[:,:,2])
        roof=np.stack((xx,yy,zz),axis=2)
        pts,edges=_boundary(roof)
        side=[];tex=[]
        cornersuv=uv.reshape(-1,2)
        modelpoints=roof.reshape(-1,3)
        for i,j in edges:
            a,b=pts[i],pts[j];ad,bd=a.copy(),b.copy()
            ad[2]-=thickness;bd[2]-=thickness
            ca=cornersuv[np.square(modelpoints-a).sum(1).argmin()]
            cb=cornersuv[np.square(modelpoints-b).sum(1).argmin()]
            offset=np.array([0.,.002])
            side.extend(([a,ad,b],[b,ad,bd]))
            tex.extend(([ca,ca+offset,cb],[cb,ca+offset,cb+offset]))
        bottom=roof[:,::-1].copy();bottom[:,:,2]-=thickness
        return np.concatenate((roof,bottom,np.asarray(side))),np.concatenate((uv,uv[:,::-1],np.asarray(tex)))

    def guard(self,a,b,height):
        a,b=np.asarray(a),np.asarray(b);ab=b-a;length=np.linalg.norm(ab)
        along=ab/length;cross=np.array([-along[1],along[0]])
        chunks=[]
        count=max(1,round(length/4.70))
        for i in range(count):
            run=length/count
            donor_length=min(5.,max(.23,run))
            # Short returns start at an actual source spindle.
            offset=.28 if donor_length<2 else 0.
            part,uv=_clip(self.rail,self.rail_uv,[offset,-2.,-1.],[offset+donor_length,2.,2.])
            part,uv=_closed_cuts(part,uv)
            t=(part[:,:,0]-offset)/donor_length
            at=a+(i*run+.053+t[:,:,None]*(run-.106))*along + part[:,:,1,None]*.22*cross
            h=height(np.clip((i+t)/count,0.,1.))
            # Measured stock is about 1.05m high. Seat cut feet 4mm into deck.
            new=np.dstack((at,h+.074+part[:,:,2]*.947))
            if np.linalg.det(np.stack((along,cross),axis=1))>0:
                # Source canonical S=Y,L=X reverses the original handedness.
                new=new[:,::-1];uv=uv[:,::-1]
            chunks.append((new,uv))
        return chunks

    def _edge_profile(self,s0,h):
        # Intersect a station-edge triangle in the longitudinal/height plane.
        # Interpolate the outside relief and the true atlas position at that cut.
        q=self.fascia[:,:,[0,2]]
        d=q[:,1]-q[:,0];e=q[:,2]-q[:,0];k=np.array([s0,h])-q[:,0]
        det=d[:,0]*e[:,1]-d[:,1]*e[:,0]
        safe=np.where(abs(det)>1e-9,det,1.)
        t=(k[:,0]*e[:,1]-k[:,1]*e[:,0])/safe
        u=(d[:,0]*k[:,1]-d[:,1]*k[:,0])/safe
        ids=np.flatnonzero((abs(det)>1e-9)&(t>=0)&(u>=0)&(t+u<=1))
        if not len(ids):
            dif=q-np.array([s0,h])
            i,j=np.unravel_index(np.square(dif).sum(2).argmin(),dif.shape[:2])
            return self.fascia[i,j,1],self.fascia_uv[i,j]
        weights=np.stack((1.-t[ids]-u[ids],t[ids],u[ids]),axis=1)
        yy=(self.fascia[ids,:,1]*weights).sum(1)
        k=int(yy.argmax())
        return yy[k],(self.fascia_uv[ids[k]]*weights[k,:,None]).sum(0)

    def beam(self,a,b,bottom,top):
        """Retopologize the source fascia as one watertight extrusion per section."""
        a,b=np.asarray(a),np.asarray(b);span=b-a;length=np.linalg.norm(span)
        u=span/length;n=np.array([-u[1],u[0]])
        # Duplicate long donor sections along a single welded ring strip, retaining
        # the actual horizontal moulding ridges and atlas samples without duplicate end caps.
        length_steps=max(1,math.ceil(length/1.55))
        levels=np.array([.015,.19,.44,.66,.82,1.08,1.16])
        pos=[];texture=[]
        for j,t in enumerate(np.linspace(0,1,length_steps+1)):
            source_s=.15+3.90*(t if length_steps<4 else ((j%4)/3.))
            h0=float(bottom(t));h1=float(top(t))
            shell=[];at=[]
            for h in levels:
                depth,tex=self._edge_profile(source_s,h)
                shell.append((.028+.050*depth,h0+(h1-h0)*(h-.015)/1.145))
                at.append(tex)
            profile=[(k,w,z0) for k,(w,z0) in enumerate(shell)]
            profile += [(k,-w,z0) for k,(w,z0) in reversed(list(enumerate(shell)))]
            for k,w,z0 in profile:
                xy=a+t*span+w*n
                pos.append((*xy,z0));texture.append(at[k]+np.array([.0001 if w<0 else 0.,0.]))
        N=2*len(levels);F=[]
        for j in range(length_steps):
            for k in range(N):
                a0=j*N+k;b0=j*N+(k+1)%N
                F.extend(((a0,b0,b0+N),(a0,b0+N,a0+N)))
        for j in (0,length_steps):
            side=j*N
            for k in range(len(levels)-1):
                q=[side+k,side+k+1,side+N-2-k,side+N-1-k]
                if j==0:q=q[::-1]
                F.extend(((q[0],q[1],q[2]),(q[0],q[2],q[3])))
        p=np.asarray(pos);f=np.asarray(F);tx=np.asarray(texture)
        tri=p[f];vol=np.einsum('ij,ij->i',tri[:,0],np.cross(tri[:,1],tri[:,2])).sum()
        if vol<0:f=f[:,::-1]
        return [(p[f],tx[f])]


def fit_boarding_ramp(station,parent,collection):
    """Return the moving board and its JSON-compatible drive values, all in parent-local metres."""
    s=_Stock(station);mat=station.data.materials[0]
    def constant(value):
        return lambda t: np.zeros_like(t)+value
    dx=END[0]-START[0];slope=(END[1]-START[1])/dx
    def ramp_z(t):return DECK+.011+(LANDING-DECK-.011)*np.clip(t,0,1)
    def neutral_surface(x,y,z):
        return np.full_like(x,LANDING)
    def ramp_surface(x,y,z):
        t=np.clip((x-START[0])/dx,0,1)
        return ramp_z(t)+(z-DECK)*(1-t)**4-.006*t**5
    slope_deck=s.surface(START[0],END[0]+.019,START[1],slope,.563/AXIS[0],ramp_surface,.085)
    top=s.surface(-HALF,HALF,(NORTH+SOUTH)*.5,0.,(NORTH-SOUTH)*.5,neutral_surface,.013)
    _object('Boarding • source plank ramp and landing',[slope_deck,top],parent,collection,mat)
    rails=[];beams=[]
    guard_range=.530/AXIS[0]
    def curb_bottom(t):return np.maximum(DECK+.002,ramp_z(t)-.120)
    def curb_top(t):return ramp_z(t)+.094
    for sign in (-1,1):
        yoff=np.array([0.,sign*guard_range]);a=START+yoff;b=END+yoff
        rails.extend(s.guard(a,b,ramp_z))
        beams.extend(s.beam(a,b,curb_bottom,curb_top))
        for t in (.25,.51,.77,.976):
            c=a+t*(b-a);ad=c-.072*AXIS;bd=c+.072*AXIS
            beams.extend(s.beam(ad,bd,constant(DECK-.003),constant(float(ramp_z(t)-.085))))
    turns=[((HALF,SOUTH),(HALF,NORTH)),((-HALF,SOUTH),(HALF,SOUTH)),
           ((-HALF,SOUTH),(-HALF,END[1]-guard_range-.035)),
           ((-HALF,END[1]+guard_range+.035),(-HALF,NORTH)),
           ((-HALF,NORTH),(-.51,NORTH)),((.51,NORTH),(HALF,NORTH))]
    for aa,bb in turns:
        aa=np.array(aa);bb=np.array(bb);delta=bb-aa
        if np.linalg.norm(delta)>.25:
            rails.extend(s.guard(aa,bb,constant(LANDING)))
        # Moulded corner joints finish inside the edge, away from deck end faces.
        along=delta/np.linalg.norm(delta)
        beams.extend(s.beam(aa+.047*along,bb-.047*along,constant(LANDING-.155),constant(LANDING+.085)))
    for xx in (-.60,.60):
        # The receiver stays outside the moving board width and opens north.
        beams.extend(s.beam((xx,SOUTH+.10),(xx,NORTH-.05),constant(LANDING-.162),constant(LANDING-.018)))
        for yy in (SOUTH+.14,NORTH-.16):
            beams.extend(s.beam((xx-.080,yy),(xx+.080,yy),constant(DECK-.003),constant(LANDING-.12)))
    # Two source-edge bearings bridge the stationary rails under the sliding blade.
    # Their crown crosses the blade underside by 1 mm so it stays supported throughout its stroke.
    for yy in (-6.775,-5.876):
        beams.extend(s.beam((-.65,yy-.017),(.65,yy+.017),constant(9.655),constant(9.717)))
    _object('Boarding • original station handrails',rails,parent,collection,mat)
    _object('Boarding • moulded guide beams and supports',beams,parent,collection,mat)
    board_top=9.774
    open_y=-4.58;closed_y=-5.81
    # The same real planks make the narrow sliding blade. Its local north tip
    # sits at y=0, and its tail overlaps the cassette by 18cm when extended.
    donor=s.surface(-.45,.45,-.67,0.,.67,lambda x,y,z:np.full_like(x,board_top),.058,source_rect=(1.15,-8.1))
    board=_object('Boarding • telescoping source deck', [donor],parent,collection,mat)
    board.location.y=closed_y
    board['axis']='local +Y';board['closedY']=closed_y;board['openY']=open_y
    return board, {'axis':'Y','closedY':closed_y,'openY':open_y,'travelM':open_y-closed_y,
                   'widthM':.90,'bladeLengthM':1.34,'topM':board_top,'landingTopM':LANDING,
                   'lengthM':15.,'startXY':START.tolist(),'endXY':END.tolist(),
                   'outsideSweepNorthLimitY':NORTH+.06,'clearRampWidthM':.90}

def fit_station_guardrails(station):
    """Resize perimeter spindles about the surveyed floor and protect the four steel feet.

    Coordinates are in the metre-scale donor station after its dock height adjustment.
    The textured planks, stair treads and welded steel supports keep their original form.
    """
    if station.get('perimeterGuardHeightM'):
        return
    p,f,_=_arrays(station)
    x,y,z=p.T
    def smooth(v):
        t=np.clip(v,0.,1.)
        return t*t*(3.-2.*t)
    # Continuous stair pitch beneath the handrail. A broad tread is allowed to
    # rise above this line; nearest neighbours within actual tread extents stay fixed.
    left=np.minimum(DECK,np.maximum(.85,8.58+.692*(x+24.65)))
    right=np.minimum(DECK,np.maximum(.85,8.58-.712*(x-22.63)))
    base=np.where(x<0,left,right)
    # An A-frame post has a 2.2 x 4.1m rectangular cross section at 14m.
    # Give surface, gussets and feet a larger keep-out, including the two transitions.
    cx=21.40-.397*z
    dy=10.10-.172*z
    eastwest=np.abs(np.abs(x)-cx)
    northsouth=np.abs(np.abs(y+3.575)-dy)
    distance=np.maximum((eastwest-1.55)/.72,(northsouth-2.42)/.74)
    clear_steel=smooth(distance)
    # Restrict moving vertices to the perimeter. The two approaches follow
    # narrow straight rails on either side of their steps; the two flat return
    # corridors join the oblique east/west borders of the skewed deck.
    left_stair=(x < -19.1)&(y < -3.05)&(y > -12.5)
    right_stair=(x > 15.0)&(y > 3.35)&(y < 11.2)
    # Railing vertices in the main deck have no other above-floor objects
    # nearby apart from the analytically protected machine legs. The lower
    # structural blocks lying outside this deck do not enter this band.
    main=(x>=-24.3)&(x<=18.65)&(
        (np.abs(y-(-12.70-.079*x))<.76)
        |(np.abs(y-(6.72+.147*x))<.84)
        |(np.abs(x-(14.25+.172*y))<.88)
        |(np.abs(x-(-21.52+.394*y))<.90)
    )
    # The throat is deliberately left open at both ends of the main aisle.
    # Keep the walking surface and the nosings completely untouched, including
    # risers above interpolated pitch. Only move vertices on guard side bands
    # on the flights and flats there.
    approach_band=(np.abs(y+10.91)<.74)|(np.abs(y+5.29)<.79)
    exit_band=(np.abs(y-4.54)<.85)|(np.abs(y-9.86)<.84)
    scope=main|(left_stair&approach_band)|(right_stair&exit_band)
    # Match the prior local east-rail correction at the docking corner; its
    # already correct central run is left exactly where it was.
    old_east=smooth((x-11.25)/.8)*smooth((15.9-x)/.7)*smooth((y+8.2)/1.35)*smooth((1.-y)/1.65)
    # The generated treads have 0.4 to 0.65m risers. Use the measured
    # continuous pitch here, keeping natural variation against each tread.
    original_top=np.interp(x,[-36.5,-35,-33,-30,-27,-25.3,-24.,22.5,24.,27.,32.,34.3],
         [5.73,6.69,8.12,10.02,11.87,12.8,12.78,12.79,12.23,10.29,6.96,5.47])
    nominal=(1.-old_east)*(original_top-base)+old_east*1.10
    h=z-base
    # Main deck has up to 0.24m of moulded fascia. Leave that and the original
    # tread caps fully intact. On steps use a slightly deeper allowance.
    toe=np.where((x < -24.65)|(x>22.63),.39,.23)
    above=np.maximum(0.,h-toe)
    target=base+np.minimum(h,toe)+above*(1.10-toe)/(nominal-toe)
    blend=scope*clear_steel*(z<13.18)*(h>toe)
    new=p.copy();new[:,2]=z+(target-z)*blend
    station.data.vertices.foreach_set('co',new.astype('float32').ravel());station.data.update()
    station['perimeterGuardHeightM']=1.10
    return {'changedVertices':int(np.count_nonzero(abs(new[:,2]-z)>.0001)),
            'protectedSteelVertices':int(np.count_nonzero((distance<=0)&(z<=13.18))),
            'maxSteelKeepOutDisplacementM':float(np.max(abs(new[distance<=0,2]-z[distance<=0]),initial=0))}

