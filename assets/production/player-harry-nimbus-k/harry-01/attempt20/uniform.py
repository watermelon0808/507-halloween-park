"""Fit the first-year neckwear and recover the wrists inside the shirt cuffs."""
from pathlib import Path
import math, struct, zlib

import bmesh
import bpy
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent


def save_rgb(path, pixels):
    pixels = np.ascontiguousarray(np.clip(pixels, 0, 255).astype('uint8')[::-1])
    h, w, channels = pixels.shape
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))
    data = b''.join(b'\0' + row.tobytes() for row in pixels)
    path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w,h,8,2,0,0,0)) +
                     chunk(b'IDAT', zlib.compress(data, 7)) + chunk(b'IEND', b''))


def weave_maps():
    dest=HERE/'textures'
    dest.mkdir(exist_ok=True)
    n=512
    y,x=np.mgrid[:n,:n]/n
    tau=math.tau
    # In physical space the length of this tile is one 37 mm regimental repeat.
    edge=np.clip((.227-np.abs(((y-.5+.5)%1)-.5))*235+.5,0.,1.)
    edge=edge*edge*(3-2*edge)
    burgundy=np.array([81.,22.,31.]); ochre=np.array([174.,111.,31.])
    warp=np.sin(tau*103*x)
    weft=np.sin(tau*113*y)
    rib=np.cos(tau*(43*x-59*y))
    grain=np.random.default_rng(2307).normal(0,.006,(n,n))
    silk=(burgundy+edge[...,None]*(ochre-burgundy))*(1+(.022*warp+.018*weft+.035*rib+grain)[...,None])
    save_rgb(dest/'school-silk-broad-stripe.png',silk)
    u,v=np.cos(tau*113*x),np.cos(tau*107*y)
    crossing=np.sin(tau*56*x+np.cos(tau*52*y))
    cloth=(.20*u+.22*v+.11*crossing+.15*u*v)
    poplin=(np.array([216.,211.,199.]))*(1+(cloth*.032+grain)[...,None])
    save_rgb(dest/'cotton-poplin-albedo.png',poplin)
    gx=(np.roll(cloth,-1,1)-np.roll(cloth,1,1))*.13
    gy=(np.roll(cloth,-1,0)-np.roll(cloth,1,0))*.13
    normal=np.stack((-gx,-gy,np.ones_like(gx)),axis=-1)
    normal/=np.linalg.norm(normal,axis=-1)[...,None]
    save_rgb(dest/'cotton-poplin-normal.png',(normal+1)*127.5)


def install_image(mat, dest_socket, file, data=False, strength=None):
    nt=mat.node_tree
    shader=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED')
    source=shader.inputs[dest_socket].links[0].from_node
    tex=source.inputs['Color'].links[0].from_node if source.type=='NORMAL_MAP' else source
    image=bpy.data.images.load(str(HERE/'textures'/file),check_existing=True)
    image.colorspace_settings.name='Non-Color' if data else 'sRGB'
    image.pack()
    tex.image=image
    if strength is not None:source.inputs['Strength'].default_value=strength


