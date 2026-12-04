"""Build the dressed female visitor with the existing animation driver."""
import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[4]
RUNTIME = ROOT / 'assets/world-v1/day-visitor'
AUTHORING = Path(__file__).resolve().parent / 'female-visitor'
BUNDLE = next(ROOT.glob('assets/production/player-harry-nimbus-k/third-party/blender-human-base-v1.4.1/extracted/*/*.blend'))
HEAD_NAME = 'GEO-body_female_realistic'


def smooth(a, b, value):
    f = min(1, max(0, (value-a)/(b-a)))
    return f*f*(3-2*f)


def linear(channel):
    return ((channel+.055)/1.055)**2.4 if channel > .04045 else channel/12.92


def material(name, hex_code, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    rgb = [linear(int(hex_code[i:i+2],16)/255) for i in (0,2,4)]
    mat.diffuse_color = (*rgb,1)
    p = mat.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = mat.diffuse_color
    p.inputs['Roughness'].default_value = roughness
    return mat


def surface_colors(mesh, mat, color_fn):
    colors=mesh.color_attributes.new(name='Surface pigments',type='FLOAT_COLOR',domain='POINT')
    mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(1,1,1,1)
    channel=mat.node_tree.nodes.new('ShaderNodeVertexColor')
    channel.layer_name=colors.name
    mat.node_tree.links.new(channel.outputs['Color'],mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
    for v in mesh.vertices:
        colors.data[v.index].color=(*color_fn(v),1)


def trim(mesh, height, below):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.bisect_plane(bm, geom=[*bm.verts,*bm.edges,*bm.faces], dist=.000001,
                          plane_co=(0,0,height), plane_no=(0,0,1),
                          clear_inner=below, clear_outer=not below)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_edges], context='VERTS')
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def attach(obj, rig, blend_neck=False, attachment='Head'):
    obj.parent = rig
    modifier = obj.modifiers.new('Visitor animation driver','ARMATURE')
    modifier.object = rig
    head = obj.vertex_groups.new(name=attachment)
    neck = obj.vertex_groups.new(name='Neck') if blend_neck else None
    if neck is not None:
        for v in obj.data.vertices:
            ratio = smooth(1.472,1.545,v.co.z)
            if ratio: head.add([v.index],ratio,'REPLACE')
            if ratio < 1: neck.add([v.index],1-ratio,'REPLACE')
    else:
        head.add(list(range(len(obj.data.vertices))),1,'REPLACE')


def geometry(name, vertices, faces, materials, indices, rig, attachment='Head'):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices,[],faces)
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    obj = bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    for mat in materials: mesh.materials.append(mat)
    for poly, index in zip(mesh.polygons,indices):
        poly.use_smooth = True
        poly.material_index = index
    attach(obj,rig,attachment=attachment)
    return obj


def soft_band(value, center, width):
    return 1-smooth(0,width,abs(value-center))


def refine_face(co):
    """Sculpt soft transitions without changing the eye center or rig rest frame."""
    x,y,z=co
    front=smooth(.025,.083,-y)
    jaw=soft_band(z,1.52,.062)*smooth(.015,.049,abs(x))*front
    chin=soft_band(z,1.504,.040)*(1-smooth(.017,.049,abs(x)))*front
    cheek=soft_band(z,1.575,.045)*soft_band(abs(x),.052,.043)*front
    brow=soft_band(z,1.635,.023)*soft_band(abs(x),.036,.030)*front
    nose=soft_band(z,1.581,.030)*(1-smooth(.008,.034,abs(x)))*smooth(.092,.112,-y)
    smile=soft_band(z,1.540,.025)*soft_band(abs(x),.023,.016)*smooth(.065,.089,-y)
    lower_lip=soft_band(z,1.535,.012)*soft_band(abs(x),.009,.020)*smooth(.080,.104,-y)
    upper_lid=soft_band(z,1.617,.011)*soft_band(abs(x),.033,.024)*smooth(.069,.080,-y)
    neckline=soft_band(z,1.455,.040)*(1-smooth(.034,.072,abs(x)))
    co.x=x*(1-.175*jaw-.135*chin-.14*nose)+math.copysign(.0047*cheek,x)
    co.y=y+.005*brow+.0068*nose-.0039*cheek-.0015*neckline+.0021*lower_lip
    co.z=z+.015*chin+.0047*smile-.0008*nose-.0018*upper_lid


