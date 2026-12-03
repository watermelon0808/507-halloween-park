"""Stage A R1 Blender pass on the canonical Stage A inspection GLBs only.

Blender scenes must contain either one male or one female Stage A model.
Do not mix the two models in one scene when running these functions.
"""
from collections import defaultdict
from pathlib import Path
import struct
import tempfile
import zlib

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np


HAIR = {'male': 'Hair short01', 'female': 'Hair ponytail01'}
LIP = {'male': (1.5518, -.132, .026), 'female': (1.3622, -.114, .024)}


def _smooth(a, b, value):
    t = min(1, max(0, (value - a) / (b - a)))
    return t * t * (3 - 2 * t)


def _image_pixels(image):
    w, h = image.size[:]
    data = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(data)
    return data.reshape(h, w, 4)


def _shader(material):
    return next(n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def _color_node(material):
    source = _shader(material).inputs['Base Color'].links[0].from_node
    if source.type != 'TEX_IMAGE':
        raise ValueError('This pass expects the direct image material of the Stage A GLB')
    return source


def _islands(mesh, world):
    """Identify physically connected cards across duplicate glTF UV vertices."""
    index = {}
    joins = [index.setdefault(tuple(round(c, 4) for c in p), len(index)) for p in world]
    parent = list(range(len(index)))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for face in mesh.polygons:
        ids = [joins[i] for i in face.vertices]
        for i in ids[1:]:
            parent[root(i)] = root(ids[0])
    islands = defaultdict(list)
    for face in mesh.polygons:
        islands[root(joins[face.vertices[0]])].append(face)
    return sorted(islands.values(), key=len, reverse=True)


def _hair_mask(material, cutoff):
    tree = material.node_tree
    alpha = _shader(material).inputs['Alpha']
    alpha_texture = _color_node(material).outputs['Alpha']
    for link in list(alpha.links):
        tree.links.remove(link)
    threshold = tree.nodes.new('ShaderNodeMath')
    threshold.name = 'Stage A coverage cutoff'
    threshold.operation = 'GREATER_THAN'
    threshold.inputs[1].default_value = cutoff
    tree.links.new(alpha_texture, threshold.inputs[0])
    tree.links.new(threshold.outputs[0], alpha)
    material.surface_render_method = 'DITHERED'


def _visible_samples(group, mesh, world, alpha, threshold):
    h, w = alpha.shape
    uv = mesh.uv_layers.active.data
    samples = []
    for face in group:
        corners = [(world[vi], uv[li].uv) for vi, li in zip(face.vertices, face.loop_indices)]
        count = len(corners)
        choices = [(sum((p for p, _ in corners), Vector()) / count,
                    sum((u for _, u in corners), Vector((0, 0))) / count), *corners]
        for point, tex in choices:
            u, v = tex
            if alpha[min(h-1,max(0, int(v*h))), min(w-1,max(0, int(u*w)))] >= threshold:
                samples.append(point)
    return samples


def apply_hair_finish(sex):
    """Preserve the CC0 atlas. Refine anchored card geometry, opacity and specular response."""
    bpy.context.view_layer.update()
    obj = bpy.data.objects[HAIR[sex]]
    material = obj.data.materials[0]
    mesh = obj.data
    world = [obj.matrix_world @ v.co for v in mesh.vertices]
    islands = _islands(mesh, world)
    base = islands[0 if sex == 'male' else 1]
    skull = BVHTree.FromPolygons(world, [tuple(f.vertices) for f in base])
    inv = obj.matrix_world.inverted()
    moved = 0
    removed_faces = 0
    removed_cards = 0
    if sex == 'male':
        alpha = _image_pixels(_color_node(material).image)[:, :, 3]
        discard = set()
        for group in islands[1:]:
            if len(group) > 28:
                continue
            v_ids = {vertex for f in group for vertex in f.vertices}
            if min(world[i].z for i in v_ids) < 1.685:
                continue
            samples = _visible_samples(group, mesh, world, alpha, .32)
            if not samples:
                continue
            draped = sorted(((point, skull.find_nearest(point)) for point in samples), key=lambda row: row[1][3])
            point, (contact, _, _, near) = draped[0]
            median = draped[len(draped)//2][1][3]
            tip = draped[-1][1][3]
            visible_crown = sum(p.z for p in samples)/len(samples) > 1.709
            # Root corners inside the alpha mask can make a card technically
            # attached while leaving most visible pixels hanging above the cap.
            if near > .0032 or (visible_crown and tip > .0055 and median > .0030):
                discard.update(face.index for face in group)
                removed_cards += 1
            elif near > .00135:
                # Move only the visibly detached root. Maintain taper at the tip.
                delta = (contact - point) * min(.83, (near - .00045) / near)
                length = max((world[i] - point).length for i in v_ids)
                for i in v_ids:
                    factor = 1 - .60 * _smooth(.18, .96, (world[i] - point).length / max(length, .00001))
                    mesh.vertices[i].co = inv @ (world[i] + delta * factor)
                    moved += 1
        if discard:
            bm = bmesh.new()
            bm.from_mesh(mesh)
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index in discard], context='FACES')
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
            bm.to_mesh(mesh)
            bm.free()
            removed_faces = len(discard)
    else:
        # Refinement of existing broad native sweep cards. No spare strand meshes
        # follow separately, and the existing hair tie, scalp and weights stay intact.
        group_ids = set(id(g) for g in islands[:3])
        for group in islands:
            if id(group) in group_ids or len(group) < 36:
                continue
            v_ids = {vertex for p in group for vertex in p.vertices}
            center = sum((world[i] for i in v_ids), Vector()) / len(v_ids)
            extent = max((world[i] - center).length for i in v_ids)
            for i in v_ids:
                point = world[i]
                nearest, _, _, distance = skull.find_nearest(point)
                if not (.00055 < distance < .0065) or point.z < 1.410:
                    continue
                radial = point - nearest
                softness = 1 - _smooth(.45, 1, (point - center).length / extent)
                root = _smooth(.00055,.0013,distance) * (1-_smooth(.0043,.0065,distance))
                amount = -.00062 * softness * root
                if amount > 1e-6:
                    mesh.vertices[i].co = inv @ (point + radial.normalized() * amount)
                    moved += 1
    mesh.update()
    shader = _shader(material)
    shader.inputs['Roughness'].default_value = .74 if sex == 'male' else .66
    shader.inputs['Specular IOR Level'].default_value = .31 if sex == 'male' else .33
    cutoff = .32 if sex == 'male' else .311
    _hair_mask(material, cutoff)
    return {'hairObject': obj.name, 'nativeAtlas': _color_node(material).image.name,
            'movedCardVertices': moved, 'removedRaisedFragments': removed_cards,
            'removedRaisedFaces': removed_faces, 'alphaCutoff': cutoff,
            'rawTriangles': sum(len(p.vertices)-2 for p in mesh.polygons)}


