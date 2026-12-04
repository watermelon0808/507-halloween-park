"""Build the dressed female visitor with the existing animation driver."""
import hashlib
import json
import math
from pathlib import Path

import bmesh
import bpy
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


def attach(obj, rig, blend_neck=False):
    obj.parent = rig
    modifier = obj.modifiers.new('Visitor animation driver','ARMATURE')
    modifier.object = rig
    head = obj.vertex_groups.new(name='Head')
    neck = obj.vertex_groups.new(name='Neck') if blend_neck else None
    if neck is not None:
        for v in obj.data.vertices:
            ratio = smooth(1.472,1.545,v.co.z)
            if ratio: head.add([v.index],ratio,'REPLACE')
            if ratio < 1: neck.add([v.index],1-ratio,'REPLACE')
    else:
        head.add(list(range(len(obj.data.vertices))),1,'REPLACE')


def geometry(name, vertices, faces, materials, indices, rig):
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
    attach(obj,rig)
    return obj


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
    obj = bpy.data.objects.new('VisitorFace',mesh)
    bpy.context.collection.objects.link(obj)
    attach(obj,rig,blend_neck=True)
    skin = material('Visitor female skin','cc9471',.69)
    mesh.materials.append(skin)
    for p in mesh.polygons: p.use_smooth = True
    neutral=Vector(skin.diffuse_color[:3])
    lip=Vector((linear(.62),linear(.37),linear(.30)))
    edge=Vector((linear(.47),linear(.25),linear(.21)))
    def colors(vertex):
        x,y,z=vertex.co
        center=1.540+.0025*smooth(.006,.021,abs(x))
        lip_distance=math.sqrt((x/.0255)**2+((z-center)/.011)**2)
        front=smooth(.077,.088,-y)
        mask=front*(1-smooth(.62,1.10,lip_distance))
        crease=front*(1-smooth(.0008,.0032,abs(z-(center-.001))))*(1-smooth(.012,.023,abs(x)))
        return neutral.lerp(lip,.81*mask).lerp(edge,.39*crease)
    surface_colors(mesh,skin,colors)
    return obj


def eye_geometry(rig):
    vertices, faces, indices = [],[],[]
    rings, around = 19, 32
    for side in [-1,1]:
        start=len(vertices)
        center=Vector((side*.0315,-.0669,1.610))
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
                indices.append(2 if i==0 else 1 if i==1 else 3 if i==2 else 0)
            a=offset+(rings-2)*around
            faces.append((a+j,end,a+nxt))
            indices.append(0)
    return geometry('VisitorEyes',vertices,faces,[material('Eye porcelain','ded3c9',.33),material('Hazel iris','77523b',.3),
        material('Pupil','201916',.23),material('Iris perimeter','483733',.40)],indices,rig)


def brows(rig,face):
    verts, faces, slots = [],[],[]
    tree=BVHTree.FromPolygons([tuple(v.co) for v in face.data.vertices],[tuple(p.vertices) for p in face.data.polygons])
    for side in [-1,1]:
        start=len(verts)
        for i in range(19):
            t=i/18
            x=side*(.011+.047*t)
            z=1.632+.009*math.sin(t*math.pi)-.004*t
            width = .00055+.0024*math.sin(math.pi*t)**.75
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
    return geometry('VisitorBrows',verts,faces,[material('Soft brow','3e2c25',.86)],slots,rig)