def make_face(rig):
    with bpy.data.libraries.load(str(BUNDLE),link=False) as (src,dst):
        dst.objects = [HEAD_NAME]
    imported = dst.objects[0]
    mesh = imported.data.copy()
    bpy.data.objects.remove(imported)
    trim(mesh,1.356,below=True)
    for v in mesh.vertices:
        z = (v.co.z - 1.53444)*.995 + 1.610
        v.co.x *= .94
        v.co.y = (v.co.y+.126)*.88-.075
        # The neck tapers into the crewneck without pushing out through the collar.
        blend = smooth(1.466,1.514,z)
        v.co.x *= .83+.17*blend
        # Discard the appended source's upper shoulder spread inside the shirt.
        # Around the visible neckline the separate skin remains a narrow neck.
        width=.049+.022*smooth(1.449,1.50,z)
        if abs(v.co.x)>width:
            excess=abs(v.co.x)-width
            v.co.x=math.copysign(width+excess*(.08+.92*smooth(1.447,1.491,z)),v.co.x)
        collar = smooth(1.411,1.465,z)*(1-smooth(1.485,1.527,z))
        v.co.y = blend*v.co.y+(1-blend)*(.054*v.co.y/.070+.005)-.021*collar
        v.co.z = z
        refine_face(v.co)
    obj = bpy.data.objects.new('VisitorFace',mesh)
    bpy.context.collection.objects.link(obj)
    attach(obj,rig,blend_neck=True)
    skin = material('Visitor female skin','c39580',.70)
    mesh.materials.append(skin)
    for p in mesh.polygons: p.use_smooth = True
    neutral=Vector(skin.diffuse_color[:3])
    lip=Vector((linear(.635),linear(.37),linear(.355)))
    edge=Vector((linear(.48),linear(.27),linear(.25)))
    blush=Vector((linear(.74),linear(.495),linear(.453)))
    lash=Vector((linear(.29),linear(.173),linear(.153)))
    def colors(vertex):
        x,y,z=vertex.co
        center=1.542+.0051*smooth(.006,.021,abs(x))
        lip_distance=math.sqrt((x/.0255)**2+((z-center)/.011)**2)
        front=smooth(.077,.088,-y)
        mask=front*(1-smooth(.62,1.10,lip_distance))
        crease=front*(1-smooth(.0008,.0032,abs(z-(center-.001))))*(1-smooth(.012,.023,abs(x)))
        warmth=.35*front*soft_band(abs(x),.048,.040)*soft_band(z,1.573,.034)
        bridge=.16*soft_band(abs(x),.013,.029)*soft_band(z,1.583,.029)*front
        lash_line=1.612+.0019*soft_band(abs(x),.031,.018)
        upper=.36*soft_band(z,lash_line,.0027)*soft_band(abs(x),.034,.025)*smooth(.073,.082,-y)
        return neutral.lerp(blush,warmth+bridge).lerp(lip,.62*mask).lerp(edge,.25*crease).lerp(lash,upper)
    surface_colors(mesh,skin,colors)
    return obj


def eye_geometry(rig):
    vertices, faces, indices = [],[],[]
    rings, around = 23, 32
    for side in [-1,1]:
        start=len(vertices)
        center=Vector((side*.0315,-.06625,1.609))
        tip_index=len(vertices)
        vertices.append(center+Vector((0,-.0133,0)))
        for i in range(1,rings):
            phi=i*math.pi/rings
            for j in range(around):
                theta=2*math.pi*j/around
                vertices.append(center+Vector((.0141*math.sin(phi)*math.cos(theta),-.0133*math.cos(phi),.0122*math.sin(phi)*math.sin(theta))))
        end=len(vertices)
        vertices.append(center+Vector((0,.0133,0)))
        offset=start+1
        for j in range(around):
            nxt=(j+1)%around
            faces.append((tip_index,offset+j,offset+nxt))
            indices.append(2)
            for i in range(rings-2):
                a=offset+i*around
                faces.append((a+j,a+around+j,a+around+nxt,a+nxt))
                indices.append(2 if i==0 else 1 if i in (1,2) else 3 if i==3 else 0)
            a=offset+(rings-2)*around
            faces.append((a+j,end,a+nxt))
            indices.append(0)
    return geometry('VisitorEyes',vertices,faces,[material('Eye porcelain','ded6ce',.28),material('Hazel iris','79654e',.25),
        material('Pupil','231e1e',.23),material('Iris perimeter','443933',.35)],indices,rig)


