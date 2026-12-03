"""Portable M01/F01 art finish on the exact Stage A native MPFB mesh.

Usage as a module: import an A GLB in a dedicated scene, then call
apply_artist_polish('male') or apply_artist_polish('female'). Body and outfit
topology, UV slots, transform, shape keys and default bone locations stay valid.
"""
from pathlib import Path
import hashlib
import json
import math
import struct
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np


HERE = Path(__file__).resolve().parent
OUTPUT = HERE.parents[1]
A = OUTPUT / '507-CHAR-001-A' / '02-人体技术候选'
A_REVIEW = OUTPUT / '507-CHAR-001-A-R1' / '02-实验模型'
sys.path.insert(0, str(A_REVIEW))
from finish_eyes import apply_eye_finish
from hair_mouth_finish import HAIR, _color_node, _image_pixels, _replace_pixels, _shader, _smooth, apply_hair_finish, apply_mouth_finish


STYLES = {'male': {'reference': 'M01', 'garment': 'Clothes male_casualsuit01', 'outfit': 'charcoal knit and dark chinos'},
          'female': {'reference': 'F01', 'garment': 'Clothes female_casualsuit01', 'outfit': 'petrol knit and slate pants'}}


def skinned_rig():
    return next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE' and 'head' in o.data.bones)


def tex_node(material, image, name):
    node = material.node_tree.nodes.new('ShaderNodeTexImage')
    node.name = name
    node.image = image
    return node


def replace_node_image(node, name, pixels):
    node.image = _replace_pixels(node.image, pixels, name)
    return node.image


def data_map(template, pixels, name):
    result = _replace_pixels(template, pixels, name)
    result.colorspace_settings.name = 'Non-Color'
    return result


def color_skin(sex):
    body = bpy.data.objects[sex.title()+' body']
    material = body.data.materials[0]
    node = _color_node(material)
    original = node.image
    pixels = _image_pixels(original)
    pixels[:, :, :3] *= (.96, .938, .927) if sex == 'male' else (.961, .945, .936)
    albedo = replace_node_image(node, sex+'-natural-skin-albedo', pixels)
    # Small-scale micro relief, separate normal and surface variation. The native
    # 2048 atlas retains the original freckles, veins, lips and geometric shadows.
    rng = np.random.default_rng(507 if sex == 'male' else 1507)
    size = 512
    scale = rng.standard_normal((size,size)).astype(np.float32)
    smooth = (scale+np.roll(scale,1,0)+np.roll(scale,-1,0)+np.roll(scale,1,1)+np.roll(scale,-1,1))*.20
    relief = .56*scale+.44*smooth
    normal = np.empty((size,size,4),np.float32)
    dx = (np.roll(relief,1,1)-np.roll(relief,-1,1))*.023
    dy = (np.roll(relief,1,0)-np.roll(relief,-1,0))*.023
    normal[:, :, 0] = .5+dx
    normal[:, :, 1] = .5-dy
    normal[:, :, 2] = 1-np.clip(dx*dx+dy*dy,0,.1)
    normal[:, :, 3] = 1
    normal_image = data_map(original, normal, sex+'-skin-pore-normal')
    tree = material.node_tree
    shader = _shader(material)
    normal_map = tree.nodes.new('ShaderNodeNormalMap')
    normal_map.inputs['Strength'].default_value = .26
    normal_texture = tex_node(material,normal_image,'Skin pore normal · neutral reference strength')
    tree.links.new(normal_texture.outputs['Color'],normal_map.inputs['Color'])
    tree.links.new(normal_map.outputs['Normal'],shader.inputs['Normal'])
    roughness = np.ones((size,size,4),np.float32)
    roughness[:,:,1] = np.clip(.64+.042*smooth, .55, .74)
    roughness[:,:,2] = 0
    rough = data_map(original, roughness, sex+'-skin-micro-roughness')
    rough_tex = tex_node(material,rough,'Skin roughness · G, metallic · B')
    separate = tree.nodes.new('ShaderNodeSeparateColor')
    tree.links.new(rough_tex.outputs['Color'],separate.inputs['Color'])
    tree.links.new(separate.outputs['Green'],shader.inputs['Roughness'])
    tree.links.new(separate.outputs['Blue'],shader.inputs['Metallic'])
    shader.inputs['Specular IOR Level'].default_value = .34
    return {'body':body.name,'sourceCC0Skin':original.name,'authoredAlbedo':albedo.name,
            'normal':normal_image.name,'roughness':rough.name,'mapsShape':[size,size]}


