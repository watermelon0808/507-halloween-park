"""Harry, first-film review. Apply once to a copy of the portrait checkpoint."""
from pathlib import Path
import bpy, math, random, importlib.util
from mathutils import Vector

ROOT = Path(__file__).resolve().parent
TEXTURES = ROOT / 'textures'
PI=math.pi


def principled(name, rgb, rough):
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    p=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value=(*rgb,1)
    p.inputs['Roughness'].default_value=rough
    mat.diffuse_color=(*rgb,1)
    return mat,p


def image_node(mat,file,colorspace='sRGB'):
    im=bpy.data.images.load(str(TEXTURES/file),check_existing=True)
    im.colorspace_settings.name=colorspace
    im.pack()
    tex=mat.node_tree.nodes.new('ShaderNodeTexImage'); tex.image=im
    return tex


def link(mat, image, src, dest):
    mat.node_tree.links.new(image.outputs[src],dest)


def replace_material(ob,mat):
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    for f in ob.data.polygons:f.material_index=0


def normal_map(mat, p, file, strength):
    node=image_node(mat,file,'Non-Color')
    normal=mat.node_tree.nodes.new('ShaderNodeNormalMap');normal.inputs['Strength'].default_value=strength
    link(mat,node,'Color',normal.inputs['Color'])
    link(mat,normal,'Normal',p.inputs['Normal'])


def skin(body):
    mat,p=principled('H19_Skin_Portrait',(0.49,.31,.23),.55)
    p.inputs['Specular IOR Level'].default_value=.30
    p.inputs['Subsurface Weight'].default_value=.065;p.inputs['Subsurface Scale'].default_value=.0025
    link(mat,image_node(mat,'portrait-skin-color.png'),'Color',p.inputs['Base Color'])
    link(mat,image_node(mat,'portrait-skin-roughness.png','Non-Color'),'Color',p.inputs['Roughness'])
    normal_map(mat,p,'portrait-skin-normal.png',.18)
    replace_material(body,mat)
    uv=body.data.uv_layers.active
    # Preserve detail in front projection; give the rear head and limbs distinct
    # islands on the unpainted chin/neck area of the same texture.
    for f in body.data.polygons:
        front=f.center.z>1.33 and f.center.y>.042 and abs(f.center.x)<.095
        for i in f.loop_indices:
            x,y,z=body.data.vertices[body.data.loops[i].vertex_index].co
            old=uv.data[i].uv.copy()
            if front:uv.data[i].uv=(.5+x/.20,(z-1.295)/.30)
            else: uv.data[i].uv=(.03+.91*old.x,.018+.15*old.y)
    for attr in list(body.data.color_attributes):body.data.color_attributes.remove(attr)
    body.data.update()


def sculpt(body):
    def g(d,w):return math.exp(-(d/w)**2)
    for vert in body.data.vertices:
        x,y,z=vert.co
        if z<1.315:continue
        front=max(0.,min(1.,(y-.03)/.06));ax=abs(x)
        # Relax the eyelid aperture and keep lip corners level around the
        # actual mouth line rather than translating the entire lower face.
        eye=g(ax-.031,.021)*front
        nz=z-.0014*g(z-1.473,.005)*eye+.00065*g(z-1.461,.0045)*eye
        nz-=.00085*g(ax-.022,.009)*g(z-1.411,.006)*front
        ny=y-.0018*g(ax-.035,.028)*g(z-1.482,.009)*front
        ny+=.0032*g(ax-.036,.025)*g(z-1.446,.020)*front
        ny-=.0018*g(ax-.015,.008)*g(z-1.433,.010)*front
        ny+=.0014*g(x,.008)*g(z-1.452,.018)*front
        ny-=.0014*g(x,.021)*g(z-1.391,.012)*front
        nx=x*(1-.045*g(z-1.388,.019)*front+.025*g(z-1.427,.024)*front)
        nx*=1-.032*g(z-1.326,.028)
        nz-=.0027*g(z-1.382,.02)*front
        vert.co=(nx,ny,nz)
    body.data.update()