def brows(rig,face):
    verts, faces, slots = [],[],[]
    tree=BVHTree.FromPolygons([tuple(v.co) for v in face.data.vertices],[tuple(p.vertices) for p in face.data.polygons])
    for side in [-1,1]:
        start=len(verts)
        for i in range(19):
            t=i/18
            x=side*(.013+.044*t)
            z=1.635+.010*math.sin(t*math.pi*.86)-.006*t
            width = .00018+.00155*(math.sin(math.pi*t)**.82)*(1.16-.38*t)
            pair=[]
            for dz in [-width,width]:
                where,normal,*_ = tree.ray_cast(Vector((x,-.21,z+dz)),Vector((0,1,0)))
                if where is None:
                    where=Vector((x,-.073,z+dz))
                    normal=Vector((0,-1,0))
                pair.append((where,normal))
            for offset in [.0024,-.0032]:
                verts.extend(where+normal*offset for where,normal in pair)
            if i:
                a=start+(i-1)*4
                b=a+4
                faces.extend([(a,a+1,b+1,b),(a+2,b+2,b+3,a+3),
                              (a,b,b+2,a+2),(a+1,a+3,b+3,b+1)])
                slots.extend([0]*4)
        end=start+18*4
        faces.extend([(start,start+2,start+3,start+1),(end,end+1,end+3,end+2)])
        slots.extend([0,0])
    return geometry('VisitorBrows',verts,faces,[material('Soft brow','593d36',.83)],slots,rig)


def hair_geometry(rig):
    vertices, faces = [],[]
    around, along = 96, 31
    def sample(theta,t):
        angle=math.atan2(math.sin(theta),math.cos(theta))
        side=abs(math.sin(theta))
        back=.5*(1-math.cos(theta))
        fringe=.14*math.exp(-((angle+.45)/.48)**2)-.10*math.exp(-((angle-.20)/.28)**2)
        edge=.83+.59*smooth(.30,.95,side)+.94*back+.32*smooth(.65,.99,back)+fringe
        phi=.032+t*(edge-.032)
        ripple=.0007*(.26+.74*t)*math.sin(theta*32-phi*3.4)+.0014*math.sin(theta*16-phi*5.1)
        wave=.0047*math.exp(-((angle+.52)/.68)**2)*smooth(.10,.57,t)
        swept=theta+(.13+.09*math.cos(theta))*math.sin(phi)
        x=(.090+ripple+wave)*math.sin(phi)*math.sin(swept)-.008*(1-t)
        radius=(.108 if math.cos(swept)>0 else .110)+ripple+wave
        y=-.007-radius*math.sin(phi)*math.cos(swept)
        z=1.612+(.118+ripple+wave)*math.cos(phi)
        z+=.0028*math.sin(theta*17)*t**6
        return x,y,z
    for i in range(along):
        for j in range(around):
            theta=2*math.pi*j/around
            vertices.append(sample(theta,i/(along-1)))
    top=len(vertices)
    vertices.append((-.008,-.007,1.731))
    for j in range(around):
        k=(j+1)%around
        faces.append((top,j,k))
        for i in range(along-1):
            row=i*around
            faces.append((row+j,row+around+j,row+around+k,row+k))
    # Shaped locks come out of the scalp volume and keep the brow line visible.
    # A half-up tie sits above the middle length, with slim tapered locks below.
    roots=len(vertices)
    cross_sections=20
    def lock(positions,widths, depths):
        points=[Vector(p) for p in positions]
        n=len(points)
        loft=[]
        start=len(vertices)
        for i in range(n-1):
            p0,p1=points[i],points[i+1]
            incoming=(p1-points[max(0,i-1)])*.50
            outgoing=(points[min(n-1,i+2)]-p0)*.50
            for j in range(6 if i<n-2 else 7):
                t=j/6
                t2,t3=t*t,t*t*t
                point=p0*(2*t3-3*t2+1)+incoming*(t3-2*t2+t)+p1*(-2*t3+3*t2)+outgoing*(t3-t2)
                loft.append((point,widths[i]*(1-t)+widths[i+1]*t,depths[i]*(1-t)+depths[i+1]*t))
        for i,(point,width,depth) in enumerate(loft):
            tangent=(loft[min(i+1,len(loft)-1)][0]-loft[max(i-1,0)][0]).normalized()
            across=tangent.cross(Vector((0,1,0))).normalized()
            normal=across.cross(tangent).normalized()
            for j in range(cross_sections):
                a=math.tau*j/cross_sections
                ridge=1+.072*math.sin(a*5+.11*i)
                vertices.append(point+ridge*(across*math.cos(a)*width+normal*math.sin(a)*depth))
        for i in range(len(loft)-1):
            a=start+i*cross_sections
            for j in range(cross_sections):
                k=(j+1)%cross_sections
                faces.append((a+j,a+cross_sections+j,a+cross_sections+k,a+k))
        faces.append(tuple(start+i for i in range(cross_sections)))
        a=start+(len(loft)-1)*cross_sections
        faces.append(tuple(a+i for i in range(cross_sections)))
    lock([(.014,.068,1.627),(.024,.099,1.574),(.039,.135,1.53),(.052,.152,1.47),(.065,.172,1.396)],
         [.021,.031,.040,.027,.0025],[.018,.023,.023,.017,.0019])
    lock([(-.010,.067,1.614),(-.036,.111,1.563),(-.037,.134,1.492),(-.048,.146,1.452),(-.059,.152,1.404)],
         [.023,.034,.037,.026,.0025],[.013,.018,.019,.015,.0017])
    lock([(-.039,-.055,1.680),(-.073,-.045,1.619),(-.087,-.019,1.566),(-.081,-.024,1.51),(-.068,-.040,1.451)],
         [.016,.013,.015,.014,.0019],[.010,.011,.008,.007,.0014])
    lock([(.050,-.044,1.665),(.079,-.030,1.616),(.086,-.004,1.563),(.075,.021,1.51),(.077,.015,1.464)],
         [.019,.017,.015,.011,.0019],[.010,.010,.009,.007,.0014])
    finish=material('Natural dark brown hair','42302d',.56)
    hair=geometry('VisitorHair',vertices,faces,[finish],[0]*len(faces),rig)
    dark=Vector((linear(.114),linear(.079),linear(.068)))
    highlights=Vector((linear(.39),linear(.282),linear(.225)))
    def pigments(vertex):
        if vertex.index>=roots:
            index=vertex.index-roots
            row,col=divmod(index,cross_sections)
            theta=2*math.pi*col/cross_sections
            return dark.lerp(highlights,.37+.20*math.sin(theta*6+row*.17))
        row,col=divmod(vertex.index,around)
        theta=2*math.pi*col/around
        offset=row/(along-1)
        waves=.45+.18*math.sin(theta*16-3.2*offset)+.087*math.sin(theta*33-1.6*offset)
        return dark.lerp(highlights,waves)
    surface_colors(hair.data,finish,pigments)
    return hair