def neutral_tee_print(pixels):
    h,w=pixels.shape[:2]
    lo,hi=int(.679*h),int(.866*h)
    a,b=int(.699*w),int(.885*w)
    rgb=pixels[:,:,:3]
    region=rgb[lo:hi,a:b]
    donor_start=int(.535*w)
    donor=rgb[lo:hi,donor_start:donor_start+b-a].copy()
    ys,xs=np.mgrid[:hi-lo,:b-a]
    x_edge=np.minimum(xs,b-a-1-xs)/(b-a)
    y_edge=np.minimum(ys,hi-lo-1-ys)/(hi-lo)
    fade=np.clip(np.minimum(x_edge,y_edge)/.099,0,1)
    region[:]=region*(1-fade[...,None])+donor*fade[...,None]


def natural_cloth(sex):
    obj = bpy.data.objects[STYLES[sex]['garment']]
    material = obj.data.materials[0]
    node = _color_node(material)
    original = node.image
    pixels = _image_pixels(original)
    rgb = pixels[:,:,:3]
    shader=_shader(material)
    if sex=='female':
        # Replace only the decorative chest print in the garment UV island
        # with nearby fabric from the same CC0 atlas. Retain attribution in
        # the unused atlas margin and retain the source artwork independently.
        neutral_tee_print(pixels)
        if shader.inputs['Normal'].is_linked:
            mapper=shader.inputs['Normal'].links[0].from_node
            if mapper.type=='NORMAL_MAP' and mapper.inputs['Color'].is_linked:
                image_node=mapper.inputs['Color'].links[0].from_node
                if image_node.type=='TEX_IMAGE':
                    normal=_image_pixels(image_node.image)
                    neutral_tee_print(normal)
                    replace_node_image(image_node,'female-native-plain-knit-fold-normal',normal)
    luminance = rgb @ np.array([.26,.61,.13],dtype=np.float32)
    if sex == 'male':
        value = .085 + .40*np.power(luminance,.92)
        rgb[:] = value[...,None]*np.array([.96,.987,1.025],dtype=np.float32)
    else:
        v,u=np.ogrid[:rgb.shape[0],:rgb.shape[1]]
        y=1-v/rgb.shape[0]
        u=u/rgb.shape[1]
        tee=(y<.432)|((u>.723)&(y>.570)&(y<.875))
        # The original bright racing stripes become subdued seam lines.
        stripe=(rgb[...,0]-rgb[...,2]>.22)&tee
        luminance=np.where(stripe,np.minimum(.36,luminance),luminance)
        saturation=(tee*.86)[...,None]
        value = .098+.34*np.power(luminance,.87)
        charcoal = value[...,None]*np.array([.965,.985,1.01],dtype=np.float32)
        petrol = value[...,None]*np.array([.807,1.035,1.082],dtype=np.float32)
        rgb[:] = charcoal * (1-saturation)+petrol*saturation
    diffuse = replace_node_image(node, sex+'-M01-F01-knit-albedo',pixels)
    # Physical fiber breakup baked in UV space, retaining the source seam and fold normal.
    size=512
    coord=np.linspace(0,1,size,endpoint=False,dtype=np.float32)
    weave = np.cos(2*np.pi*119*coord[:,None]) * np.cos(2*np.pi*127*coord[None,:])
    roughness = np.ones((size,size,4),np.float32)
    roughness[:,:,1] = .77+.037*weave
    roughness[:,:,2] = 0
    map = data_map(original,roughness,sex+'-knit-fiber-roughness')
    tree=material.node_tree
    shader.inputs['Specular IOR Level'].default_value=.32
    tex = tex_node(material,map,'Knitted fiber roughness · G, metallic · B')
    separate = tree.nodes.new('ShaderNodeSeparateColor')
    tree.links.new(tex.outputs['Color'],separate.inputs['Color'])
    tree.links.new(separate.outputs['Green'],shader.inputs['Roughness'])
    tree.links.new(separate.outputs['Blue'],shader.inputs['Metallic'])
    return {'garment':obj.name,'CC0FabricSource':original.name,'tint':STYLES[sex]['outfit'],
            'albedo':diffuse.name,'roughness':map.name,'originalFoldNormal':shader.inputs['Normal'].is_linked}