def continuous_eye(ob,iris,sclera):
    """Use one continuous corneal surface. The limbus is a shared edge ring."""
    old=ob.data
    cx=sum(v.co.x for v in old.vertices)/len(old.vertices)
    if abs(cx)<.030 or abs(cx)>.033: cx=math.copysign(.0311,cx)
    cy=.11139;cz=1.46767
    rx,ry,rz=.01166,.01161,.01113
    iris_angle=.541
    angles=[iris_angle*i/8 for i in range(1,9)]
    angles+= [iris_angle+(PI-iris_angle)*i/23 for i in range(1,23)]
    size=64
    from mathutils.bvhtree import BVHTree
    original=BVHTree.FromPolygons([v.co for v in old.vertices],[poly.vertices[:] for poly in old.polygons])
    eye_center=Vector((cx,cy,cz))
    def project_eye(x,y,z,dome=0.):
        radial=Vector((x,y,z))-eye_center
        hit=original.ray_cast(eye_center,radial)[0]
        if hit is None:hit=eye_center+radial
        return (hit.x,hit.y+dome,hit.z)
    verts=[project_eye(cx,cy+ry,cz,.00007)]
    for th in angles:
        for k in range(size):
            ph=2*PI*k/size
            r=math.sin(th)
            dome=.00007*(max(0.,1-(r/math.sin(iris_angle))**2)**1.4) if th<iris_angle else 0.
            verts.append(project_eye(cx+rx*r*math.cos(ph),cy+ry*math.cos(th),cz+rz*r*math.sin(ph),dome))
    pole=len(verts);verts.append(project_eye(cx,cy-ry,cz))
    faces=[];mids=[];uvs=[]
    def face(ids,rings,ks,material):
        faces.append(tuple(ids));mids.append(material);loopuv=[]
        for j,k in zip(rings,ks):
            theta=0 if j<0 else (PI if j==len(angles) else angles[j])
            ph=k*2*PI/size
            if material==0:
                a=.499*math.sin(theta)/math.sin(iris_angle)
                loopuv.append((.5+a*math.cos(ph),.5+a*math.sin(ph)))
            else:
                loopuv.append((k/size,theta/PI))
        uvs.append(loopuv)
    for k in range(size):
        n=(k+1)%size
        face([0,1+n,1+k],[-1,0,0],[k+.5,k+1,k],0)
    for j in range(len(angles)-1):
        row=1+j*size
        for k in range(size):
            n=(k+1)%size
            face([row+k,row+n,row+size+n,row+size+k],[j,j,j+1,j+1],[k,k+1,k+1,k],0 if j<7 else 1)
    row=1+(len(angles)-1)*size
    for k in range(size):
        n=(k+1)%size
        face([row+k,row+n,pole],[len(angles)-1,len(angles)-1,len(angles)],[k,k+1,k+.5],1)
    me=bpy.data.meshes.new(ob.name+'_Eyeball');me.from_pydata(verts,[],faces);me.update()
    me.materials.append(iris);me.materials.append(sclera)
    uv=me.uv_layers.new(name='EyeUV')
    for f in me.polygons:
        f.use_smooth=True;f.material_index=mids[f.index]
        for li,value in zip(f.loop_indices,uvs[f.index]):uv.data[li].uv=value
    ob.data=me
    vg=ob.vertex_groups.get('HARRY_Head') or ob.vertex_groups.new(name='HARRY_Head')
    vg.add(list(range(len(verts))),1.,'REPLACE')

