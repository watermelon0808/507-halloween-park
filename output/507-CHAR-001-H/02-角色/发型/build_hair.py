"""Fit MakeHuman CC0 card assets to the existing CHAR-001 neutral geometry.

Run in Blender 5.2 with the installed CHAR-001-A reference pack.
The exported meshes use the corresponding H model's neutral origin and glTF axes.
"""

import hashlib
import json
from pathlib import Path
import struct
import sys

import bpy
import numpy as np


OUTPUT = Path(__file__).resolve().parent
sys.path.insert(0, str(OUTPUT.parent))
from character_morphs import (ORIGINAL, PROXIES, add_shape_key, controls, fit_proxy,
                              mesh_points, read_mhclo, source_terms, target_file)

SOURCE = 'https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html'
STYLES = (
    ('m-textured','纹理碎发','male','短发','short02',.37,.70),
    ('m-parted','侧分短发','male','短发','short03',.33,.68),
    ('m-swept','后梳短发','male','短发','short04',.27,.65),
    ('m-coiled','短绺卷发','male','卷发','afro01',.36,.83),
    ('f-straight','自然直长发','female','长发','long01',.34,.68),
    ('f-pony','低马尾','female','束发','ponytail01',.30,.68),
    ('f-braid','长编发','female','束发','braid01',.34,.69),
    ('f-bob','侧分波波头','female','短发','bob01',.32,.67),
)


def read_obj(path):
    uvs, faces, face_uvs = [], [], []
    source_vertices = []
    for row in path.read_text(encoding='utf8').splitlines():
        values = row.split()
        if not values:
            continue
        if values[0]=='v':
            source_vertices.append(tuple(float(v) for v in values[1:4]))
        elif values[0]=='vt':
            uvs.append(tuple(float(v) for v in values[1:3]))
        elif values[0]=='f':
            indices = [corner.split('/') for corner in values[1:]]
            faces.append(tuple(int(corner[0])-1 for corner in indices))
            face_uvs.append(tuple(uvs[int(corner[1])-1] for corner in indices))
    return source_vertices, faces, face_uvs