def isolate_neckline(body):
    """Keep the fitted crewneck and separate just its source skin shoulders."""
    source=body.data
    atlas=next(n.image for n in source.materials[0].node_tree.nodes if n.type=='TEX_IMAGE'
        and any(link.to_socket.name=='Base Color' for link in n.outputs['Color'].links))
    width,height=atlas.size
    pixels=np.empty(width*height*4,dtype=np.float32)
    atlas.pixels.foreach_get(pixels)
    pixels=pixels.reshape(height,width,4)
    uv=source.uv_layers.active.data
    skin_faces=set()
    for p in source.polygons:
        x,y,z=p.center
        if not (abs(x)<.115 and 1.360<z<1.478 and -.115<y<.107): continue
        sample=[]
        for i in p.loop_indices:
            u,v=uv[i].uv
            sample.append(pixels[int((v%1)*(height-1)),int((u%1)*(width-1)),:3])
        samples=np.array(sample)
        if sum((samples[:,0]>.34)&(samples[:,0]>samples[:,1]*1.21)&(samples[:,1]>samples[:,2]*1.08))>=2:
            skin_faces.add(p.index)
    bm=bmesh.new()
    bm.from_mesh(source)
    bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.index in skin_faces],context='FACES')
    bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
    bm.to_mesh(source)
    bm.free()
    source.update()


