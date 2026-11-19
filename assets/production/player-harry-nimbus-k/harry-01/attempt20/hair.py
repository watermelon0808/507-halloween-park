"""Short, hand-directed first-year groom. Run apply() on an H19 working copy."""
from pathlib import Path
from math import sin, cos, atan2, acos, pi, exp, tau, sqrt
import random, struct, zlib
import importlib.util
import numpy as np
import bpy
from mathutils import Vector

TEXTURES=Path(__file__).resolve().parent/'textures'
ORIGIN=Vector((0,.031,1.476))
CROWN=Vector((.27,.40,.89)).normalized()
SIDE=(Vector((1,0,0))-CROWN*CROWN.x).normalized()
FRONT=CROWN.cross(SIDE).normalized()

def png(path,rgb):
    data=np.ascontiguousarray(np.clip(rgb,0,255).astype(np.uint8)[::-1])
    h,w,channels=data.shape
    def chunk(name,payload):
        return struct.pack('>I',len(payload))+name+payload+struct.pack('>I',zlib.crc32(name+payload))
    path.write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,6 if channels==4 else 2,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(b'\0'+r.tobytes() for r in data),6))+chunk(b'IEND',b''))

def paint_groom():
    """Paint individual hairs along four lock profiles. Background retains brown RGB in cutout areas."""
    TEXTURES.mkdir(exist_ok=True)
    rng=np.random.default_rng(50920)
    w,h=512,1024
    t=(np.arange(h,dtype='float32')+.5)/h
    k=np.arange(h)[:,None]
    planes=[];normals=[];roughs=[]
    for lane in range(4):
        a=np.zeros((h,w),dtype='float32')
        tone=np.zeros_like(a)
        height=np.zeros_like(a)
        base=39+lane*.9
        # Centre remains dense; outlying bundles fork and terminate independently.
        count=(240,181,139,93)[lane]
        for j in range(count):
            u=(j+rng.uniform(.05,.94))/count
            local=rng.uniform(-1,1)
            taper=(.80+.20*np.sin(t*pi))*(1-.13*t**2)
            bend=.033*np.sin(t*pi*1.7+1.5*lane)+.022*np.sin(t*tau*1.8+2.2*u+lane)
            bend+=.021*np.sin(t*5.8+12*u)*np.sin(t*pi)+.007*np.sin(t*8+18*u)
            x=(.5+(u-.5)*taper+bend+local*.006*np.sin(t*8+u*6))*w
            tip=np.clip(.82+.15*np.cos(u*14+lane)**2+rng.uniform(-.080,.10)-.085*abs(u-.5),.55,1.02)
            span=rng.uniform(1.25,2.9)*((.42+.68*np.minimum(1,t*12))*(.25+.75*np.clip((tip-t)*10,0,1)))
            # Subpixel edge coverage supplies clean masks at medium distance.
            center=np.floor(x).astype(np.int32)[:,None]
            ids=np.clip(center+np.arange(-5,6)[None,:],0,w-1)
            d=(ids-x[:,None])/np.maximum(.35,span[:,None])
            mask=np.clip(1.38-np.abs(d),0,1)*np.clip((tip-t)*150,0,1)[:,None]
            value=(rng.normal(0,7.4)+5.5*np.sin(u*33+lane)+2.7*np.sin(u*103))
            v=base+value+2.7*np.sin(t*5+u*9)[:,None]
            a[k,ids]=np.maximum(a[k,ids],mask)
            tone[k,ids]=tone[k,ids]*(1-mask)+v*mask
            height[k,ids]=height[k,ids]*(1-mask)+(.38+(.35+.25*np.cos(u*20))*np.clip(1-d*d,0,1))*mask
        grid=np.linspace(0,1,w,endpoint=False)[None,:]
        neutral=base+3.6*np.cos(grid*102+2.9*np.sin(t[:,None]*5))
        tone=np.where(a>.08,tone/np.maximum(.30,a),neutral)
        root_dark=2.7*(1-np.minimum(t*3,1))[:,None]
        red=tone-root_dark
        planes.append(np.dstack([red*1.20+5,red*.90+3,red*.73+3,255*a]))
        gradient=np.gradient(height,axis=1)
        nx=np.clip(-gradient*.87,-.44,.44)
        normals.append(np.dstack([127.5+nx*127.5,127.5+0*nx,127.5+127.5*np.sqrt(1-nx*nx)]))
        rough=np.clip(177+(tone-base)*.8+10*np.cos(grid*18+t[:,None]*2),157,200)
        roughs.append(np.dstack([rough,rough,rough]))
    png(TEXTURES/'groom-locks.png',np.concatenate(planes,axis=1))
    png(TEXTURES/'groom-grain.png',np.concatenate(normals,axis=1))
    png(TEXTURES/'groom-roughness.png',np.concatenate(roughs,axis=1))