def load_native_reference(base):
    body_name = base.title() + ' body'
    old_hair_name = 'Hair short01' if base=='male' else 'Hair ponytail01'
    wanted = [body_name, old_hair_name]
    with bpy.data.libraries.load(str(ORIGINAL / f'{base}.blend'), link=False) as (available, requested):
        requested.objects = wanted
    ref = bpy.data.collections.new('Temporary native head coordinates')
    bpy.context.scene.collection.children.link(ref)
    body, old_hair = requested.objects
    for obj in (body, old_hair, body.parent):
        ref.objects.link(obj)
    bpy.context.view_layer.update()
    old = body.data.shape_keys.key_blocks['ChinWidth']
    known_delta = mesh_points(old.data) - mesh_points(old.relative_key.data)
    native_delta = target_file('chin/chin-width-incr', len(known_delta))
    scale = float(np.linalg.norm(known_delta)/np.linalg.norm(native_delta))
    assert np.allclose(known_delta, native_delta*scale, atol=1e-6)
    rest = mesh_points(body.shape_key_add(name='Capture macro rest', from_mix=True).data)
    hair_to_world = np.array(old_hair.matrix_world)
    proof = json.loads((OUTPUT.parent / f'{base}-morph-report.json').read_text(encoding='utf8'))
    shoe_map = read_mhclo('clothes/shoes02/shoes02')
    shoes = fit_proxy(rest, shoe_map, scale)
    deltas = {}
    for key, _, _, _, paths in controls():
        for suffix, sign in (('plus','max'), ('minus','min')):
            name = f'shape_{key}_{suffix}'
            report = proof['targets'][name]
            amount = report['safeTargetAmount']
            delta = np.zeros_like(rest)
            for path in paths:
                for term, multiplier in source_terms(base, path, sign):
                    delta += target_file(term, len(rest)) * (amount*multiplier*scale)
            if key in {'height','legLength'}:
                delta[:,2] -= np.min(fit_proxy(rest+delta,shoe_map,scale)[:,2]) - np.min(shoes[:,2])
            # When the runtime rebases its head bone, the static hair is mounted in
            # the new joint space. Remove that rigid translation from secondary keys.
            head = proof['boneOffsets'].get(name,{}).get('head')
            offset = np.array((head[0],-head[2],head[1])) if head else np.zeros(3)
            deltas[name] = (delta, offset)
    for obj in list(ref.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.collections.remove(ref)
    return rest, scale, hair_to_world, deltas


def material_for(source, name, alpha, roughness):
    folder = PROXIES / 'hair' / source
    filename = next(folder.glob('*diffuse.png'))
    atlas = bpy.data.images.load(str(filename), check_existing=False)
    atlas.name = f'{source} · CC0 strand coverage'
    # Preserve the existing tool-authored opacity strands and the contrast of
    # the diffuse image. Normalize pigment hue so dye selections are meaningful.
    texture_limit = 1536 if source in {'short02','long01'} else 1024
    if max(atlas.size)>texture_limit:
        ratio = texture_limit/max(atlas.size)
        atlas.scale(*(int(round(axis*ratio)) for axis in atlas.size))
    rgba = np.empty(np.prod(atlas.size)*4, dtype=np.float32)
    atlas.pixels.foreach_get(rgba)
    rgba = rgba.reshape(-1,4)
    luminance = rgba[:,:3] @ np.array([.2126,.7152,.0722], dtype=np.float32)
    reference = max(.003, float(np.percentile(luminance[rgba[:,3]>.55],80)))
    diffuse = luminance.reshape(atlas.size[1],atlas.size[0])
    broad = sum(np.roll(diffuse,px,axis=1) for px in (-6,-3,0,3,6))/5
    strand = np.clip((diffuse-broad)/np.maximum(broad,.012),-.6,.6).reshape(-1)
    tone = np.clip(.135*np.power(np.maximum(.001,luminance/reference),.98)*(1+.44*strand),.001,.50)
    rgba[:,:3] = tone[:,None]*np.array([1.0,.94,.89],dtype=np.float32)
    atlas.pixels.foreach_set(rgba.reshape(-1))
    atlas.update()
    atlas.pack()

    material = bpy.data.materials.new(f'Hair · {name} · layered strand atlas')
    material.use_nodes = True
    material.surface_render_method = 'DITHERED'
    material.use_backface_culling = False
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = next(node for node in nodes if node.type=='BSDF_PRINCIPLED')
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Specular IOR Level'].default_value = .13 if source=='afro01' else .22
    image = nodes.new('ShaderNodeTexImage')
    image.image = atlas
    links.new(image.outputs['Color'],shader.inputs['Base Color'])
    threshold = nodes.new('ShaderNodeMath')
    threshold.operation = 'GREATER_THAN'
    threshold.inputs[1].default_value = alpha
    links.new(image.outputs['Alpha'],threshold.inputs[0])
    links.new(threshold.outputs[0],shader.inputs['Alpha'])
    if (folder/f'{source}_normal.png').exists():
        normal_img = nodes.new('ShaderNodeTexImage')
        normal_img.image = bpy.data.images.load(str(folder/f'{source}_normal.png'))
        normal_img.image.colorspace_settings.name = 'Non-Color'
        normal_img.image.pack()
        normal = nodes.new('ShaderNodeNormalMap')
        normal.inputs['Strength'].default_value = .15
        links.new(normal_img.outputs['Color'],normal.inputs['Color'])
        links.new(normal.outputs['Normal'],shader.inputs['Normal'])
    return material


def create_style(style, native):
    name, label, base, category, asset, alpha, roughness = style
    rest, scale, matrix, deltas = native
    proxy_name = f'hair/{asset}/{asset}'
    source_vertices, faces, uvs = read_obj(PROXIES / f'{proxy_name}.obj')
    correspondence = read_mhclo(proxy_name)
    fitted = fit_proxy(rest,correspondence,scale)
    assert len(source_vertices)==len(fitted), f'{asset} OBJ and MHCLO disagree'
    culled = {'overlapFaces':0,'stippleOverlayFaces':0}
    kept_faces,kept_uvs,seen_faces=[],[],set()
    for face,uvs_at_face in zip(faces,uvs):
        coords = tuple(sorted(source_vertices[index] for index in face))
        if coords in seen_faces:
            culled['overlapFaces']+=1
            continue
        if asset=='afro01' and all(u>.635 and v>.415 for u,v in uvs_at_face):
            culled['stippleOverlayFaces']+=1
            continue
        seen_faces.add(coords)
        kept_faces.append(face)
        kept_uvs.append(uvs_at_face)
    active_indices=sorted(set(index for face in kept_faces for index in face))
    vertex_map={source:index for index,source in enumerate(active_indices)}
    points = fitted[active_indices] @ matrix[:3,:3].T + matrix[:3,3]
    mesh = bpy.data.meshes.new(f'{name} · conformed native hair cards')
    mesh.from_pydata(points,[],[tuple(vertex_map[id_] for id_ in face) for face in kept_faces])
    mesh.update()
    uv = mesh.uv_layers.new(name='Native strand UV')
    for poly,corners in zip(mesh.polygons,kept_uvs):
        poly.use_smooth=True
        for loop,coordinate in zip(poly.loop_indices,corners):
            uv.uv[loop].vector=coordinate
    mesh.materials.append(material_for(asset,name,alpha,roughness))
    mesh.calc_loop_triangles()
    assert all(t.area>1e-12 for t in mesh.loop_triangles), f'Degenerate card triangles: {name}'
    collection=bpy.data.collections.new(f'{name} — {label}')
    bpy.context.scene.collection.children.link(collection)
    obj=bpy.data.objects.new(f'Hair {name}', mesh)
    collection.objects.link(obj)
    obj['source_license']='CC0-1.0'
    obj['source_asset']=f'makehuman_system/{asset}'
    obj['head_mount']='Native World Origin at neutral character in metres'
    shape_keys=[]
    for key,(delta,joint_offset) in deltas.items():
        offset=(fit_proxy(rest+delta,correspondence,scale)-fitted)[active_indices]@matrix[:3,:3].T-joint_offset
        if np.max(np.linalg.norm(offset,axis=1))>.0001:
            add_shape_key(obj,key,offset)
            shape_keys.append(key)
    target=OUTPUT / f'{name}.glb'
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active=obj
    status = bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,
                 export_yup=True,export_cameras=False,export_lights=False,
                 export_animations=False,export_morph=True,export_morph_normal=True)
    if 'FINISHED' not in status:
        raise RuntimeError(f'Could not export {target}')
    raw=target.read_bytes()
    info=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
    material=info['materials'][0]
    assert material['alphaMode']=='MASK', (name, material)
    assert list(info['meshes'][0]['extras']['targetNames'])==shape_keys
    collection.hide_render=True
    collection.hide_viewport=True
    gltf_points = points[:,[0,2,1]]*np.array([1,1,-1])
    return {'id':name,'label':label,'base':base,'category':category,'file':target.name,
            'thumbnail':f'预览/{name}.png','source':asset,'sourceUrl':SOURCE,'license':'CC0-1.0',
            'triangles':len(mesh.loop_triangles),'removedSourceFaces':culled,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),
            'alphaCutoff':material['alphaCutoff'],'morphs':shape_keys,
            'minWorldGltf': gltf_points.min(axis=0).tolist(),
            'maxWorldGltf': gltf_points.max(axis=0).tolist()}


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    references = {base:load_native_reference(base) for base in ('male','female')}
    styles = [create_style(style,references[style[2]]) for style in STYLES]
    bpy.data.collections.get('m-textured — 纹理碎发').hide_viewport=False
    bpy.data.collections.get('m-textured — 纹理碎发').hide_render=False
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT/'发型母本.blend'))
    catalog={'schemaVersion':1,'defaults':{'male':'m-textured','female':'f-straight'},'styles':styles}
    (OUTPUT/'catalog.json').write_text(json.dumps(catalog,ensure_ascii=False,indent=2)+'\n',encoding='utf8')


if __name__=='__main__':
    main()