def hair_geometry(rig):
    vertices, faces = [],[]
    around, along = 84, 26
    def sample(theta,t):
        side = abs(math.sin(theta))
        back = .5*(1-math.cos(theta))
        # Side-swept part and curved jaw-length ends. The face stays open.
        edge = .84 + .85*smooth(.15,.92,side) + .49*back
        edge += .29*smooth(.26,.96,back) + .095*math.sin(theta+.55)
        phi=.035+t*(edge-.035)
        ripple=.00145*math.sin(theta*26+phi*2.4)+.00195*math.sin(theta*12-phi*3.1)
        wave=.0054*math.sin(theta*5-phi*3.65)*t*t*side
        widened=.008*smooth(.7,1,t)*side
        x=(.088+ripple+widened+wave)*math.sin(phi)*math.sin(theta+.13*t)
        radius=(.103 if math.cos(theta)>.0 else .113) + ripple
        y=-.005-radius*math.sin(phi)*math.cos(theta)
        z=1.612+(.113+ripple+wave)*math.cos(phi)
        z-=.064*t**5*smooth(.21,.97,side+.48*back)*smooth(.79,.03,math.cos(theta))
        z+=.005*math.sin(theta*13)*t**6
        return x,y,z
    for i in range(along):
        for j in range(around):
            theta=2*math.pi*j/around
            vertices.append(sample(theta,i/(along-1)))
    top=len(vertices)
    vertices.append((0,-.005,1.726))
    for j in range(around):
        k=(j+1)%around
        faces.append((top,j,k))
        for i in range(along-1):
            row=i*around
            faces.append((row+j,row+around+j,row+around+k,row+k))
    finish=material('Chestnut hair','372621',.62)
    hair=geometry('VisitorHair',vertices,faces,[finish],[0]*len(faces),rig)
    dark=Vector((linear(.097),linear(.065),linear(.055)))
    highlights=Vector((linear(.32),linear(.23),linear(.168)))
    def pigments(vertex):
        row,col=divmod(vertex.index,around)
        theta=2*math.pi*col/around
        offset=row/(along-1)
        waves=.45+.23*math.sin(theta*17-1.1*offset)+.14*math.sin(theta*31+1.6*offset)
        return dark.lerp(highlights,waves)
    surface_colors(hair.data,finish,pigments)
    return hair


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
    AUTHORING.mkdir(parents=True,exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(RUNTIME/'action-reference-03.glb'))
    rig=bpy.data.objects['VisitorRig']
    body=bpy.data.objects['VisitorBody']
    for object in list(bpy.context.scene.objects):
        if object.type=='MESH' and object.name not in ['VisitorBody','VisitorArms']:
            bpy.data.objects.remove(object,do_unlink=True)
    reshape_outfit(body)
    face=make_face(rig)
    parts=[face,eye_geometry(rig),brows(rig,face),hair_geometry(rig)]
    bpy.context.scene['visitorBase']='visitor-female'
    rig.data.pose_position='REST'
    bpy.context.scene.frame_set(1)
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(AUTHORING/'editable.blend'),compress=True)
    destination=RUNTIME/'female-player.glb'
    # Original browser runtime already has the compatible authored clips. The
    # female asset carries its own skinned geometry and shared rest skeleton.
    bpy.ops.export_scene.gltf(filepath=str(destination),export_format='GLB',export_yup=True,
        export_skins=True,export_all_influences=False,export_animations=False,export_extras=True)
    source=destination.read_bytes()
    skin_info={p.name:{'vertices':len(p.data.vertices),'faces':len(p.data.polygons)} for p in parts}
    (RUNTIME/'female-layout.json').write_text(json.dumps({
        'asset':'female-player.glb','status':'runtime candidate, awaiting production review','bytes':len(source),
        'sha256':hashlib.sha256(source).hexdigest(),'authoredParts':skin_info,
        'mother':'assets/production/character-studies/day-visitor-v1/female-visitor/editable.blend',
        'base':{'name':'GEO-body_female_realistic','license':'CC0-1.0','author':'Blender Studio and the Blender community',
                'source':'https://www.blender.org/download/demo-files/#assets','bundle':'Human Base Meshes Bundle 1.4.1'},
        'animation':'Existing reference-03 visitor rig and shared animation clips. The source head was adapted and combined with the project clothing.',
        'customization':{'face':'VisitorFace','eyes':'VisitorEyes','brows':'VisitorBrows','hair':'VisitorHair','front':'+Z'}
    },ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__=='__main__':
    run()