def fit_collar(rig,body,face):
    """Lay a shaped ribbed neckline between the actual neck and shirt surfaces."""
    def tree(ob):
        return BVHTree.FromPolygons([tuple(v.co) for v in ob.data.vertices],[tuple(p.vertices) for p in ob.data.polygons])
    skin,cloth=tree(face),tree(body)
    vertices,faces=[],[]
    bands,segments=8,80
    for row in range(bands):
        f=row/(bands-1)
        for i in range(segments):
            angle=i*math.tau/segments
            side,forward=math.sin(angle),math.cos(angle)
            direction=Vector((side,-forward,0))
            center=Vector((0,.009,1.472-.007*forward))
            hit,*_=skin.ray_cast(center,direction,.125)
            throat=hit if hit is not None else center+.044*direction
            throat+=.0018*direction
            edge=throat+.027*direction
            origin=Vector((edge.x,edge.y,1.58))
            shoulder,*_=cloth.ray_cast(origin,Vector((0,0,-1)),.26)
            if shoulder is not None and shoulder.z>1.369:
                edge.z=min(throat.z-.006,shoulder.z+.0015)
            else:
                edge.z=1.423-.013*forward
            rib=(1-f)*(.00031*math.cos(i*math.pi/2)+.00062*math.sin(math.pi*f))
            p=throat.lerp(edge,f)
            p.z+=.0021*math.sin(f*math.pi)
            vertices.append(p+rib*direction)
    for row in range(bands-1):
        for i in range(segments):
            j=(i+1)%segments
            a=row*segments
            faces.append((a+i,a+j,a+segments+j,a+segments+i))
    collar=geometry('VisitorCollar',vertices,faces,[material('Soft graphite crewneck rib','333438',.91)],
                    [0]*len(faces),rig,attachment='Chest')
    neck=collar.vertex_groups.new(name='Neck')
    chest=collar.vertex_groups['Chest']
    for v in collar.data.vertices:
        mix=.48*(1-smooth(0,.60,(v.index//segments)/(bands-1)))
        if mix: neck.add([v.index],mix,'REPLACE')
        chest.add([v.index],1-mix,'REPLACE')
    return collar


def reshape_outfit(body):
    trim(body.data,1.475,below=False)
    for v in body.data.vertices:
        x,y,z=v.co
        central=1-smooth(.14,.215,abs(x))
        waist=math.exp(-((z-1.045)/.19)**2)
        shoulder=math.exp(-((z-1.343)/.135)**2)
        v.co.x=x*(1-.115*central*waist-.08*central*shoulder)
        if y<0 and .94<z<1.40:
            v.co.y=y-.025*math.exp(-((z-1.205)/.103)**2)*central*smooth(.0,.1,-y)


def run():
    parser=argparse.ArgumentParser()
    parser.add_argument('--runtime',type=Path,required=True)
    parser.add_argument('--authoring',type=Path,required=True)
    config=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    config.authoring.mkdir(parents=True,exist_ok=True)
    config.runtime.mkdir(parents=True,exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(RUNTIME/'action-reference-03.glb'))
    rig=bpy.data.objects['VisitorRig']
    body=bpy.data.objects['VisitorBody']
    for object in list(bpy.context.scene.objects):
        if object.type=='MESH' and object.name not in ['VisitorBody','VisitorArms']:
            bpy.data.objects.remove(object,do_unlink=True)
    reshape_outfit(body)
    face=make_face(rig)
    isolate_neckline(body)
    parts=[face,eye_geometry(rig),brows(rig,face),hair_geometry(rig),fit_collar(rig,body,face)]
    bpy.context.scene['visitorBase']='visitor-female'
    bpy.context.scene['visitorVisualRevision']='507-006 female visual study'
    rig.data.pose_position='REST'
    bpy.context.scene.frame_set(1)
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(config.authoring/'editable.blend'),compress=True)
    destination=config.runtime/'female-player.glb'
    # Original browser runtime already has the compatible authored clips. The
    # female asset carries its own skinned geometry and shared rest skeleton.
    bpy.ops.export_scene.gltf(filepath=str(destination),export_format='GLB',export_yup=True,
        export_skins=True,export_all_influences=False,export_animations=False,export_extras=True)
    source=destination.read_bytes()
    skin_info={p.name:{'vertices':len(p.data.vertices),'faces':len(p.data.polygons)} for p in parts}
    (config.runtime/'female-layout.json').write_text(json.dumps({
        'asset':'female-player.glb','status':'runtime candidate, awaiting production review','bytes':len(source),
        'revision':'507-006 female visual study','sha256':hashlib.sha256(source).hexdigest(),'authoredParts':skin_info,
        'mother':str((config.authoring/'editable.blend').resolve().relative_to(ROOT)).replace('\\','/'),
        'base':{'name':'GEO-body_female_realistic','license':'CC0-1.0','author':'Blender Studio and the Blender community',
                'source':'https://www.blender.org/download/demo-files/#assets','bundle':'Human Base Meshes Bundle 1.4.1'},
        'animation':'Existing reference-03 visitor rig and shared animation clips. The source head was adapted and combined with the project clothing.',
        'customization':{'face':'VisitorFace','eyes':'VisitorEyes','brows':'VisitorBrows','hair':'VisitorHair','front':'+Z'}
    },ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__=='__main__':
    run()