def collar():
    """A continuous folded fall with a curved neckline and tapered shirt points."""
    scene=bpy.context.scene
    old=scene.objects['H19 Cotton turn-down collar and points']
    original=old.data
    material=original.materials[0]
    vertices=[]; faces=[]; uvs=[]
    count=101
    width_samples=[0,.032,.080,.14,.28,.48,.68,.86,.96,1]
    for t in width_samples:
        for k in range(count):
            phase=k/(count-1)
            # The two visible points flare apart from the knot as the fall descends.
            angle=(.18+.20*t)+(math.tau-2*(.18+.20*t))*phase
            ang=min(angle,math.tau-angle)
            c,s=math.cos(angle),math.sin(angle)
            tip=math.exp(-(abs(ang-.48)/.24)**1.30)
            front=math.exp(-(ang/.88)**2)
            # Keep the back neck tall. Curve the front fold down to meet the knot.
            top=1.369-.0153*front-.0024*math.exp(-((ang-1.1)/.7)**2)
            bottom=1.349-.017*front-.0215*tip
            roll=.0025*math.sin(math.pi*min(t/.25,1)) if t<=.25 else 0.
            rx=(1-t)*.0520+t*.0740+roll
            ry=(1-t)*.0605+t*(.0818+.007*tip)+roll
            depth=.0205 + ry*c + .00065*math.sin(2*angle)*t
            vertices.append((rx*s,depth,top*(1-t)+bottom*t+.0019*math.sin(math.pi*t)))
    def add(ids,uv):
        faces.append(list(ids));uvs.append(uv)
    for j in range(len(width_samples)-1):
        for k in range(count-1):
            a=j*count+k
            ids=(a,a+1,a+count+1,a+count)
            # Width and length coordinates follow the roll rather than a view projection.
            add(ids,[(i/(count-1)*5.4,width_samples[jj]*.55) for i,jj in
                     [(k,j),(k+1,j),(k+1,j+1),(k,j+1)]])
    mesh=bpy.data.meshes.new('Point collar | continuous cotton fall')
    mesh.from_pydata(vertices,[],faces);mesh.update()
    uv=mesh.uv_layers.new(name='Collar grain')
    for poly,xy in zip(mesh.polygons,uvs):
        poly.use_smooth=True
        for loop,co in zip(poly.loop_indices,xy):uv.data[loop].uv=co
    old.data=mesh;mesh.materials.append(material)
    for group in list(old.vertex_groups):old.vertex_groups.remove(group)
    chest=old.vertex_groups.new(name='HARRY_Chest')
    chest.add(list(range(len(vertices))),1,'REPLACE')
    # Normals on the front of a clockwise sweep should point towards +Y.
    if mesh.polygons[count//4].normal.dot(Vector((1,0,0)))<0:mesh.flip_normals()
    shell=old.modifiers.new('Folded cotton thickness','SOLIDIFY')
    # Solidify UVs on an end cap can collapse to an edge. Explicitly unwrap
    # those narrow hems on an active copy while retaining skinned editability.
    shell.thickness=.0013;shell.offset=-1
    old.modifiers.move(len(old.modifiers)-1,0)
    with bpy.context.temp_override(object=old,active_object=old):
        bpy.ops.object.modifier_apply(modifier=shell.name)
    repair_rims(old.data)
    if not original.users:bpy.data.meshes.remove(original)


def repair_rims(mesh):
    uv=mesh.uv_layers.active
    for poly in mesh.polygons:
        loops=list(poly.loop_indices)
        coords=[uv.data[i].uv.copy() for i in loops]
        area=sum(a.x*b.y-b.x*a.y for a,b in zip(coords,coords[1:]+coords[:1]))
        if abs(area)>1.e-10:continue
        pts=[mesh.vertices[mesh.loops[i].vertex_index].co for i in loops]
        e=(pts[1]-pts[0]).normalized();f=poly.normal.cross(e).normalized()
        for i,p in zip(loops,pts):uv.data[i].uv=(p.dot(e)*17,p.dot(f)*17)


def necktie():
    # Raise the front of the knitted V toward the first-film uniform reference.
    knit=bpy.context.scene.objects['H19 Charcoal V-neck | knitted neck and waistband']
    for v in knit.data.vertices:
        x,y,z=v.co
        if y<=.035 or z<1.14:continue
        angle=abs(math.atan2(x/.161,(y-.006)/.114))
        side=max(0.,1-(angle/.97)**2)**2
        height=min(1.,max(0.,(z-1.14)/.073))
        v.co.z+=.022*side*height
    knit.data.update()
    for knot,name in [(False,'H19 Gryffindor tie | tucked blade'),(True,'H19 Gryffindor tie | four-in-hand knot')]:
        obj=bpy.context.scene.objects[name]; mesh=obj.data
        for v in mesh.vertices:
            x,y,z=v.co.copy()
            if knot:
                t=min(1.,max(0.,(z-1.322)/.026))
                v.co.x=x*(1.05+.07*t)-.0012*t
                v.co.z=z+.0053*t
                v.co.y=y+.0018+.0013*t
            else:
                t=min(1.,max(0.,(z-1.226)/.100))
                v.co.x=x*(1.10+.015*t)+.0008*math.sin(t*math.pi)
                # A narrow dimple where the blade exits the knot.
                tuck=min(1.,max(0.,(1.272-z)/.022))
                v.co.y=y+.0011-.0105*tuck*tuck*(3-2*tuck)-.0022*math.exp(-((x-.001)/.0029)**2)*math.exp(-((z-1.314)/.018)**2)
        mesh.update()
        uv=mesh.uv_layers.active
        for poly in mesh.polygons:
            for i in poly.loop_indices:
                v=mesh.vertices[mesh.loops[i].vertex_index].co
                # A single continuous stripe crossing the entire exposed front.
                # The knot has a separate, rotated grain as on a four-in-hand.
                x,y,z=v
                uv.data[i].uv=((x+.23*y)/.041,
                    (z+(-.68 if knot else .68)*x+.24*y)/(.039 if knot else .037)+(.2 if knot else .47))
        repair_rims(mesh)
    mat=bpy.data.materials['H19 Woven school silk']
    install_image(mat,'Base Color','school-silk-broad-stripe.png')
    shader=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    shader.inputs['Specular IOR Level'].default_value=.32


def wrists():
    body=bpy.context.scene.objects['Harry_Continuous_Body']
    visible=body.vertex_groups['Uniform exposed skin']
    rig=bpy.context.scene.objects['HARRY_PLAYER_RIG']
    groups={side:rig.data.bones['HARRY_Forearm.'+side] for side in ['L','R']}
    indices=[]
    for v in body.data.vertices:
        b=groups['R' if v.co.x>0 else 'L']
        back=(b.head_local-b.tail_local).normalized()
        d=v.co-b.tail_local
        along=d.dot(back)
        radial=(d-along*back).length
        if -.075<along<.074 and radial<.078:
            if not any(g.group==visible.index and g.weight>.5 for g in v.groups):indices.append(v.index)
    visible.add(indices,1,'REPLACE')
    return len(indices)


def apply():
    scene=bpy.context.scene
    if scene.get('H20_uniform_fit'):raise ValueError('Uniform fit is already applied')
    weave_maps()
    collar()
    necktie()
    shirt=bpy.data.materials['H19 Warm cotton poplin']
    install_image(shirt,'Base Color','cotton-poplin-albedo.png')
    install_image(shirt,'Normal','cotton-poplin-normal.png',True,.42)
    count=wrists()
    scene['H20_uniform_fit']=True
    return {'newlyVisibleWristVertices':count}