def eyes_and_glasses(scene):
    iris,p=principled('H19_Iris_Blue_Grey',(.12,.15,.15),.23)
    p.inputs['Coat Weight'].default_value=.52;p.inputs['Coat Roughness'].default_value=.075
    link(iris,image_node(iris,'portrait-iris.png'),'Color',p.inputs['Base Color'])
    sclera,ps=principled('H19_Sclera_Warm',(.70,.62,.55),.21)
    ps.inputs['Coat Weight'].default_value=.44;ps.inputs['Coat Roughness'].default_value=.08
    glass,pg=principled('H19_Optical_Lens',(.17,.23,.24),.07)
    pg.inputs['Alpha'].default_value=.001;pg.inputs['IOR'].default_value=1.5
    glass.surface_render_method='BLENDED'
    glass.use_backface_culling=True
    metal,pm=principled('H19_Oxidised_Wire',(.083,.062,.045),.27);pm.inputs['Metallic'].default_value=1
    for ob in list(scene.objects):
        name=ob.name
        if name.startswith('Harry_Iris_'):ob.hide_render=True;ob.hide_set(True)
        if name.startswith('Harry_Official_Eye_'):continuous_eye(ob,iris,sclera)
        if name.startswith('Harry_Round_Spectacle_Frame_'):
            sign=1 if name.endswith('_1') else -1
            cx=.033*sign;centerz=1.46842
            for v in ob.data.vertices:
                # Reduce diameter and lower the bridge toward the nasal root.
                section_y=v.co.y-(.142355-.10*(v.co.x-cx))
                v.co.x=cx+(v.co.x-cx)*.88
                v.co.z=centerz+(v.co.z-centerz)*.87-.0018
                v.co.y=.1388-.10*(abs(v.co.x)-.033)+section_y
            replace_material(ob,metal)
        if name.startswith('Harry_Spectacle_Bridge'):
            for v in ob.data.vertices:
                v.co.x*=1.38;v.co.z=1.4701+(v.co.z-1.4701)*.68-.0008
                v.co.y-=.0034
            replace_material(ob,metal)
        if name.startswith('Harry_Spectacle_Temple_'):
            sign=1 if name.endswith('_1') else -1
            for v in ob.data.vertices:
                t=max(0,min(1,(v.co.y-.069)/.073));v.co.x-=sign*(.00275*t+.006*max(0.,min(1.,(.041-v.co.y)/.047)));v.co.y-=.0053*t;v.co.z-=.0018*t
                v.co.x-=sign*.00115*t**3
            verts=ob.data.vertices
            for j in range(0,len(verts),8):
                row=list(verts[j:j+8]);mid=sum((v.co.copy() for v in row),Vector((0,0,0)))/len(row)
                for v in row:v.co=mid+(v.co-mid)*.58
            replace_material(ob,metal)
        if name.startswith('Harry_Clear_Lens'):
            for v in ob.data.vertices:
                v.co.x*=.88;v.co.z=v.co.z*.87-.0018;v.co.y-=.003555+.10*v.co.x*(1 if ob.location.x>0 else -1)
            replace_material(ob,glass)
        if name.startswith(('Harry_Eyebrow_','Harry18_Brow_','Harry_Subtle_Lightning')):
            ob.hide_render=True; ob.hide_set(True)


def finish_small_mesh_uv(mesh):
    """Lay out circular caps and unwrap the seam on the tiny tube meshes."""
    uv=mesh.uv_layers.active
    for p in mesh.polygons:
        cor=list(p.loop_indices)
        vs=[uv.data[k].uv.copy() for k in cor]
        if max(v.y for v in vs)-min(v.y for v in vs)<1e-7:
            for j,k in enumerate(cor):
                a=2*PI*j/len(cor)
                uv.data[k].uv=(.5+.46*math.cos(a),.5+.46*math.sin(a))
        elif max(v.x for v in vs)-min(v.x for v in vs)>.55:
            for k,v in zip(cor,vs):
                uv.data[k].uv=(1 if v.x<.001 else v.x,v.y)