def groom_material(sex):
    material = bpy.data.materials.new(sex.title()+' groom · soft dark accent')
    shader=_shader(material)
    shader.inputs['Base Color'].default_value=(.017,.011,.008,1) if sex=='male' else (.035,.019,.014,1)
    shader.inputs['Roughness'].default_value=.62
    shader.inputs['Specular IOR Level'].default_value=.34
    return material


def _guide(anchors, radius, profile, vertices, faces):
    points = [Vector(p) for p in anchors]
    sections = 12
    wedges=5
    start = len(vertices)
    for j in range((len(points)-1)*sections+1):
        s=min(j//sections,len(points)-2)
        t=(j-s*sections)/sections
        p0,p1=points[s:s+2]
        tangent0=(p1-points[max(0,s-1)])*.5
        tangent1=(points[min(len(points)-1,s+2)]-p0)*.5
        t2,t3=t*t,t*t*t
        p = p0*(1-3*t2+2*t3)+p1*(3*t2-2*t3)+tangent0*(t-2*t2+t3)+tangent1*(t3-t2)
        direction=(p1-p0).normalized()
        axis=direction.cross(Vector((0,1,0))).normalized()
        off=axis.cross(direction)
        weight=profile(j/((len(points)-1)*sections))
        for n in range(wedges):
            theta=math.tau*n/wedges
            vertices.append(p + radius*weight*(axis*math.cos(theta)+off*math.sin(theta)))
        if j:
            a=start+(j-1)*wedges
            for n in range(wedges):
                m=(n+1)%wedges
                faces.append((a+n,a+m,a+wedges+m,a+wedges+n))
    faces.append(tuple(start + j for j in range(wedges-1,-1,-1)))
    end = len(vertices)-wedges
    faces.append(tuple(end+j for j in range(wedges)))


def swept_hair(sex):
    obj=bpy.data.objects[HAIR[sex]]
    rig=skinned_rig()
    original = _color_node(obj.data.materials[0])
    pixels = _image_pixels(original.image)
    # Keep any original license marker in the unused atlas margin unchanged.
    h,w=pixels.shape[:2]
    treatment=(slice(h//30,h-h//30),slice(w//90,w-w//90))
    # Native hair-card atlas remains, but the F01 warmer dark chestnut and M01
    # soft charcoal transfer from the concept without changing incoming maps.
    factor = (.82,.84,.88) if sex=='male' else (.63,.66,.70)
    pixels[treatment][:,:,:3] *= np.array(factor,dtype=np.float32)
    derivative = replace_node_image(original,sex+'-native-card-dark-hair',pixels)
    transform=obj.matrix_world
    inv=transform.inverted()
    moved=0
    if sex == 'female':
        for v in obj.data.vertices:
            point=transform@v.co
            if point.y<=.043 or point.z>=1.488: continue
            root = _smooth(.043,.074,point.y)*(1-_smooth(1.458,1.488,point.z))
            flowing = 1-_smooth(1.204,1.44,point.z)
            point.z-=.025*root*(.48+.52*_smooth(1.24,1.46,point.z))
            point.x+=.013*flowing*math.sin((point.z-1.23)*27+.5)*root
            point.y+=.008*flowing*root
            v.co=inv@point
            moved+=1
    obj.data.update()
    vertices,faces=[],[]
    samples=[]
    if sex=='female':
        for side in [-1,1]:
            for delta,curl,drop,diameter in [(.000,.002,.008,.00027),(.003,-.003,.017,.00031),(.007,.005,.024,.00023)]:
                samples.append(([(side*(.055+delta),-.093+delta,1.456-delta*.32),
                                 (side*(.061+delta),-.104+delta,1.419-delta*.84),
                                 (side*(.066+curl+delta),-.102+delta*1.5,1.392-drop*.35),
                                 (side*(.059+curl+delta),-.090+delta*.50,1.392-drop)],diameter))
    else:
        for s,tip,diameter in [(.001,-.027,.00029),(.005,-.023,.00033),(.013,-.011,.00028)]:
            samples.append(([(-.018+s,-.127,1.725),(-.027+s,-.137,1.706),(tip,-.142,1.694+s*.27),
                             (tip+.002,-.139,1.686+s*.29)],diameter))
    center=Vector((0,-.030,1.646 if sex=='male' else 1.451))
    points=[obj.matrix_world@v.co for v in obj.data.vertices]
    scalp=BVHTree.FromPolygons(points,[tuple(v.vertices) for v in obj.data.polygons])
    anchored=[]
    for points,radius in samples:
        root, _, _, original_gap=scalp.find_nearest(Vector(points[0]))
        if root is None or original_gap>.022:
            continue
        points[0]=root.lerp(center,.020)
        anchored.append(round(original_gap*1000,3))
        _guide(points,radius,lambda t: .08+.92*math.sin(math.pi*min(.98,.12+t*.88))**.7,vertices,faces)
    mesh=bpy.data.meshes.new(sex.title()+' hand-patterned thin edge guide')
    mesh.from_pydata(vertices,[],faces)
    mesh.update()
    accent=bpy.data.objects.new('Groom framing strands',mesh)
    bpy.context.scene.collection.objects.link(accent)
    # Bind independent guides in the same rest frame. Their roots lie inside
    # the native cards. Keep a slim taper, away from eyes and eyewear clearance.
    accent.parent=rig
    accent.matrix_parent_inverse=rig.matrix_world.inverted()
    g=accent.vertex_groups.new(name='head')
    g.add(list(range(len(mesh.vertices))),1,'REPLACE')
    deform=accent.modifiers.new('Native head follow','ARMATURE');deform.object=rig
    for polygon in mesh.polygons:
        polygon.use_smooth=True
    mesh.materials.append(groom_material(sex))
    return {'nativeHair':obj.name,'bakedHairAtlas':derivative.name,'tailVerticesReprofiled':moved,
            'framingStrands':len(anchored),'framingVertices':len(vertices),'sourceAnchorGapMmBeforeFitting':anchored,
            'headRig':rig.name}


def apply_artist_polish(sex):
    checks={}
    checks['eyes']=apply_eye_finish(sex)
    checks['hairRefinement']=apply_hair_finish(sex)
    checks['lipEdge']=apply_mouth_finish(sex)
    checks['skinPbr']=color_skin(sex)
    checks['clothing']=natural_cloth(sex)
    checks['groom']=swept_hair(sex)
    scene=bpy.context.scene
    scene['character_stage']='507-CHAR-001-B/C independent art candidate'
    scene['art_reference']=STYLES[sex]['reference']
    bpy.context.view_layer.update()
    return checks


def file_record(path):
    return {'file':path.name,'size':path.stat().st_size,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}


def verify_glb(path):
    data=path.read_bytes()
    size=struct.unpack_from('<I',data,12)[0]
    glb=json.loads(data[20:20+size]); meshes=glb['meshes']
    morphs=sorted({n for mesh in meshes for n in mesh.get('extras',{}).get('targetNames',[])})
    assert morphs==['ChinWidth','WaistGirth'],morphs
    assert any(m.get('normalTexture') for m in glb['materials'] if m['name'].endswith('.body'))
    return {'morphs':morphs, 'rigJoints':[len(skin['joints']) for skin in glb.get('skins',[])],
        'materials':len(glb['materials']), 'textures': len(glb.get('textures',[])),
        'embeddedImages':[i.get('name') for i in glb.get('images',[])]}


def build(sex):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    base=A/(sex+'.glb')
    bpy.ops.import_scene.gltf(filepath=str(base))
    report=apply_artist_polish(sex)
    master=HERE/(sex+'-master.blend')
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(master),compress=True)
    glb=HERE/(sex+'-base.glb')
    bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',export_yup=True, export_apply=False,
        export_morph=True,export_morph_normal=True,export_skins=True,export_extras=True,export_animations=False)
    (HERE/(sex+'-art-pass.json')).write_text(json.dumps({'stage':'B/C neutral art candidate','source':file_record(base),
        'independent':True,'concept':STYLES[sex]['reference'],'passes':report,'master':file_record(master),
        'runtimeDerivative':file_record(glb),'gltf':verify_glb(glb)},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__=='__main__':
    build(sys.argv[sys.argv.index('--')+1])