def _png_chunk(name, data):
    return struct.pack('>I', len(data)) + name + data + struct.pack('>I', zlib.crc32(name + data))


def _replace_pixels(image, pixels, name):
    """Pack a byte-format sRGB PNG, preserving the source image outside the UV mask."""
    h, w, _ = pixels.shape
    rgba = np.rint(np.clip(pixels[::-1], 0, 1) * 255).astype(np.uint8)
    # Use a per-row Sub delta so large unchanged regions remain inexpensive.
    sub = rgba.copy()
    sub[:, 1:] -= rgba[:, :-1]
    scanlines = b''.join(b'\x01' + row.tobytes() for row in sub)
    with tempfile.TemporaryDirectory() as scratch:
        path = Path(scratch) / (name + '.png')
        path.write_bytes(b'\x89PNG\r\n\x1a\n' + _png_chunk(b'IHDR', struct.pack('>IIBBBBB', w,h,8,6,0,0,0))
                         + _png_chunk(b'IDAT', zlib.compress(scanlines, 7)) + _png_chunk(b'IEND', b''))
        result = bpy.data.images.load(str(path), check_existing=False)
        result.name = name
        result.colorspace_settings.name = image.colorspace_settings.name
        result.pack()
    return result


def _raster_lip(body, pixels, sex):
    """Project the neutral cheek/lip aperture band to the existing authoring UV map."""
    h, w, _ = pixels.shape
    mask = np.zeros((h, w), dtype=np.float32)
    mesh = body.data
    world = [body.matrix_world @ v.co for v in mesh.vertices]
    uv = mesh.uv_layers.active.data
    z_mid, front_limit, halfwidth = LIP[sex]
    for face in mesh.polygons:
        if len(face.vertices) != 3:
            raise ValueError('Expected the exact triangulated A GLB render candidate')
        points = np.array([world[i] for i in face.vertices])
        if (points[:,2].min() > z_mid+.010 or points[:,2].max() < z_mid-.010 or
           points[:,0].min() > halfwidth or points[:,0].max() < -halfwidth or
           points[:,1].min() > front_limit):
            continue
        mapped = np.array([uv[i].uv for i in face.loop_indices]) * (w, h)
        basis = (mapped[1:] - mapped[0]).T
        if abs(np.linalg.det(basis)) < 1e-5:
            continue
        x0, y0 = np.maximum(0, np.floor(mapped.min(axis=0)).astype(int))
        x1, y1 = np.minimum([w,h], np.ceil(mapped.max(axis=0)).astype(int))
        yy, xx = np.mgrid[y0:y1,x0:x1]
        grid = np.stack((xx+.5, yy+.5),axis=-1)
        uv_local = (grid - mapped[0]) @ np.linalg.inv(basis).T
        bary = np.concatenate((1-uv_local.sum(axis=-1)[...,None],uv_local),axis=-1)
        xyz = bary @ points
        x,y,z = xyz.transpose(2,0,1)
        side = np.clip((halfwidth - np.abs(x)) / .009, 0, 1)
        front = np.clip((front_limit - y) / .010, 0, 1)
        center = z_mid + .0024*(np.abs(x)/halfwidth)**1.4
        close = np.clip((.0079 - np.abs(z-center))/.0042,0,1)
        strength = np.where((bary >= -.002).all(axis=-1), side*front*close, 0)
        at = mask[y0:y1,x0:x1]
        np.maximum(at,strength,out=at)
    return mask


def apply_mouth_finish(sex):
    """Reduce the local lip pigment edge without edits to head vertices or shape keys."""
    bpy.context.view_layer.update()
    body = bpy.data.objects[sex.title() + ' body']
    node = _color_node(body.data.materials[0])
    source = node.image
    pixels = _image_pixels(source)
    mask = _raster_lip(body, pixels, sex)
    red,green,blue = pixels[:, :, 0],pixels[:, :, 1],pixels[:, :, 2]
    warmth = np.clip((red-green - .060)/.17,0,1)
    light = np.clip((red-.175)/.31,0,1)
    correction = mask * warmth * light
    red -= .020 * correction
    green += .009 * correction
    blue += .007 * correction
    changed = int(np.count_nonzero(correction > .07))
    node.image = _replace_pixels(source,pixels,sex + '-stageA-lip-edge')
    return {'bodyObject':body.name,'atlasSource':source.name,'newAtlas':node.image.name,
            'pixelsAboveThreshold':changed,'bounds':list(LIP[sex]),'maxRedChannelDelta':float(correction.max()*.020),
            'meshOrMorphEdits':False}