def sample_phi(phi,q):
    # Nonuniform turn through the part, per bank. Tips at the temples counterturn gently toward the ears.
    swirl=.40*cos(phi+.38)+.14*sin(2*phi-.78)
    drift=swirl*(1-q)**1.45+.105*sin(pi*q)*sin(3*phi+q*2.2)+.095*sin(2.4*pi*q+3*phi)*sin(pi*q)
    a=phi+drift
    return FRONT*cos(a)+SIDE*sin(a)

def margin(n):
    az=atan2(n.x,n.y);s=abs(az)
    # Break above the left brow, longer bank over the opposite brow, clear the ear bowl.
    return (1.29-.29*exp(-((az-.42)/.42)**2)+.19*exp(-((az+.55)/.37)**2)
            +.76*min(1,max(0,(s-.65)/1.12))+.36*min(1,max(0,(s-1.75)/1.24))
            -.19*exp(-((s-1.58)/.23)**2)+.19*exp(-((s-1.21)/.16)**2)+.046*sin(5*az+.62)+.032*sin(9*az-.8))

def terminal(phi):
    e=sample_phi(phi,1)
    lo,hi=.35,2.90
    for _ in range(19):
        a=(lo+hi)*.5;n=CROWN*cos(a)+e*sin(a)
        if acos(min(1,max(-1,n.z))) < margin(n):lo=a
        else:hi=a
    return (hi+lo)*.5

def surface(phi,q,lift=0):
    end=terminal(phi)
    a=end*q
    n=(CROWN*cos(a)+sample_phi(phi,min(1,max(0,q)))*sin(a)).normalized()
    cap=max(0,n.z)
    # Crown is uneven and thicker behind the part. Wisps reveal this asymmetry in silhouette.
    tuft=(.0034*sin(3.3*phi-2*q)+.0026*cos(6.7*phi+q)+.0017*sin(11*phi-4*q))*sin(pi*min(1,q))**1.5
    volume=(.001-.0019*n.x+.0064*cap+.0070*exp(-((n.x+.38)/.43)**2-((n.y-.31)/.57)**2)+tuft)
    p=ORIGIN+Vector((n.x*(.0825+volume),n.y*(.102+volume),n.z*(.105+volume)))
    norm=Vector((n.x/.085,n.y/.105,n.z/.109)).normalized()
    return p+norm*lift,norm

def create_material(name,cutout,images):
    mat=bpy.data.materials.new(name);mat.use_nodes=True
    mat.diffuse_color=(.034,.017,.010,1)
    nodes=mat.node_tree.nodes;links=mat.node_tree.links
    sh=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
    sh.inputs['Metallic'].default_value=0;sh.inputs['IOR'].default_value=1.46
    sh.inputs['Specular IOR Level'].default_value=.105 if cutout else .055
    for label,im in images.items():
        tex=nodes.new('ShaderNodeTexImage');tex.image=im;tex.interpolation='Linear'
        if label=='color':
            links.new(tex.outputs['Color'],sh.inputs['Base Color'])
            if cutout:
                clip=nodes.new('ShaderNodeMath');clip.operation='GREATER_THAN';clip.inputs[1].default_value=.40
                links.new(tex.outputs['Alpha'],clip.inputs[0]);links.new(clip.outputs[0],sh.inputs['Alpha'])
        elif label=='normal':
            normal=nodes.new('ShaderNodeNormalMap');normal.inputs['Strength'].default_value=.45
            links.new(tex.outputs['Color'],normal.inputs['Color']);links.new(normal.outputs[0],sh.inputs['Normal'])
        else:links.new(tex.outputs['Color'],sh.inputs['Roughness'])
    return mat

