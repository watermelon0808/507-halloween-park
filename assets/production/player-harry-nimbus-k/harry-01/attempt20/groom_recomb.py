"""Refit existing fringe locks into the crown banks and comb the part in rest space."""
import importlib.util
from pathlib import Path
from math import sin,cos,pi,exp,acos
from mathutils import Vector,Quaternion
from mathutils.bvhtree import BVHTree
import bpy

def smooth(t):
    u=max(0,min(1,t))
    return u*u*(3-2*u)

def apply(check_spacing=True):
    cap=bpy.data.objects['H20 Hair | brushed undergrowth']
    cards=bpy.data.objects['H20 Hair | layered crown and fringe']
    fibres=bpy.data.objects['H20 Hair | loose fibre edge']
    if cards.get('front_roots_recombed'):
        return {'alreadyRecombed':True}
    if (len(cards.data.vertices),len(fibres.data.vertices))!=(38100,40920):
        raise ValueError('Expected the third groom revision')
    origin=Vector((0,.031,1.476));axis=Vector((.27,.40,.89)).normalized()
    shell=[v.co.copy() for v in cap.data.vertices]
    cv=[v.co.copy() for v in cards.data.vertices]
    fv=[v.co.copy() for v in fibres.data.vertices]
    old=[tuple(f.vertices) for f in cap.data.polygons]
    old.extend(tuple(len(shell)+i for i in f.vertices) for f in cards.data.polygons if max(f.vertices)<31450)
    tree=BVHTree.FromPolygons(shell+cv[:31450],old)
    sx=(Vector((1,0,0))-axis*axis.x).normalized();sy=axis.cross(sx)
    for bank in range(70):
        group,j=divmod(bank,5);base=31450+bank*95
        # Frontal roots start at varied points inside the lower locks. Tips keep their original edge.
        trim=.32+.14*sin(2.1*group+.58*j)+.080*cos(1.31*group-1.27*j)
        side=sin(group*.73+j*.36)
        if group in (0,1,12,13):
            trim+=.10
        centers=[cv[base+5*k+2] for k in range(19)]
        def centre(t):
            u=t*18;i=min(17,int(u));return centers[i].lerp(centers[i+1],u-i)
        def mapped(t,with_offset):
            q=trim+(1-trim)*t
            oldp=centre(q);fade=(1-smooth((t-.32)/.50))
            p=oldp+Vector((.0075*side*fade,(-.010-.008*cos(group*1.29+j*.82))*fade,0))
            n=(p-origin).normalized()
            point,_,_,_=tree.ray_cast(p+n*.027,-n,.061)
            if point is not None and (p-point).dot(n)<.021:
                below=-.0022-.0008*sin(group+j*.81)
                wanted=below+(0.0007-below)*smooth((t-.01)/.55)
                p=p.lerp(point+n*wanted,fade)
            offset=with_offset-centre(t)
            return p+offset
        for k in range(19):
            t=k/18
            for l in range(5):
                idx=base+k*5+l
                cards.data.vertices[idx].co=mapped(t,cv[idx])
        for k in range(7):
            seg=26140+(bank*7+k)*20
            for row in range(10):
                t=row/9
                for l in range(2):
                    idx=seg+row*2+l
                    fibres.data.vertices[idx].co=mapped(t,fv[idx])
        # Restyle selected internal strands as short, staggered roots that
        # cross the curved part. This breaks the pinwheel at the junction.
        if j==4 and group in (0,1,2,4,6,8,10,12,13):
            sense=1 if group in (1,4,8,13) else -1
            lane=(group%5-2)*.026
            phase=group*2.14
            def rootline(t):
                u=sense*(-.17+(.43+.07*cos(phase))*t)+.025*sin(2*pi*t+phase)
                v=lane+.094*cos(phase+.3)*t+.070*sin(t*pi+phase)*sin(pi*t)
                normal=(axis+sx*u+sy*v).normalized()
                p=origin+Vector((normal.x*.091,normal.y*.108,normal.z*.113))
                direction=(p-origin).normalized()
                hit,_,_,_=tree.ray_cast(p+direction*.024,-direction,.050)
                if hit is not None:p=hit
                lift=-.00150+(.00198+.00018*cos(phase))*sin(pi*(.015+.94*t))**.78
                return p+direction*lift,normal
            curves=[rootline(k/18) for k in range(19)]
            for k,(p,n) in enumerate(curves):
                t=k/18;along=curves[min(18,k+1)][0]-curves[max(0,k-1)][0]
                across=along.cross(n).normalized()
                hw=(.00043+.00013*cos(phase))*(.22+sin(pi*t)**.6)
                for l in range(5):
                    u=l/2-1;cards.data.vertices[base+5*k+l].co=p+across*u*hw+n*(1-u*u)*.00015
            for child in range(7):
                seg=26140+(bank*7+child)*20
                for row in range(10):
                    t=row/9;ix=row*2;p,n=curves[ix]
                    along=curves[min(18,ix+1)][0]-curves[max(0,ix-1)][0]
                    across=along.cross(n).normalized()
                    off=.00013*(child-3)*(.33+.72*sin(pi*t))+.00019*sin(t*5.8+child)*sin(pi*t)
                    rr=.000052*(.35+.65*sin(pi*t))
                    for l in range(2):fibres.data.vertices[seg+2*row+l].co=p+across*(off+rr*(2*l-1))+n*.00019
    # An actual hair whorl gently twists, with a short curved part displaced
    # from the point where the frontal tips appear to fan apart in a side view.
    def whorl(p):
        rel=p-origin
        local=Vector((rel.x/.09,rel.y/.107,rel.z/.112));size=local.length
        n=local/size;a=acos(max(-1,min(1,n.dot(axis))))
        if a>1.32:return p
        w=exp(-(a/.55)**2)
        turn=.72*exp(-(a/.44)**2)
        n=Quaternion(axis,turn)@n
        n=(n+Vector((-.13,-.20,0))*w).normalized()
        n*=size
        return origin+Vector((n.x*.09,n.y*.107,n.z*.112))
    for ob in (cap,cards,fibres):
        for v in ob.data.vertices:
            p=v.co.copy()
            if ob==fibres and v.index>=35940:
                s=((v.index-35940)//2 %15)/14
                p-=(p-origin).normalized()*.0034*sin(pi*s)**1.25
            v.co=whorl(p)
        ob.data.update()
    cards['front_roots_recombed']=True
    if cap.get('local_depth_checked'):
        del cap['local_depth_checked']
    if check_spacing:
        spec=importlib.util.spec_from_file_location('harry_groom_spacing',Path(__file__).with_name('groom_spacing.py'))
        module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
        return module.apply()
    return {'recombed':70}