def hair(scene):
    rng=random.Random(1100519)
    rig=scene.objects['HARRY_PLAYER_RIG']
    for ob in list(scene.objects):
        if ob.type in ('MESH','CURVE','CURVES') and (ob.name.startswith(('Harry_Messy_Hair','Harry_Hair_','Harry18_Hair_','Harry18_Dense_','Harry18_True_Fibers','Harry18_Groom3','Harry18_Follicular_'))):
            ob.hide_render=True;ob.hide_set(True)
    collection=bpy.data.collections.new('Harry19_Head_Groom')
    scene.collection.children.link(collection)
    core,bs=principled('H19_Hair_Roots',(.026,.016,.012),.59)
    root_color=image_node(core,'portrait-hair-rgba.png');link(core,root_color,'Color',bs.inputs['Base Color'])
    surf,p=principled('H19_Hair_Chestnut_Fibres',(.055,.028,.018),.64)
    p.inputs['Specular IOR Level'].default_value=.20
    tex=image_node(surf,'portrait-hair-rgba.png');link(surf,tex,'Color',p.inputs['Base Color'])
    # Sharp strand cutouts preserve depth order when cards overlap.
    clip=surf.node_tree.nodes.new('ShaderNodeMath');clip.operation='GREATER_THAN';clip.inputs[1].default_value=.41
    link(surf,tex,'Alpha',clip.inputs[0]);link(surf,clip,0,p.inputs['Alpha'])
    normal_map(surf,p,'portrait-hair-normal.png',.48)
    surf.use_backface_culling=False
    def make(name,v,f,uv,mat):
        mesh=bpy.data.meshes.new(name);mesh.from_pydata(v,[],f);mesh.update()
        ob=bpy.data.objects.new(name,mesh);collection.objects.link(ob);mesh.materials.append(mat)
        layout=mesh.uv_layers.new(name='HairUV')
        for poly in mesh.polygons:
            poly.use_smooth=True
            for li in poly.loop_indices: layout.data[li].uv=uv[mesh.loops[li].vertex_index]
        if name.endswith('Fine_Fibres'):finish_small_mesh_uv(mesh)
        group=ob.vertex_groups.new(name='HARRY_Head');group.add(list(range(len(v))),1.,'REPLACE')
        m=ob.modifiers.new('Head weights','ARMATURE');m.object=rig;ob.parent=rig
        return ob
    origin=Vector((0,.032,1.477))
    radius=Vector((.083,.103,.106))
    def direction(theta,phi):
        return Vector((math.sin(theta)*math.sin(phi),math.sin(theta)*math.cos(phi),math.cos(theta)))
    def surface(n,lift=0):
        p=origin+Vector(tuple(n[i]*(radius[i]+lift) for i in range(3)))
        p.z+=(.0038*math.sin(2.5*n.x-1.4*n.y)+.0025*math.cos(4*n.y+1.2))*max(n.z,0.)**1.3
        return p
    def hairline(phi):
        # The undercoat stops short of the fringe, revealing skin in the part.
        a=abs(phi)
        return 1.035 - .31*math.exp(-((phi-.19)/.46)**2) + .94*max(0,min(1,(a-.42)/1.38)) + .32*max(0,min(1,(a-1.8)/1.1))
    vs=[surface(Vector((0,0,1)),.0012)];fs=[];uv=[(.5,0.)]
    segments=72;rings=18
    for j in range(1,rings+1):
        for i in range(segments):
            phi=(i/segments-.5)*2*PI
            outer=min(1.,abs(phi)/1.25)
            recess=.11+.15*outer+.048*math.sin(5*phi)+.035*math.sin(11*phi)
            n=direction((hairline(phi)-recess)*j/rings,phi)
            vs.append(surface(n,.0020-.0052*(j/rings)**3));uv.append((i/segments,.03+.83*j/rings))
    for i in range(segments):
        k=(i+1)%segments;fs.append((0,1+k,1+i))
    for j in range(1,rings):
        row=1+(j-1)*segments
        for i in range(segments):
            k=(i+1)%segments;fs.append((row+i,row+k,row+segments+k,row+segments+i))
    last=1+(rings-1)*segments
    vs.append(origin.copy());uv.append((.5,.5));pole=len(vs)-1
    for i in range(segments):
        fs.append((last+i,last+(i+1)%segments,pole))
    root=make('H19_Hair_Scalp',vs,fs,uv,core)
    vs=[];fs=[];uv=[]
    strands=[]
    def card(coords, width, lane, twig=False):
        start=len(vs);cols=5
        for j,(pos,n,t) in enumerate(coords):
            tdir=(coords[min(j+1,len(coords)-1)][0]-coords[max(0,j-1)][0]).normalized()
            side=tdir.cross(n).normalized()
            wid=width*(.12+.91*(math.sin(PI*t)**.66))*(1-.91*t**4)
            for k in range(cols):
                h=k/(cols-1)*2-1
                # Arched cross sections softly split neighbouring banks of hair.
                p=pos+side*wid*h+n*(1-h*h)*wid*.085
                vs.append(p);uv.append(((lane+.014+.972*(k/(cols-1)))/4,t*.998))
                idx=len(vs)-1
                if k and j:fs.append((idx-cols-1,idx-cols,idx,idx-1))
    def guide(side,u,level,thin=False):
        # Sagittal side part travels from high forehead over the crown to the
        # occiput; successor rows overlap like overlapping locks, not spikes.
        az=side*((.42+u*(PI-.42)) if side==1 else (.04+u*(PI-.04)))
        part_x=.25+.09*(1-u)
        part_y=.56-1.37*u
        if level==0:
            part_x+=side*.19
            part_y*=1.01
        n0=Vector((part_x,part_y,max(.08,1-part_x*part_x-part_y*part_y)**.5)).normalized()
        end=hairline(az)+(.28 if side==-1 else -.024)*math.exp(-((u-.10)/.21)**2)+.18
        end+=rng.uniform(-.10,.085)+.05*math.sin(18*u+side)
        if abs(az)>.9:end+=.015+.11*math.sin(8*az+.83)+.065*math.sin(17*az+2.4)
        n1=direction(end,az+.20*side*math.sin(PI*u)+rng.uniform(-.12,.12))
        mid=(n0+n1).normalized();mid.x+=side*(.23+.13*math.cos(u*PI))
        # Forelocks sweep diagonally across the frontal bone from an offset part.
        mid.y+=.12*math.cos(u*PI);mid.z+=.09;mid.normalize()
        n0.x+=rng.uniform(-.032,.032);n0.normalize()
        lift=rng.uniform(.002,.0055)+(.0025 if level else 0)
        if thin:lift+=rng.uniform(.001,.005)
        offset=(.0003 if not level else .0038)+.00085*(1+.78*math.sin(180*u+side*3.8+level*1.2))
        rhythm=rng.uniform(0,6.28);coords=[]
        for j in range(19):
            t=j/18;s=1-t
            n=(n0*s*s+mid*(2*s*t)+n1*t*t).normalized()
            e=math.sin(t*PI)
            n.x+=.05*math.sin(2*PI*t+rhythm)*e;n.normalize()
            elevation=offset+lift*e+.0012*math.sin(3*PI*t+rhythm)*e+.0011*t
            coords.append((surface(n,elevation),n,t))
        width=rng.uniform(.0085,.013) if level==0 else rng.uniform(.0042,.0085)
        if thin:width=rng.uniform(.0011,.0027)
        card(coords,width,level)
        if level:
            strands.append((coords,width))
    for side in [-1,1]:
        for level,count in [(0,56),(1,46),(2,24)]:
            for i in range(count):guide(side,(i+rng.uniform(.05,.95))/count,level,level==2)
    # A small group of front locks bridges the central hairline. Their different
    # terminal lengths leave a broken, uncombed edge in front view.
    for i in range(31):
        u=i/30
        start=Vector((.30+rng.uniform(-.054,.054),.23+u*.21,.89)).normalized()
        end=direction(1.16+.24*u+.060*math.sin(u*20)+rng.uniform(-.055,.055),.43-u*.68)
        mid=(start+end).normalized();mid.x-=.025+.06*u;mid.y+=.075;mid.normalize()
        coords=[]
        for j in range(19):
            t=j/18;s=1-t;n=(start*s*s+mid*2*t*s+end*t*t).normalized()
            lift=.0034+.006*math.sin(t*PI)+.0026*math.cos(u*15)*t+.0011*math.sin(u*78)
            coords.append((surface(n,lift),n,t))
        card(coords,rng.uniform(.002,.0055),1 if i%3 else 0)
    # Soft undergrowth comes off individual follicles around the temples and
    # nape, joining the higher core to the longer side locks at a broken edge.
    for side in [-1,1]:
        for i in range(93):
            phi=side*(.83+(i+rng.random())/94*2.29)
            high=hairline(phi)-rng.uniform(.34,.54)
            low=hairline(phi)+rng.uniform(.03,.30)+.095*math.sin(phi*8+.83)
            if abs(phi)<1.5:low+=.07*math.exp(-((abs(phi)-1.14)/.22)**2)
            sweep=side*rng.uniform(.07,.27);wave=rng.uniform(-.035,.075);coords=[]
            for j in range(13):
                t=j/12
                n=direction(high+(low-high)*t,phi+sweep*t+wave*math.sin(t*PI))
                pos=surface(n,-.0007+.0016*math.sin(t*PI)-.0005*t)
                # Sideburn curls reverse gently toward the ear; temple hairs
                # lie against the head instead of extruding the helmet edge.
                if abs(phi)<1.6:
                    pos.x*=1-.025*t
                coords.append((pos,n,t))
            card(coords,rng.uniform(.0019,.0050),2 if i%3 else 3)
    make('H19_Hair_Directional_Locks',vs,fs,uv,surf)
    # Silhouette and broken speculars need loose hairs, especially at the
    # temple and nape. Close this geometry into tapered triangular sections.
    filament,ps=principled('H19_Hair_Stray_Fibres',(.043,.026,.017),.67)
    ps.inputs['Specular IOR Level'].default_value=.20
    vs=[];fs=[];uv=[]
    for coords,width in strands:
        for j in range(2):
            start=len(vs);offset=rng.uniform(-.95,.95);fan=rng.uniform(-.23,.23)
            span=rng.uniform(.000105,.00016);wiggle=rng.uniform(-.26,.26)
            lift=rng.uniform(.0002,.0013);phase=rng.uniform(0,2*PI)
            for k,(point,n,t) in enumerate(coords):
                tangent=(coords[min(k+1,len(coords)-1)][0]-coords[max(0,k-1)][0]).normalized()
                side=tangent.cross(n).normalized()
                w=width*(.12+.91*math.sin(PI*t)**.66)*(1-.88*t**4)
                c=point+side*(w*(offset+wiggle*math.sin(2*PI*t+phase))+fan*.004*t)+n*(.0004+w*.10+lift*(math.sin(PI*t)**2))
                rr=max(.000012,span*(.45+.55*math.sin(PI*t)**.4)*(1-.88*t**6))
                for h in range(3):
                    phi=h*2*PI/3
                    vs.append(c+(side*math.cos(phi)+n*math.sin(phi))*rr);uv.append((h/3,t))
                if k:
                    row=start+3*k
                    for h in range(3):
                        a=(h+1)%3;fs.append((row-3+h,row-3+a,row+a,row+h))
            fs.append((start+2,start+1,start)); row=len(vs)-3;fs.append((row,row+1,row+2))
    make('H19_Hair_Fine_Fibres',vs,[f[::-1] for f in fs],uv,filament)
    return {'cards':2*(56+46+24+93)+31,'fineFibres':len(strands)*2,'meshes':3}