class Strips:
    def __init__(self):
        self.verts=[];self.faces=[];self.uv=[]
    def make(self,collection,rig,name,mat):
        mesh=bpy.data.meshes.new(name);mesh.from_pydata(self.verts,[],self.faces);mesh.update()
        obj=bpy.data.objects.new(name,mesh);collection.objects.link(obj);mesh.materials.append(mat)
        layout=mesh.uv_layers.new(name='Flow')
        for p,coords in zip(mesh.polygons,self.uv):
            p.use_smooth=True
            for l,xy in zip(p.loop_indices,coords):layout.data[l].uv=xy
        obj.parent=rig
        gr=obj.vertex_groups.new(name='HARRY_Head');gr.add(list(range(len(self.verts))),1,'REPLACE')
        arm=obj.modifiers.new('Head attachment','ARMATURE');arm.object=rig
        return obj
    def face(self,indices,coords):
        self.faces.append(indices);self.uv.append(coords)

def apply():
    scene=bpy.context.scene;rig=scene.objects['HARRY_PLAYER_RIG']
    if scene.get('H20_groom_ready'):raise ValueError('Groom already fitted')
    # Retire the replaced heads of hair in this working copy only.
    old=[o for o in scene.objects if o.name.startswith('H19_Hair_')]
    if len(old)!=3:raise ValueError('Expected the three H19 groom meshes')
    for o in old:bpy.data.objects.remove(o,do_unlink=True)
    paint_groom()
    images={}
    for key,file in [('color','groom-locks.png'),('normal','groom-grain.png'),('rough','groom-roughness.png')]:
        im=bpy.data.images.load(str(TEXTURES/file),check_existing=True)
        if key!='color':im.colorspace_settings.name='Non-Color'
        im.pack();images[key]=im
    bulk=create_material('H20 Dark chestnut | root body',False,images)
    locks=create_material('H20 Chestnut | cut fibres',True,images)
    groom=bpy.data.collections.new('Harry20 | Part, fringe and nape');scene.collection.children.link(groom)
    core=Strips();rng=random.Random(31219)
    count=216;rows=45;theta=[-pi+i*tau/count for i in range(count)]
    start,_=surface(0,0,-.0018)
    core.verts.append(start)
    def cu(i,j):
        return ((i%9)/9*.235+.006+.25*((i//9)%3),min(.90,max(.018,j/rows*.86)))
    for row in range(1,rows+1):
        for i,phi in enumerate(theta):
            fade=min(1,row/4)
            # Shorter undergrowth around the ear, brow and nape prevents a solid rim.
            q=(row/rows)*(.801+.030*(1-cos(phi))+.023*sin(8*phi)+.015*sin(17*phi))
            relief=(.00066*cos(27*phi+.55*sin(5*phi)+q)+.00033*cos(44*phi-.52*sin(9*phi)-2*q))*fade
            p,n=surface(phi,q,relief-.0007-.0042*(row/rows)**7);core.verts.append(p)
            j=(i+1)%count;v=1+(row-1)*count+i;v1=1+(row-1)*count+j
            u0=cu(i,row)[0];u1=u0+.235/9
            t0=max(.001,(row-1)/rows*.86);t1=row/rows*.86
            if row==1:core.face((0,v1,v),[((u0+u1)/2,.001),(u1,t1),(u0,t1)])
            else:core.face((v-count,v1-count,v1,v),[(u0,t0),(u1,t0),(u1,t1),(u0,t1)])
    core.make(groom,rig,'H20 Hair | brushed undergrowth',bulk)
    strips=Strips();fine=Strips()
    def build_strip(coords,width,lane,filaments):
        nrow=len(coords);ncol=5
        base=len(strips.verts);tuv=[]
        cross=[];ww=[]
        for i,(p,n) in enumerate(coords):
            t=i/(nrow-1)
            tangent=(coords[min(i+1,nrow-1)][0]-coords[max(i-1,0)][0]).normalized()
            across=tangent.cross(n).normalized()
            wid=width*(.43+.69*sin(pi*(.05+.88*t))**.72)*(1-.76*t**2.9)
            cross.append(across);ww.append(wid)
            for j in range(ncol):
                u=j/(ncol-1);l=u*2-1
                # The edge is curved almost to a point at the end, and fibres split within the painted silhouette.
                pos=p+across*wid*l+n*(1-l*l)*wid*.12
                strips.verts.append(pos);tuv.append(((lane+.005+.99*u)*.25,.005+t*.990))
                idx=i*ncol+j
                if i and j:
                    f=[idx-ncol-1,idx-ncol,idx,idx-1]
                    strips.face([base+z for z in f],[tuv[z] for z in f])
        # Fine, individually swept ribbons break the common perimeter of a card.
        # They lie above the lock centre and separate at different points along the tip.
        for k in range(filaments):
            side=rng.uniform(-.94,.94); drift=rng.uniform(-.56,.56);curl=rng.uniform(-.33,.33)
            phase=rng.uniform(-pi,pi); length=rng.uniform(.86,1.065)
            spread=rng.uniform(.00035,.00155);radius=rng.uniform(.000040,.000108)
            lift=rng.uniform(.00013,.0008);shade=rng.randrange(6)
            local=len(fine.verts);uvs=[];rows=10
            for j in range(rows):
                t=j/(rows-1);ft=t*length*(nrow-1)
                idx=min(nrow-2,int(ft));f=ft-idx
                p=coords[idx][0].lerp(coords[idx+1][0],f);n=coords[idx][1].lerp(coords[idx+1][1],f).normalized()
                ac=cross[idx].lerp(cross[idx+1],f).normalized();w=ww[idx]*(1-f)+ww[idx+1]*f
                offset=side+drift*(t*t-.20)+curl*sin(t*tau+phase)*sin(pi*t)
                center=p+ac*(w*offset+spread*t*t*side)+n*(w*.14+lift+.00055*sin(pi*t))
                rr=radius*(.30+.78*sin(pi*(.045+.90*t))**.48)*(1-.65*t**3)
                for k2 in range(2):
                    fine.verts.append(center+ac*(rr if k2 else -rr))
                    uvs.append(((shade+.18+.60*k2)/6,t*.99+.005))
                if j:
                    z=j*2
                    fcs=[z-2,z-1,z+1,z]
                    fine.face([local+j2 for j2 in fcs],[uvs[j2] for j2 in fcs])
    def lock(phi,start,end,sweep,bow,width,arch,lane,tip_shift=0.0):
        coords=[];nrow=17
        phase=rng.uniform(-pi,pi);flick=rng.uniform(-.042,.042)
        for i in range(nrow):
            t=i/(nrow-1);s=sin(pi*t)
            q=start+(end-start)*t
            a=phi+sweep*(1-t)+bow*s+flick*sin(2*pi*t+phase)*s+tip_shift*t**3
            rise=arch*(.19+.65*s**.80)+.0007*s*sin(2*pi*t+phase)
            p,n=surface(a,q,rise)
            coords.append((p,n))
        build_strip(coords,width,lane,4 if lane<2 else 3)
    # Lowest layer covers the fringe tips and side hairline. Banks are denser under the long forelock.
    for j in range(106):
        phi=-pi+tau*(j+rng.uniform(-.25,.25))/106
        front=.5+.5*cos(phi)
        end=.982+.030*sin(8*phi+.61)+rng.uniform(-.012,.032)
        start=.49+rng.uniform(-.13,.09)
        sweep=.16*sin(phi+.8)-.12*cos(2*phi)
        lock(phi,start,end,sweep,.035*sin(6*phi),rng.uniform(.0036,.0062),rng.uniform(.0012,.0030),rng.choice((0,1)),rng.uniform(-.036,.036))
    # Long banks originate from different points along the part. Alternate parting
    # and counterturns produce an uneven cascade instead of parallel bowl-shaped ribs.
    for j in range(76):
        phi=-pi+tau*(j+rng.uniform(-.27,.27))/76
        phase=phi+.38
        start=.08+.10*(1+sin(2*phi+.4))+.047*rng.random()
        end=.83+.092*cos(4*phi+.9)+rng.uniform(-.075,.058)
        sweep=.30*cos(phase)+.16*sin(3.1*phi)
        lock(phi,start,end,sweep,.115*sin(2*phi+.82),rng.uniform(.0035,.0067),rng.uniform(.0021,.0054),rng.choice((0,1)),rng.uniform(-.07,.07))
    # Seven differently turning forelock groups. Child strips have their own curl
    # and tip spacing but follow the parent bank through the raised front whorl.
    groups=[(-1.17,.19,.97,.26,-.11),(-.85,.11,1.02,.12,-.17),(-.57,.23,1.07,.10,.13),
            (-.22,.14,.98,.37,.16),(.11,.15,1.01,.55,.08),(.50,.18,.95,-.27,.17),(.85,.28,1.02,-.29,.10)]
    for phi,start,end,sweep,curve in groups:
        for j in range(4):
            spread=(j-1.5)*.046
            lock(phi+spread,start+rng.uniform(-.03,.03),end+rng.uniform(-.057,.035),sweep+spread*.45,curve,
                 rng.uniform(.0025,.0042),rng.uniform(.0031,.0062),rng.choice((1,2)),rng.uniform(-.05,.05))
    for j in range(61):
        phi=-pi+tau*(j+rng.uniform(-.28,.28))/61
        # Short flared crown locks tip in opposite directions over the part.
        lock(phi,rng.uniform(.024,.17),rng.uniform(.48,.69),.39*cos(phi+.45)+.20*sin(2*phi),
             .17*sin(3*phi+1.8),rng.uniform(.0019,.0040),rng.uniform(.0033,.0071),2,rng.uniform(-.08,.08))
    for j in range(99):
        phi=-pi+tau*(j+rng.uniform(-.32,.32))/99
        lock(phi,rng.uniform(.50,.80),rng.uniform(.969,1.053),.12*sin(4*phi+1),.042*cos(5*phi),
             rng.uniform(.00068,.00155),rng.uniform(.0016,.0040),3,rng.uniform(-.055,.055))
    # The fringe is combed across the brow, whereas the short posterior banks grow
    # down and back. Give each frontal tuft a distinct root along the actual part.
    def global_direction(az,depth):
        return Vector((sin(depth)*sin(az),sin(depth)*cos(az),cos(depth)))
    frontal=[(-1.43,1.94),(-1.18,1.76),(-.98,1.58),(-.78,1.52),(-.58,1.49),
             (-.40,1.44),(-.20,1.40),(-.03,1.38),(.10,1.28),(.34,1.12),
             (.68,1.38),(.94,1.57),(1.14,1.77),(1.28,1.97)]
    for ix,(azimuth,depth) in enumerate(frontal):
        sign=1 if azimuth>.23 else -1
        for j in range(5):
            delta=(j-2)*.026+rng.uniform(-.014,.014)
            tip=global_direction(azimuth+delta,depth+rng.uniform(-.095,.065)+.040*sin(ix*2.2))
            root=Vector((.30+.045*sin(ix*1.1)+delta*.5,.10+ix*.023+.08*cos(ix*1.84),.96)).normalized()
            mid=(root+tip).normalized()
            mid.x+=sign*(.31+.13*cos(ix*1.15))
            mid.z+=.10+.055*sin(ix*1.9);mid.y+=.14+.06*cos(ix*2)
            mid.normalize();phase=rng.uniform(-pi,pi);rows=[]
            for k in range(19):
                t=k/18;s=1-t;arch=sin(pi*t)
                n=(root*s*s+mid*2*s*t+tip*t*t).normalized()
                n.x+=.048*sin(t*tau+ix*.7)*arch+.018*sin(t*tau+phase)*arch;n.normalize()
                extra=.005+.0038*arch+.0017*sin(3*pi*t+ix)*arch+delta*.011
                p=ORIGIN+Vector((n.x*(.088+extra),n.y*(.107+extra),n.z*(.111+extra)))
                rows.append((p,Vector((n.x/.085,n.y/.105,n.z/.109)).normalized()))
            build_strip(rows,rng.uniform(.0018,.0039),rng.choice((1,2)),7)
    # Raised hairs cross several locks at the crown. Their changing curvature and
    # staggered taper make the outline legible against light as well as dark skies.
    for bank in range(36):
        phi=-pi+tau*(bank+rng.random()*.62)/36
        start=rng.uniform(.09,.38);end=rng.uniform(.40,.79)
        bend=rng.uniform(-.22,.22);rise=rng.uniform(.0075,.0140)
        for child in range(rng.randrange(3,7)):
            base=len(fine.verts);phase=rng.uniform(-pi,pi);rows=15
            skew=rng.uniform(-.020,.020);ss=start+rng.uniform(-.020,.026)
            ee=end+rng.uniform(-.055,.041);radius=rng.uniform(.000041,.000105)
            coords=[]
            for j in range(rows):
                t=j/(rows-1);arc=sin(pi*t);a=phi+skew+bend*sin(pi*t)+.22*cos(phi+.48)*(1-t)+.018*sin(2*pi*t+phase)*arc
                coords.append(surface(a,ss+(ee-ss)*t,.0014+rise*arc**1.55+.0011*sin(t*tau+phase)*arc))
            for j,(p,n) in enumerate(coords):
                t=j/(rows-1)
                along=coords[min(j+1,rows-1)][0]-coords[max(0,j-1)][0]
                side=along.cross(n).normalized()*radius*(.16+.85*sin(pi*(.04+t*.92))**.49)
                fine.verts.extend((p-side,p+side))
                if j:
                    i=base+j*2;y0=(j-1)/(rows-1);y1=t
                    fine.face((i-2,i-1,i+1,i),[(.18,y0),(.21,y0),(.21,y1),(.18,y1)])
    strips.make(groom,rig,'H20 Hair | layered crown and fringe',locks)
    fibre_mat=bpy.data.materials.new('H20 Chestnut | individual guard hairs');fibre_mat.use_nodes=True
    bs=next(n for n in fibre_mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    bs.inputs['Base Color'].default_value=(.035,.018,.011,1);bs.inputs['Roughness'].default_value=.69
    bs.inputs['Specular IOR Level'].default_value=.13
    fine.make(groom,rig,'H20 Hair | loose fibre edge',fibre_mat)
    spec=importlib.util.spec_from_file_location('harry20_groom_spacing',Path(__file__).with_name('groom_spacing.py'))
    spacing=importlib.util.module_from_spec(spec);spec.loader.exec_module(spacing)
    depth=spacing.apply()
    spec=importlib.util.spec_from_file_location('harry20_groom_recomb',Path(__file__).with_name('groom_recomb.py'))
    comb=importlib.util.module_from_spec(spec);spec.loader.exec_module(comb)
    final_depth=comb.apply()
    scene['H20_groom_ready']=True
    return {'cards':440,'rootVertices':len(core.verts),'cardVertices':len(strips.verts),'fibreVertices':len(fine.verts),'textureAtlas':[2048,1024],'depthFit':depth,'finalDepthFit':final_depth}