def facial_detail(scene,body):
    from mathutils.bvhtree import BVHTree
    rig=scene.objects['HARRY_PLAYER_RIG']
    dg=bpy.context.evaluated_depsgraph_get();tree=BVHTree.FromObject(body,dg)
    rng=random.Random(719);vs=[];fs=[];uv=[]
    def tube(points,radii,sides=4):
        start=len(vs)
        for j,point in enumerate(points):
            t=(points[min(len(points)-1,j+1)]-points[max(0,j-1)]).normalized()
            a=t.cross(Vector((0,1,0)))
            if a.length<.001:a=t.cross(Vector((0,0,1)))
            a.normalize();b=t.cross(a)
            for i in range(sides):
                angle=i*2*PI/sides
                vs.append(point+radii[j]*(a*math.cos(angle)+b*math.sin(angle)));uv.append((i/sides,j/(len(points)-1)))
            if j:
                row=start+j*sides
                for i in range(sides):
                    k=(i+1)%sides;fs.append((row-sides+i,row-sides+k,row+k,row+i))
        fs.append(tuple(start+i for i in reversed(range(sides))))
        fs.append(tuple(len(vs)-sides+i for i in range(sides)))
    def surface(x,z):
        p=tree.ray_cast((x,.25,z),(0,-1,0),.21)[0]
        return p
    def mesh(name,mat):
        me=bpy.data.meshes.new(name);me.from_pydata(vs,[],fs);me.update()
        o=bpy.data.objects.new(name,me);body.users_collection[0].objects.link(o);me.materials.append(mat)
        layout=me.uv_layers.new()
        for face in me.polygons:
            face.use_smooth=True
            for li in face.loop_indices:layout.data[li].uv=uv[me.loops[li].vertex_index]
        finish_small_mesh_uv(me)
        vg=o.vertex_groups.new(name='HARRY_Head');vg.add(list(range(len(vs))),1.,'REPLACE')
        o.parent=rig;m=o.modifiers.new('Head weights','ARMATURE');m.object=rig
        vs.clear();fs.clear();uv.clear()
    for side in [-1,1]:
        # Individual eyebrow hairs change angle from medial to lateral canthus.
        for j in range(137):
            t=(j+rng.uniform(.1,.9))/137;x=side*(.0115+.046*t)
            z=1.483+.0068*math.sin(t*PI*.96)-.0033*t+.00048*side
            z+=rng.uniform(-1,1)*(.0015+.0011*math.sin(PI*t))-.0007
            dx=side*(.00045+.0039*t+rng.uniform(0,.0014));dz=(.0023-.0026*t)+rng.uniform(-.0005,.0006)
            mid=surface(x+dx*.5,z+dz*.64);a=surface(x,z);b=surface(x+dx,z+dz)
            if not all(p is not None for p in [a,mid,b]):continue
            for p,dy in [(a,.00018),(mid,.00030),(b,.00015)]:p.y+=dy
            rr=rng.uniform(.00007,.00013)
            tube([a,mid,b],[rr*.65,rr,rr*.18],3)
        # Sample the actual visible upper socket border against the eyeball
        # on this sculpt, then grow separate, short tapered lashes from it.
        eye=scene.objects['Harry_Official_Eye_'+('R' if side==1 else 'L')]
        et=BVHTree.FromObject(eye,dg)
        upper=[]
        for j in range(43):
            x=side*(.0197+.0234*j/42)
            pts=[]
            for i in range(62):
                z=1.459+i*.00025;e=et.ray_cast((x,.22,z),(0,-1,0),.14)[0]
                if e is None:continue
                skinp=surface(x,z)
                if skinp is None or e.y>skinp.y-.00008:pts.append(e)
            if pts:upper.append(pts[-1])
        if len(upper)>2:
            curve=[p+Vector((0,.0003,.0001)) for p in upper]
            tube(curve,[.00015+.00013*math.sin(PI*i/(len(curve)-1)) for i in range(len(curve))])
            for j,p in enumerate(curve[1::2]):
                q=j/max(1,len(curve[1::2])-1)
                dy=.0007+.0007*q;dz=.0006+.0015*q;dx=side*(.0003+.00083*q)
                tube([p,p+Vector((dx*.4,dy*.78,dz*.35)),p+Vector((dx,dy,dz))],[.000089,.00008,.000018],3)
    brows,_=principled('H19_Brows_and_Lashes',(.057,.034,.026),.75)
    mesh('H19_Brow_and_Lash_Fibres',brows)
    # Small silicone oval rests and wire arms seat the frame on the bridge.
    metal=bpy.data.materials['H19_Oxidised_Wire'];pads=[]
    for side in [-1,1]:
        p=surface(side*.009,1.4577)
        if p is None:continue
        p.y+=.0007;pads.append((side,p))
        tube([Vector((side*.0115,.1388,1.4660)),Vector((side*.0107,.1360,1.4612)),p+Vector((side*.0011,.0012,.0009))],[.00044,.00040,.00031],7)
    if vs:mesh('H19_Spectacle_Pad_Arms',metal)
    pad,_=principled('H19_Aged_Cellulose_Nose_Pads',(.35,.23,.15),.40)
    for side,p in pads:
        zs=[-.0031,-.0026,-.0013,.0010,.0026,.0031]
        pts=[p+Vector((side*z*.2,abs(z)*.08,z)) for z in zs]
        tube(pts,[.00019,.00088,.0012,.00125,.00097,.00020],9)
    if vs:mesh('H19_Spectacle_Nose_Pads',pad)

def apply():
    scene=bpy.context.scene
    if scene.get('h19_portrait'):raise RuntimeError('Portrait already applied to this scene')
    spec=importlib.util.spec_from_file_location('portrait_texture',ROOT/'portrait_texture.py')
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    module.paint(TEXTURES)
    body=scene.objects['Harry_Continuous_Body']
    sculpt(body);skin(body);eyes_and_glasses(scene);facial_detail(scene,body)
    result=hair(scene)
    scene['h19_portrait']=True
    return result
