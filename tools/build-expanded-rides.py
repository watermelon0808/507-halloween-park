"""Fourteen newly authored mechanical rides, with editable rigs and runtime parts."""
import bpy
import bmesh
import json
import math
import struct
import hashlib
import subprocess
from pathlib import Path
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
import numpy as np

BASE = Path(__file__).resolve().parents[1]
OUT = BASE / 'assets' / 'production' / 'expanded-rides-v1'
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene; scene.unit_settings.system = 'METRIC'
collection = bpy.data.collections.new('ASSET_EXPANDED_RIDES'); scene.collection.children.link(collection)
parts, markers, duplicate_plans = [], [], []
cache = {}
P = lambda p: Vector((p[0], -p[2], p[1]))


def link(obj):
    for c in list(obj.users_collection): c.objects.unlink(obj)
    collection.objects.link(obj)


def empty(name, p=(0, 0, 0), parent=None, seat=False):
    obj = bpy.data.objects.new(name, None); collection.objects.link(obj); obj.location = P(p); obj.parent = parent
    obj.empty_display_type = 'PLAIN_AXES'; obj.empty_display_size = .35 if seat else .8
    if seat: obj['role'] = 'seat_hip_anchor'; markers.append(obj)
    return obj


# Six consistent, exportable PBR materials; images remain embedded and packed.
size = 768
yy, xx = np.mgrid[0:size, 0:size]; u = (xx * 3 / size) % 1; v = (yy * 2 / size) % 1
tile = np.minimum(xx * 3 // size, 2) + (yy * 2 // size) * 3
noise = np.random.default_rng(50741).normal(0, 1, (size, size))
broad = np.sin(u * 13 + np.sin(v * 8)) * np.cos(v * 17 - u * 5)
palette = [('#172126', (.09, .12, .13), .49, .88), ('#6d5032', (.32, .225, .14), .61, .88), ('#57252e', (.22, .055, .075), .70, .04), ('#5b3c24', (.24, .14, .075), .80, 0), ('#777b73', (.40, .42, .38), .88, 0), ('#c1b28c', (.62, .56, .40), .76, .02)]
color_data = np.ones((size, size, 4), np.float32); orm_data = np.ones_like(color_data); height = np.zeros((size, size), np.float32)
for index, (_, rgb, rough, metal) in enumerate(palette):
    mask = tile == index; variation = 1 + broad * .07 + noise * .015
    if index == 3:
        grain = np.sin(u * 230 + np.sin(v * 28) * 2.5) * .06
        seam = np.minimum((u * 5) % 1, 1 - (u * 5) % 1)
        variation += grain - np.exp(-seam * 90) * .32
        height[mask] = (grain * .1 + noise * .004)[mask]
    elif index == 1:
        wear = np.exp(-np.minimum(u, 1 - u) * 35) * .3
        patina = np.clip((broad + np.sin(u * 19) * .6 - .45) * .25, 0, .3)
        variation += wear
        height[mask] = (np.sin(u * 240 + v * 8) * .002 + noise * .003)[mask]
    elif index == 4: height[mask] = (broad * .04 + noise * .012)[mask]
    else: height[mask] = (noise * .004)[mask]
    for channel in range(3):
        values = rgb[channel] * variation
        if index == 1: values = values * (1 - patina) + [.11, .20, .17][channel] * patina
        color_data[:, :, channel][mask] = np.clip(values[mask], 0, 1)
    orm_data[:, :, 1][mask] = np.clip(rough + broad[mask] * .035 + noise[mask] * .009, .15, 1)
    orm_data[:, :, 2][mask] = metal
dy, dx = np.gradient(height)
normals = np.stack([-dx * 8, -dy * 8, np.ones_like(height)], axis=-1); normals /= np.linalg.norm(normals, axis=-1, keepdims=True)
normal_data = np.ones_like(color_data); normal_data[:, :, :3] = normals * .5 + .5


def image(name, data, space):
    img = bpy.data.images.new(name, width=size, height=size, alpha=True); img.colorspace_settings.name = space
    img.pixels.foreach_set(np.clip(data, 0, 1).astype(np.float32).ravel()); img.filepath_raw = str(OUT / (name + '.png')); img.file_format = 'PNG'; img.save(); img.pack(); img.filepath = '//' + name + '.png'
    return img


base_image = image('expanded_basecolor', color_data, 'sRGB'); orm_image = image('expanded_orm', orm_data, 'Non-Color'); normal_image = image('expanded_normal', normal_data, 'Non-Color')
materials = []
for index, name in enumerate(['Expanded_Blackened_Iron', 'Expanded_Dark_Aged_Copper', 'Expanded_Oxblood_Leather_Enamel', 'Expanded_Old_Walnut', 'Expanded_Grey_Limestone', 'Expanded_Worn_Ivory']):
    mat = bpy.data.materials.new(name); mat.use_nodes = True; mat.use_backface_culling = True; mat['atlas_tile'] = index
    nodes, links = mat.node_tree.nodes, mat.node_tree.links; bsdf = nodes.get('Principled BSDF')
    tex = nodes.new('ShaderNodeTexImage'); tex.image = base_image; links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    packed = nodes.new('ShaderNodeTexImage'); packed.image = orm_image; split = nodes.new('ShaderNodeSeparateColor'); links.new(packed.outputs['Color'], split.inputs['Color']); links.new(split.outputs['Green'], bsdf.inputs['Roughness']); links.new(split.outputs['Blue'], bsdf.inputs['Metallic'])
    nt = nodes.new('ShaderNodeTexImage'); nt.image = normal_image; nm = nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = .28; links.new(nt.outputs['Color'], nm.inputs['Color']); links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    materials.append(mat)
iron, copper, wine, wood, stone, ivory = materials


def register(obj, name, mat, parent, smooth=True):
    obj.name = name; link(obj); obj.parent = parent
    obj.data.materials.clear(); obj.data.materials.append(mat)
    for face in obj.data.polygons: face.use_smooth = smooth
    parts.append(obj); return obj


def mesh(name, vertices, faces, mat, parent, bevel=0, smooth=True):
    data = bpy.data.meshes.new(name); data.from_pydata([P(p) for p in vertices], [], faces); data.update()
    obj = bpy.data.objects.new(name, data); collection.objects.link(obj); register(obj, name, mat, parent, smooth)
    if bevel:
        mod = obj.modifiers.new('Carved_chamfer', 'BEVEL'); mod.width = bevel; mod.segments = 2
    return obj


def block(name, p, dims, mat, parent, edge=.025):
    key = ('block', tuple(dims), mat.name, edge)
    if key in cache:
        obj = bpy.data.objects.new(name, cache[key]); collection.objects.link(obj); obj.location = P(p); obj.parent = parent; parts.append(obj); return obj
    bpy.ops.mesh.primitive_cube_add(size=1, location=P(p)); obj = bpy.context.object; obj.scale = (dims[0], dims[2], dims[1]); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    register(obj, name, mat, parent, False)
    if edge:
        mod = obj.modifiers.new('Rounded_cast_edge', 'BEVEL'); mod.width = edge; mod.segments = 2; bpy.context.view_layer.objects.active = obj; bpy.ops.object.modifier_apply(modifier=mod.name)
    cache[key] = obj.data; return obj


def sphere(name, p, scale, mat, parent, segments=12, rings=8):
    key = ('sphere', segments, rings, mat.name)
    if key not in cache:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=1); seed = bpy.context.object; data = seed.data; bpy.data.objects.remove(seed, do_unlink=True); data.materials.append(mat)
        for face in data.polygons: face.use_smooth = True
        cache[key] = data
    obj = bpy.data.objects.new(name, cache[key]); collection.objects.link(obj); obj.location = P(p); obj.scale = (scale[0], scale[2], scale[1]); obj.parent = parent; parts.append(obj); return obj


def beam(name, a, b, radius, mat, parent, sides=10, end_radius=None):
    a, b = P(a), P(b); length = (b - a).length
    key = ('beam', round(length, 5), radius, end_radius, sides, mat.name)
    if key not in cache:
        bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=radius, radius2=end_radius if end_radius is not None else radius, depth=length)
        seed = bpy.context.object; data = seed.data; bpy.data.objects.remove(seed, do_unlink=True); data.materials.append(mat)
        for face in data.polygons: face.use_smooth = True
        cache[key] = data
    obj = bpy.data.objects.new(name, cache[key]); collection.objects.link(obj); obj.parent = parent; obj.location = (a + b) / 2; obj.rotation_euler = (b - a).to_track_quat('Z', 'Y').to_euler(); parts.append(obj); return obj


def tube(name, points, radius, mat, parent, resolution=2, closed=False):
    data = bpy.data.curves.new(name, 'CURVE'); data.dimensions = '3D'; data.resolution_u = resolution; data.bevel_depth = radius; data.bevel_resolution = 1; data.use_fill_caps = True
    spline = data.splines.new('POLY'); spline.points.add(len(points) - 1)
    for vertex, p in zip(spline.points, points): vertex.co = (*P(p), 1)
    spline.use_cyclic_u = closed
    obj = bpy.data.objects.new(name, data); collection.objects.link(obj); obj.parent = parent; obj.data.materials.append(mat); parts.append(obj); return obj


def ring(name, r, y, z, mat, parent, tube_radius=.07, count=96):
    return tube(name, [(math.cos(i / count * math.tau) * r, y + math.sin(i / count * math.tau) * r, z) for i in range(count)], tube_radius, mat, parent, closed=True)


def lathe(name, profile, mat, parent, sides=32):
    vertices, faces = [], []
    for y, r in profile:
        for j in range(sides):
            a = j / sides * math.tau; vertices.append((math.cos(a) * r, y, math.sin(a) * r))
    for row in range(len(profile) - 1):
        for j in range(sides):
            a = row * sides + j; b = row * sides + (j + 1) % sides; faces.append((a, a + sides, b + sides, b))
    return mesh(name, vertices, faces, mat, parent)


def sweep_profile(name, polygon, depth, mat, parent, edge=.035):
    vertices = [(x, y, z) for x in [-depth / 2, depth / 2] for z, y in polygon]; n = len(polygon)
    faces = [tuple(range(n - 1, -1, -1)), tuple(range(n, n * 2))]
    for j in range(n): faces.append((j, (j + 1) % n, (j + 1) % n + n, j + n))
    return mesh(name, vertices, faces, mat, parent, edge)


def catmull(points, t, closed=False):
    count = len(points); t = (t % 1) * count if closed else min(.999999, max(0, t)) * (count - 1); i = int(t); f = t - i
    def p(index): return Vector(points[index % count] if closed else points[min(count - 1, max(0, index))])
    a, b, c, d = p(i - 1), p(i), p(i + 1), p(i + 2)
    return .5 * ((2 * b) + (-a + c) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (-a + 3 * b - 3 * c + d) * f * f * f)


def curved(name, points, radius, mat, parent, samples=36, closed=False):
    return tube(name, [catmull(points, i / (samples if closed else samples - 1), closed) for i in range(samples)], radius, mat, parent, closed=closed)


def platform(name, parent, radius, top=.25):
    return lathe(name, [(0, 0), (0, radius - .16), (.08, radius), (top - .08, radius), (top, radius - .12), (top, 0)], stone, parent, 72)


def fence_segment(name, a, b, parent, height=1, base=0, gate=False):
    a, b = Vector(a), Vector(b); length = (b - a).length
    steps = max(1, math.ceil(length / 1.1))
    for j in range(steps + 1):
        p = a.lerp(b, j / steps); beam(name + '_post', (p.x, base, p.y), (p.x, base + height, p.y), .037, iron, parent, 8)
        sphere(name + '_copper_finial', (p.x, base + height + .035, p.y), (.058, .068, .058), copper, parent, 8, 5)
    for y in [base + .28, base + height - .12]: beam(name + '_rail', (a.x, y, a.y), (b.x, y, b.y), .025, iron, parent, 8)

# Geometry below is authored in Blender. Game coordinates only locate the
# assemblies and their existing mechanical/seat pivots; no JS mesh is imported.
runtime_parts, seats_manifest, copies = [], [], []
subprocess.run(['node', str(BASE / 'tools/expanded-ride-paths.mjs')], check=True)
path_contract = json.loads((OUT / 'path-contract.json').read_text(encoding='utf-8'))['paths']
glow = bpy.data.materials.new('Expanded_Controlled_Amber'); glow.use_nodes = True; glow.use_backface_culling = True
g = glow.node_tree.nodes.get('Principled BSDF'); g.inputs['Base Color'].default_value = (.35, .16, .035, 1)
g.inputs['Roughness'].default_value = .45; g.inputs['Emission Color'].default_value = (1, .38, .08, 1); g.inputs['Emission Strength'].default_value = 1.7


def part(key, position=(0, 0, 0), parent=None):
    obj = empty('expanded-' + key, position, parent); obj['runtime_key'] = key; runtime_parts.append(obj); return obj


def copy_later(source, name, position, parent=None, yaw=0):
    copies.append((source, name, position, parent, yaw))


def horizontal_ring(name, radius, y, mat, parent, thickness=.045, count=64, x=0, z=0):
    return tube(name, [(x + math.cos(a / count * math.tau) * radius, y, z + math.sin(a / count * math.tau) * radius) for a in range(count)], thickness, mat, parent, closed=True)


def chair(parent, position, yaw=0, id=None, index=0, width=.7):
    anchor = empty('authored-seat-' + (id or 'detail') + '-' + str(index), position, parent); anchor.rotation_euler.z = yaw
    if id: seats_manifest.append({'ride': id, 'index': index, 'part': parent['runtime_key'], 'hip': list(position), 'yaw': yaw, 'eyeAboveHip': .66})
    block('Upholstered_individual_cushion', (0, -.085, 0), (width, .17, .66), wine, anchor, .065)
    profile = [(-.34, -.16), (-.39, .16), (-.36, .43), (-.27, .53), (.27, .53), (.36, .43), (.39, .16), (.34, -.16)]
    back = sweep_profile('Curved_cast_seat_back', profile, .10, iron, anchor, .025)
    # sweep profile lies in YZ; turn it across the seat, keeping forward -Z open.
    back.rotation_euler.z = math.pi / 2; back.location = P((0, .05, .32))
    block('Padded_high_back', (0, .22, .33), (width * .89, .58, .14), wine, anchor, .055)
    for side in [-1, 1]:
        curved('Cast_armrest_scroll', [(side * (width / 2 + .035), -.12, .22), (side * (width / 2 + .035), .24, .15), (side * (width / 2 + .035), .27, -.25), (side * (width / 2 + .035), .13, -.4)], .032, copper, anchor, 16)
        beam('Restraint_hinge', (side * .33, .06, -.27), (side * .33, .31, -.34), .036, iron, anchor, 8)
        sphere('Restraint_rivet', (side * .35, .08, -.27), (.045, .045, .045), copper, anchor, 8, 5)
    curved('Lap_safety_bar', [(-.34, .31, -.34), (-.25, .34, -.39), (.25, .34, -.39), (.34, .31, -.34)], .038, copper, anchor, 16)
    block('Footrest_tread', (0, -.46, -.43), (width * .8, .07, .25), iron, anchor, .02)
    return anchor


def radial_chairs(parent, id, count, radius, hip):
    for i in range(count):
        a = i / count * math.tau; x, z = math.cos(a) * radius, math.sin(a) * radius
        chair(parent, (x, hip, z), math.atan2(-x, -z), id, i)


def rim_deck(parent, radius, y=0, mat=wood):
    lathe('Chamfered_mechanical_deck', [(y - .17, 0), (y - .17, radius - .16), (y - .1, radius), (y + .09, radius), (y + .16, radius - .12), (y + .16, 0)], mat, parent, 64)
    for r in [radius - .09, radius - .26]: horizontal_ring('Rolled_deck_binding', r, y + .17, copper, parent, .035)
    for i in range(16):
        a = i / 16 * math.tau
        sphere('Deck_binding_rivet', (math.cos(a) * (radius - .15), y + .2, math.sin(a) * (radius - .15)), (.045, .025, .045), copper, parent, 8, 5)


def foundation(id, x, z, radius):
    parent = part(id + '-static', (x, 0, z)); platform('Moulded_stone_foundation', parent, radius, .24)
    for i in range(24):
        a, b = i / 24 * math.tau, (i + .8) / 24 * math.tau
        if math.sin(a) > .82: continue
        points = [(math.cos(v) * (radius - .18), .95, math.sin(v) * (radius - .18)) for v in [a, (a + b) / 2, b]]
        tube('Curved_entrance_guardrail', points, .027, iron, parent)
        for v in [a, b]:
            beam('Guardrail_post', (math.cos(v) * (radius - .18), .22, math.sin(v) * (radius - .18)), (math.cos(v) * (radius - .18), 1.02, math.sin(v) * (radius - .18)), .033, iron, parent, 8)
            sphere('Guardrail_bronze_finial', (math.cos(v) * (radius - .18), 1.045, math.sin(v) * (radius - .18)), (.052, .075, .052), copper, parent, 8, 5)
    for sx in [-2.2, 2.2]:
        block('Queue_gate_stone_post', (sx, .54, radius - .15), (.5, .95, .5), stone, parent, .055)
        lathe('Queue_gate_bronze_cap', [(0, 0), (0, .3), (.12, .3), (.23, .15), (.3, 0)], copper, parent, 16).location = P((sx, 1.02, radius - .15))
    for i in range(2): block('Entrance_shallow_step', (0, .055 + i * .09, radius + .8 - i * .45), (3.6, .11, .5), stone, parent, .025)
    return parent


def hydraulic_tower(parent, top, radius=1.5):
    for side in [-1, 1]:
        for depth in [-1, 1]:
            x, z = side * radius, depth * radius
            block('Tower_bolted_base', (x, .25, z), (.85, .5, .85), stone, parent, .07)
            beam('Tapered_structural_column', (x, .45, z), (x, top - .35, z), .145, iron, parent, 12, .11)
            for y in [.55, top - .5]: horizontal_ring('Column_cast_collar', .21, y, copper, parent, .04, 16, x, z)
    for y in range(2, int(top) - 2, 3):
        for side in [-1, 1]:
            beam('Diagonal_tower_lattice', (-radius, y, side * radius), (radius, y + 2.6, side * radius), .045, copper, parent, 8)
            beam('Diagonal_tower_lattice', (side * radius, y, radius), (side * radius, y + 2.6, -radius), .045, iron, parent, 8)
            beam('Tower_horizontal_brace', (-radius, y, side * radius), (radius, y, side * radius), .055, iron, parent, 8)
    lathe('Crown_casting', [(top - .4, 0), (top - .4, radius + .35), (top - .22, radius + .55), (top + .1, radius + .42), (top + .5, .25), (top + 1, 0)], copper, parent, 40)
    sphere('Crown_small_amber_lens', (0, top + .43, 0), (.2, .28, .2), glow, parent)


# 1. Three-drop carriage: an open, mechanically guided octagonal ring.
drop_static = foundation('drop', 88, -18, 8.7); hydraulic_tower(drop_static, 30.6, 1.6)
drop = part('drop-carriage', (88, .86, -18)); rim_deck(drop, 3.95, -.04, iron); radial_chairs(drop, 'drop', 8, 3.35, .6)
for i in range(8):
    a = i / 8 * math.tau
    beam('Carriage_radial_load_beam', (math.cos(a) * 1.7, -.12, math.sin(a) * 1.7), (math.cos(a) * 3.55, -.12, math.sin(a) * 3.55), .09, copper, drop, 10)
for side in [-1, 1]:
    for depth in [-1, 1]:
        block('Guide_roller_housing', (side * 1.68, .33, depth * 1.68), (.32, .9, .32), copper, drop, .05)
        for y in [.08, .59]: sphere('Nylon_guide_roller', (side * 1.77, y, depth * 1.77), (.16, .16, .12), iron, drop)

# 2. Suspended swing chairs: scalloped canopy, drum drive and real hanging links.
chairs_static = foundation('chairs', 88, 24, 10.4)
lathe('Fluted_flychair_mast', [(0, 0), (0, 1.25), (.3, 1.35), (.65, .95), (11.8, .75), (12.3, 1.0), (12.5, 0)], iron, chairs_static, 40)
for i in range(12):
    a=i/12*math.tau; beam('Mast_flute', (math.cos(a)*.8, .8, math.sin(a)*.8), (math.cos(a)*.8, 11.6, math.sin(a)*.8), .035, copper, chairs_static, 8)
rotor = part('chairs-rotor', (88, 5.35, 24)); rim_deck(rotor, 6.7, .03, wine)
lathe('Flychair_curved_canopy', [(0, 0), (0, 6.65), (.3, 6.52), (.65, 5.8), (1.2, 4.1), (1.72, 1.7), (2.05, .5), (2.25, 0)], wine, rotor, 64)
for i in range(24):
    a=i/24*math.tau; curved('Canopy_rolled_seam', [(math.cos(a)*r,y,math.sin(a)*r) for y,r in[(.2,6.6),(.65,5.8),(1.2,4.1),(1.72,1.7)]],.026,copper,rotor,16)
    sphere('Flychair_eave_lamp',(math.cos(a)*6.45,.12,math.sin(a)*6.45),(.065,.09,.065),glow,rotor)
swing = part('chairs-swing', (5.55, 0, 0), rotor)
chair(swing, (0, -3.85, 0), id='chairs', index=0)
for xx in [-.34,.34]:
    beam('Suspension_steel_chain_core', (xx, -.05, .12), (xx,-4.3,.12), .018, iron, swing, 8)
    for j in range(18):
        chainlink = horizontal_ring('Individual_chain_link', .047, 0, copper, swing, .012, 8)
        chainlink.location=P((xx,-.1-j*.235,.12));chainlink.scale.y=2;chainlink.rotation_euler.x=math.pi/2
        if j%2: chainlink.rotation_euler.z=math.pi/2
for i in range(1,8):
    a=i/8*math.tau; copy_later(swing,'chairs-swing-'+str(i),(math.cos(a)*5.55,0,math.sin(a)*5.55),rotor,-a)

# 3. Double-seat teacups: hollow ceramic shell, foot ring and genuine swept handle.
cups_static = foundation('cups', -87, 24, 9.2)
turntable = part('cups-turntable', (-87,.48,24)); rim_deck(turntable, 8.25, -.1, wood)
lathe('Turntable_center_motor', [(0,0),(0,1.2),(.3,1.3),(.5,1),(1.1,.85),(1.3,1.1),(1.45,.9),(1.52,0)], iron, turntable,32)
for i in range(18):
    a=i/18*math.tau; block('Turntable_drive_gear_tooth',(math.cos(a)*1.26,.27,math.sin(a)*1.26),(.17,.18,.16),copper,turntable,.015).rotation_euler.z=-a
cup = part('cups-cup', (4.65,0,0), turntable)
lathe('Hollow_turned_teacup', [(0,0),(0,1.3),(.11,1.58),(.23,1.38),(.3,1.31),(.95,1.56),(1.15,1.63),(1.21,1.59),(1.16,1.52),(.94,1.46),(.31,1.21),(.23,1.15),(.23,0)], wine,cup,56)
horizontal_ring('Teacup_rolled_lip',1.58,1.185,copper,cup,.038)
curved('Teacup_true_handle', [(1.48,.35,0),(2.1,.4,0),(2.28,.8,0),(2.02,1.05,0),(1.6,1.08,0)],.085,copper,cup,32)
for side in [-1,1]: chair(cup,(side*.67,.6,0),side*math.pi/2,'cups',0 if side<0 else 1)
for i in range(1,3):
    a=i/3*math.tau;copy_later(cup,'cups-cup-'+str(i),(math.cos(a)*4.65,0,math.sin(a)*4.65),turntable)

# 4. Rising lunar saucer: ribbed lenticular shell and an exposed hydraulic plinth.
saucer_static=foundation('saucer',-89,-17,10.3)
lathe('Saucer_telescopic_pedestal',[(0,0),(0,2.4),(.35,2.4),(.55,1.7),(1.1,1.55),(2.65,1.2),(2.9,1.35),(3.3,.95),(3.4,0)],iron,saucer_static,40)
for i in range(8):
    a=i/8*math.tau;beam('Hydraulic_body_cylinder',(math.cos(a)*1.6,.5,math.sin(a)*1.6),(math.cos(a)*.95,3.1,math.sin(a)*.95),.12,copper,saucer_static,12)
saucer=part('saucer-body',(-89,1.72,-17));lathe('Ribbed_lenticular_saucer',[(-.45,0),(-.45,2),(-.35,4.8),(-.1,6.3),(.1,6.5),(.32,5.8),(.45,3),(.53,0)],iron,saucer,64)
for r,y in[(6.3,.16),(5.7,.34),(3,.48)]:horizontal_ring('Saucer_seam',r,y,copper,saucer,.045)
lathe('Central_engine_cowl',[(.42,0),(.42,1.7),(.7,1.72),(1.4,1.35),(1.9,.55),(2.02,0)],wine,saucer,40)
radial_chairs(saucer,'saucer',8,4.55,.72)
for i in range(24):
    a=i/24*math.tau;beam('Saucer_radial_fin',(math.cos(a)*2.0,.44,math.sin(a)*2.0),(math.cos(a)*6.25,.18,math.sin(a)*6.25),.035,copper,saucer,8)
    sphere('Saucer_small_port_lens',(math.cos(a)*6.4,.1,math.sin(a)*6.4),(.075,.075,.075),glow,saucer)

# 5. Timber railway: locomotive boiler, leaf springs, open-window carriages.
train_static=part('train-static',(-25,0,-89)); rx,rz=16.3,12.4
for offset in [-1.05,1.05]:
    tube('Railway_rolled_rail',[(math.cos(i/160*math.tau)*(rx+offset),.16,math.sin(i/160*math.tau)*(rz+offset))for i in range(160)],.065,iron,train_static,closed=True)
for i in range(48):
    a=i/48*math.tau;block('Railway_chamfered_sleeper',(math.cos(a)*rx,.07,math.sin(a)*rz),(2.6,.13,.28),wood,train_static,.025).rotation_euler.z=-a
block('Railway_platform_timber',(1,.16,rz+1.5),(9,.32,3.2),wood,train_static,.08)
for xx in [-3.4,4.5]:
    beam('Station_canopy_post',(xx,.3,rz+2.5),(xx,3.2,rz+2.5),.09,iron,train_static,12)
    curved('Station_canopy_bracket',[(xx,2.2,rz+2.5),(xx,2.95,rz+1.9),(xx,3.1,rz+1)],.055,copper,train_static,20)
block('Station_canopy_roof',(.5,3.25,rz+1.5),(9.6,.17,3.8),wine,train_static,.06)

def coach_model(parent, engine=False):
    block('Coach_bolted_chassis',(0,.23,0),(2.25,.3,3.5),iron,parent,.075)
    block('Coach_timber_floor',(0,.48,0),(2.2,.18,3.4),wood,parent,.045)
    for side in [-1,1]:
        block('Coach_lower_side_panel',(side*1.08,.68,0),(.12,.35,3.3),wine,parent,.05)
        for zz in [-1.12,1.12]:
            wheel=beam('Railway_flanged_wheel',(side*.99,-.04,zz),(side*1.21,-.04,zz),.34,iron,parent,20)
            beam('Railway_polished_axle',(-1.12,-.04,zz),(1.12,-.04,zz),.07,copper,parent,10)
            curved('Suspension_leaf_spring',[(side*.96,.16,zz-.32),(side*.96,.09,zz),(side*.96,.16,zz+.32)],.03,copper,parent,16)
    for i in range(2):chair(parent,(-.53 if i==0 else .53,.78,.45),id='train',index=i)
    if engine:
        boiler=lathe('Locomotive_riveted_boiler',[(-.5,0),(-.5,.45),(-.4,.54),(.4,.54),(.55,.42),(.58,0)],iron,parent,32);boiler.rotation_euler.x=math.pi/2;boiler.location=P((0,.85,-1.1));boiler.scale.x=.75;boiler.scale.y=.65
        for z0 in [-1.45,-1.04,-.7]: tube('Boiler_copper_band',[(math.cos(a/40*math.tau)*.55*.75,.85+math.sin(a/40*math.tau)*.55*.65,z0)for a in range(40)],.025,copper,parent,closed=True)
        lathe('Flared_locomotive_stack',[(1.1,0),(1.1,.153),(1.26,.1275),(1.313,.2125),(1.343,.2125),(1.343,0)],copper,parent,24).location=P((0,0,-1.38))
        sphere('Locomotive_headlight',(0,1.02,-1.73),(.18,.18,.055),glow,parent)
    else:
        for xx in [-1,1]:
            for zz in [-1.25,1.25]:beam('Coach_open_window_post',(xx,.6,zz),(xx,2.25,zz),.045,copper,parent,10)
        # Curved roof, not a flat box; the open sides preserve seated sight lines.
        vertices=[(x,2.18+.24*(1-(x/1.2)**2),z)for z in[-1.6,1.6]for x in[-1.2,-.8,-.4,0,.4,.8,1.2]]
        roof=mesh('Coach_barrel_vault_roof',vertices,[(i,i+1,i+8,i+7)for i in range(6)],wine,parent)
        roof.modifiers.new('Coach_roof_thickness','SOLIDIFY').thickness=.08
    beam('Coach_coupling', (0,.2,1.65),(0,.2,2),.055,copper,parent,10)

train_engine=part('train-engine',(-25,.38,-76.6));train_engine.rotation_euler.z=math.pi/2;coach_model(train_engine,True)
train_coach=part('train-coach',(-25,.38,-76.6));train_coach.rotation_euler.z=math.pi/2;coach_model(train_coach)
# Park the sample coaches around the true loop; runtime clones use the live frames.
train_coach.location=P((-25+math.cos((.25-.052)*math.tau)*rx,.38,-89+math.sin((.25-.052)*math.tau)*rz));train_coach.rotation_euler.z=math.atan2(rx*math.sin((.25-.052)*math.tau),-rz*math.cos((.25-.052)*math.tau))
copy_later(train_coach,'train-coach-2',(-25+math.cos((.25-.104)*math.tau)*rx,.38,-89+math.sin((.25-.104)*math.tau)*rz),None,math.atan2(rx*math.sin((.25-.104)*math.tau),-rz*math.cos((.25-.104)*math.tau)))

# 6. Flume boat with a carved gunwale, recessed seats and a real channel wall.
raft_static=part('raft-static',(24,0,-91))
raft_points=[(0,.36,12),(10,1.1,9),(14,4.4,1),(10,5.3,-8),(0,2.65,-12),(-9,1.05,-8),(-13,.38,0),(-9,.34,9)]
course=[Vector(p0) for p0 in path_contract['raft']]
for sign in[-1,1]:
    edge=[]
    for i,p0 in enumerate(course):
        tangent=(course[(i+1)%240]-course[(i-1)%240]).normalized();side=Vector((tangent.z,0,-tangent.x)).normalized()*sign*1.88
        edge.append(p0+side+Vector((0,.2,0)))
        if i%16==0 and p0.y>.7:beam('Flume_buttressed_support',(p0.x,0,p0.z),(p0.x,p0.y-.12,p0.z),.19,stone,raft_static,12)
    tube('Thick_flume_rolled_edge',edge,.13,copper,raft_static,closed=True)
    wall=mesh('Continuous_flume_side_wall',[(v.x,v.y+dy,v.z)for v in edge for dy in[-.65,0]],[(i*2,i*2+1,((i+1)%240)*2+1,((i+1)%240)*2)for i in range(240)],iron,raft_static)
    wall.modifiers.new('Channel_wall_thickness','SOLIDIFY').thickness=.08
watermat=bpy.data.materials.new('Expanded_Flume_Water');watermat.use_nodes=True;watermat.use_backface_culling=False
waterbs=watermat.node_tree.nodes.get('Principled BSDF');waterbs.inputs['Base Color'].default_value=(.045,.19,.23,1);waterbs.inputs['Roughness'].default_value=.23;waterbs.inputs['Metallic'].default_value=.25
water_vertices=[]
for i,p0 in enumerate(course):
    tangent=(course[(i+1)%240]-course[(i-1)%240]).normalized();side=Vector((tangent.z,0,-tangent.x)).normalized()*1.8
    for v0 in[p0-side,p0+side]:water_vertices.append(tuple(v0))
mesh('Authored_flume_water_bed',water_vertices,[(i*2,((i+1)%240)*2,((i+1)%240)*2+1,i*2+1)for i in range(240)],watermat,raft_static)
block('Flume_boarding_dock',(0,.13,13.5),(8,.26,3.2),wood,raft_static,.06)
raft=part('raft-boat',(24,.49,-79));lathe('Raft_moulded_hull',[(-.1,0),(-.1,.9),(0,1.15),(.18,1.38),(.4,1.42),(.55,1.3),(.48,1.19),(.18,.98),(.16,0)],wood,raft,48)
horizontal_ring('Raft_rolled_bumper',1.37,.4,iron,raft,.11);horizontal_ring('Raft_brass_gunwale',1.3,.54,copper,raft,.032)
for i in range(4):chair(raft,(.47 if i%2 else -.47,.66,-.41 if i<2 else .42),id='raft',index=i,width=.62)

# 7. Pendulum: riveted A-frames, an articulated spar and a spinning open gondola.
pend_static=foundation('pendulum',-81,-144,13.8)
for depth in[-2.2,2.2]:
    for side in[-1,1]:
        block('Pendulum_anchor_pier',(side*8,.35,depth),(1.5,.7,1.6),stone,pend_static,.08)
        beam('Pendulum_tapered_A_frame',(side*8,.6,depth),(0,15.4,depth),.32,iron,pend_static,16,.22)
        beam('Pendulum_outboard_flange',(side*8+.3,.6,depth),(side*.3,15.4,depth),.045,copper,pend_static,8)
        for y in[3,6,9,12]:
            xx=side*8*(1-y/15.4);block('Pendulum_column_band',(xx,y,depth),(.57,.13,.58),copper,pend_static,.025)
    beam('Pendulum_A_crossbeam',(-5.4,5,depth),(5.4,5,depth),.12,iron,pend_static,12)
beam('Pendulum_drive_axle',(0,15.4,-2.85),(0,15.4,2.85),.44,copper,pend_static,24)
for depth in[-2.5,2.5]:sphere('Pendulum_cast_bearing',(0,15.4,depth),(.72,.72,.32),iron,pend_static,20,12)
pend=part('pendulum-arm',(-81,15.4,-144))
for zz in[-.27,.27]:beam('Pendulum_box_spar',(0,0,zz),(0,-12.3,zz),.23,iron,pend,12,.16)
for y in[-1,-3,-5,-7,-9,-11]:
    block('Pendulum_spar_crosspiece',(0,y,0),(.66,.15,.85),copper,pend,.03)
    for side in[-1,1]:beam('Pendulum_spar_lattice',(side*.23,y,.22),(-side*.23,y-1.8,-.22),.04,copper,pend,8)
disc=part('pendulum-disc',(0,-12.3,0),pend);rim_deck(disc,3.0,0,iron);radial_chairs(disc,'pendulum',8,2.2,.6)
lathe('Pendulum_axial_drive',[(0,0),(0,.75),(.4,.8),(.7,.55),(1.1,.4),(1.2,0)],copper,disc,32)
for i in range(24):
    a=i/24*math.tau;sphere('Pendulum_small_rim_lens',(math.cos(a)*2.92,.14,math.sin(a)*2.92),(.055,.07,.055),glow,disc)

# 8. The magic carpet is a thick, curled woven platform, with restrained tassels.
carpet_static=foundation('carpet',-28,-144,11.5)
for sx in[-7,7]:
    for zz in[-5,5]:
        block('Carpet_carved_obelisk_base',(sx,.25,zz),(1.1,.5,1.1),stone,carpet_static,.07)
        lathe('Carpet_tapered_obelisk',[(.4,0),(.4,.42),(.9,.38),(6.9,.23),(7.3,.34),(7.5,.18),(8,0)],iron,carpet_static,8).location=P((sx,0,zz))
        sphere('Carpet_obelisk_amber_lens',(sx,7.5,zz),(.13,.2,.13),glow,carpet_static)
carpet=part('carpet-body',(-28,.8,-144))
vertices=[(x,-.02+.25*(abs(x)/4.1)**5+.11*(abs(z)/2.2)**5,z)for z in[-2.2,-1.65,-1.1,-.55,0,.55,1.1,1.65,2.2]for x in[-4.1,-3.3,-2.5,-1.7,-.85,0,.85,1.7,2.5,3.3,4.1]]
fabric=mesh('Curled_thick_woven_carpet',vertices,[(j*11+i,j*11+i+1,(j+1)*11+i+1,(j+1)*11+i)for j in range(8)for i in range(10)],wine,carpet)
fabric.modifiers.new('Woven_platform_thickness','SOLIDIFY').thickness=.17
for side in[-1,1]:
    curved('Carpet_braided_border',[(x,.12+.25*(abs(x)/4.1)**5,side*2.15)for x in[-4.1,-3,-2,-1,0,1,2,3,4.1]],.045,copper,carpet,40)
    for j in range(15):
        z=-2+j*4/14;curved('Individual_end_tassel',[(side*4,.22,z),(side*4.3,.11,z),(side*4.4,-.16,z+.03)],.018,wood,carpet,10)
for i in range(8):chair(carpet,((i%4-1.5)*1.55,.65,-.8 if i<4 else .8),id='carpet',index=i)
for x in[-3.2,-2.4,-1.6,-.8,0,.8,1.6,2.4,3.2]:
    tube('Carpet_woven_diamond',[(x-.25,.12,0),(x,.12,-.35),(x+.25,.12,0),(x,.12,.35)],.025,copper,carpet,closed=True)

# 9. The octopus has sculpted tentacles, suction cups and open shell gondolas.
oct_static=foundation('octopus',28,-144,12)
lathe('Octopus_motor_plinth',[(0,0),(0,2.1),(.4,2.3),(1.0,1.8),(1.8,1.5),(2.0,0)],iron,oct_static,40)
hub=part('octopus-hub',(28,2,-144))
sphere('Octopus_pear_head',(0,2.65,0),(2.5,3.05,2.2),wine,hub,32,20)
for side in[-1,1]:
    sphere('Octopus_bronze_eye_collar',(side*.95,3.15,-1.98),(.6,.6,.26),copper,hub,20,12)
    sphere('Octopus_ivory_eye',(side*.95,3.15,-2.18),(.43,.45,.19),ivory,hub,20,12)
    sphere('Octopus_inset_dark_pupil',(side*.95,3.15,-2.35),(.19,.25,.04),iron,hub)
    curved('Octopus_carved_brow',[(side*.45,3.62,-2),(side*.95,3.75,-2.08),(side*1.48,3.49,-1.9)],.085,copper,hub,22)
lathe('Octopus_drive_collar',[(0,0),(0,2.45),(.2,2.5),(.4,2.2),(.7,2),(1,0)],iron,hub,48)
oct_arm=part('octopus-arm',(0,0,0),hub);oct_arm.rotation_euler.y=-.2
curved('Sculpted_sinuous_tentacle',[(0,0,0),(1.8,.38,.24),(3.5,.7,.12),(5.2,.56,-.2),(6.7,.2,-.12),(8.2,0,0)],.28,wine,oct_arm,40)
curved('Tentacle_dorsal_ridge',[(0,.22,0),(2,.61,.24),(4,.9,.05),(6,.5,-.2),(8.2,.2,0)],.055,copper,oct_arm,32)
for j in range(12):
    x=.9+j*.57;sphere('Tentacle_cupped_sucker',(x,-.15+math.sin(j/11*math.pi)*.45,.06),(.12,.07,.13),ivory,oct_arm,10,6)
oct_cabin=part('octopus-cabin',(8.2,-.2,0),oct_arm);oct_cabin.rotation_euler.y=.2
lathe('Scalloped_shell_pod',[(-.2,0),(-.2,.68),(0,.96),(.28,1.08),(.48,.98),(.53,.9),(.3,.83),(.12,0)],wine,oct_cabin,40)
horizontal_ring('Shell_pod_bronze_lip',.99,.47,copper,oct_cabin,.043);chair(oct_cabin,(0,.58,0),id='octopus',index=0)
for i in range(1,8):
    spoke=empty('Octopus_radial_pivot_'+str(i),(0,0,0),hub);spoke.rotation_euler.z=i/8*math.tau
    copy_later(oct_arm,'octopus-arm-'+str(i),(0,0,0),spoke)

# 10. Open-cockpit ghost jets with shaped wings, tailplane and hydraulic booms.
jets_static=foundation('jets',81,-144,13)
lathe('Jet_round_drive_housing',[(0,0),(0,2.3),(.3,2.4),(.8,2),(3.8,1.2),(4.2,1.5),(4.6,1),(5.1,0)],iron,jets_static,48)
for i in range(16):
    a=i/16*math.tau;beam('Jet_drive_fin',(math.cos(a)*1.9,.8,math.sin(a)*1.9),(math.cos(a)*1.2,3.9,math.sin(a)*1.2),.045,copper,jets_static,8)
jet=part('jets-plane',(90.4,1.5,-144));jet.rotation_euler.z=math.pi
# A rounded, tapering open fuselage leaves the occupied cockpit unfilled.
profile=[(-1.8,.1,.12),(-1.5,.46,.31),(-.8,.57,.43),(0,.59,.4),(.6,.46,.36),(1.3,.22,.24),(1.65,.07,.09)]
vertices=[]
for zz,rx0,ry0 in profile:
    for j in range(12):
        a=j/12*math.tau;vertices.append((math.cos(a)*rx0,math.sin(a)*ry0-.04,zz))
mesh('Lofted_jet_fuselage',vertices,[(r*12+j,r*12+(j+1)%12,(r+1)*12+(j+1)%12,(r+1)*12+j)for r in range(len(profile)-1)for j in range(12)],wine,jet,.02)
wing_vertices=[(-2.1,-.02,.5),(-1.9,.02,-.35),(-.45,.08,-.62),(.45,.08,-.62),(1.9,.02,-.35),(2.1,-.02,.5),(.45,.08,.4),(-.45,.08,.4)]
wing=mesh('Swept_airfoil_wing',wing_vertices,[tuple(range(8))],ivory,jet,.035);wing.modifiers.new('Airfoil_skin_thickness','SOLIDIFY').thickness=.09
for side in[-1,1]:
    curved('Wing_embossed_edge',[(side*.48,.1,-.59),(side*1.9,.05,-.32),(side*2.08,.02,.48)],.025,copper,jet,20)
    beam('Landing_strut',(side*.42,-.2,.5),(side*.55,-.52,.55),.035,iron,jet,8)
    sphere('Landing_wheel',(side*.55,-.53,.55),(.13,.13,.09),iron,jet)
tail=mesh('Swept_vertical_tail',[(-.055,.1,1.2),(-.055,.92,1.3),(-.055,.38,1.7),(.055,.1,1.2),(.055,.92,1.3),(.055,.38,1.7)],[(0,1,2),(5,4,3),(0,3,4,1),(1,4,5,2),(2,5,3,0)],copper,jet,.02)
block('Tail_horizontal_stabilizer',(0,.27,1.25),(1.45,.09,.6),wine,jet,.04)
curved('Cockpit_roll_frame',[(-.47,.35,-.45),(-.42,.85,-.55),(0,.98,-.6),(.42,.85,-.55),(.47,.35,-.45)],.03,copper,jet,28)
chair(jet,(0,.6,.2),id='jets',index=0);sphere('Jet_nose_lamp',(0,0,-1.82),(.09,.09,.04),glow,jet)
rod=part('jets-rod',(81,2.6,-144));beam('Telescopic_jet_linkage',(0,-.5,0),(0,.5,0),.09,iron,rod,12)
for yy in[-.49,.25,.46]:horizontal_ring('Linkage_piston_collar',.12,yy,copper,rod,.025,16)
for i in range(1,8):
    a=i/8*math.tau;copy_later(jet,'jets-plane-'+str(i),(81+9.4*math.cos(a),1.5,-144+9.4*math.sin(a)),None,math.pi-a)

# 11. Observation tower has a real mast, guide rings and a window-frame crown.
tower_static=foundation('tower',-81,-196,10.5)
hydraulic_tower(tower_static,29,1.15)
for y in[5,10,15,20,25]:
    horizontal_ring('Tower_mast_service_collar',1.5,y,copper,tower_static,.07)
    for xx in[-.7,.7]:beam('Tower_rear_access_ladder',(xx,y-1.7,1.35),(xx,y+1.7,1.35),.025,iron,tower_static,8)
    for j in range(6):beam('Tower_ladder_rung',(-.7,y-1.5+j*.55,1.35),(.7,y-1.5+j*.55,1.35),.02,copper,tower_static,8)
tower=part('tower-cabin',(-81,.8,-196));rim_deck(tower,5.1,0,wood);radial_chairs(tower,'tower',8,3.8,.6)
for i in range(8):
    a=(i+.5)/8*math.tau
    beam('Observation_canopy_frame',(math.cos(a)*4.9,.1,math.sin(a)*4.9),(math.cos(a)*4.9,2.7,math.sin(a)*4.9),.045,iron,tower,10)
    beam('Observation_crown_rib',(math.cos(a)*4.9,2.7,math.sin(a)*4.9),(math.cos(a)*1.45,3.3,math.sin(a)*1.45),.05,copper,tower,10)
horizontal_ring('Observation_guard_top',5,1.08,copper,tower,.045);horizontal_ring('Observation_canopy_eave',5,2.72,copper,tower,.06)
lathe('Observation_domed_roof',[(2.7,1.4),(2.7,5.05),(2.9,4.8),(3.25,2.5),(3.35,1.4)],wine,tower,48)

# 12. Balloon with a gores-and-seams envelope, woven basket and brass burner.
balloon_static=foundation('balloon',-28,-196,10)
for xx in[-3,3]:
    block('Balloon_mooring_chock',(xx,.3,3),(1.4,.6,.85),stone,balloon_static,.08)
    beam('Balloon_mooring_cleat',(xx-.4,.6,3),(xx+.4,.6,3),.08,copper,balloon_static,12)
balloon=part('balloon-body',(-28,.4,-196))
rim_deck(balloon,2.7,-.06,wood)
for y in[.17,.32,.47,.62,.77]:
    tube('Basket_woven_horizontal_band',[(-2.13,y,-1.7),(-1.9,y,-1.9),(1.9,y,-1.9),(2.13,y,-1.7),(2.13,y,1.7),(1.9,y,1.9),(-1.9,y,1.9),(-2.13,y,1.7)],.055,wood,balloon,closed=True)
for i in range(17):
    xx=-2+i*.25
    for side in[-1,1]:beam('Basket_vertical_wicker',(xx,.04,side*1.85),(xx,.85,side*1.85),.027,copper if i%4==0 else wood,balloon,8)
for xx in[-2.1,2.1]:
    for zz in[-1.65,1.65]:
        beam('Balloon_load_rope',(xx,.8,zz),(xx*1.3,7.5,zz*1.3),.027,wood,balloon,8)
        beam('Burner_frame_post',(xx,.8,zz),(xx*.65,3.3,zz*.65),.035,iron,balloon,8)
for i in range(6):chair(balloon,((i%3-1)*1.25,.65,-.7 if i<3 else .7),id='balloon',index=i,width=.64)
envelope_profile=[(4.8,.75),(5.6,2.3),(7,3.8),(9,4.5),(11,4.25),(13,3.3),(14.6,1.75),(15.4,.05)]
for panel in range(16):
    vertices=[]
    for y,r in envelope_profile:
        for j in range(5):
            a=(panel+j/4)/16*math.tau;vertices.append((math.cos(a)*r,y,math.sin(a)*r))
    gore=mesh('Sewn_balloon_fabric_gore_'+str(panel),vertices,[(r*5+j,r*5+j+1,(r+1)*5+j+1,(r+1)*5+j)for r in range(7)for j in range(4)],ivory if panel%8==0 else wine if panel%2 else iron,balloon)
    gore.modifiers.new('Balloon_cloth_skin','SOLIDIFY').thickness=.018
    a=panel/16*math.tau;curved('Balloon_reinforcing_seam',[(math.cos(a)*r,y,math.sin(a)*r)for y,r in envelope_profile],.025,copper,balloon,32)
lathe('Balloon_burner_cage',[(2.8,0),(2.8,.55),(3,.6),(3.4,.5),(3.5,0)],copper,balloon,24)
sphere('Balloon_controlled_burner',(0,3.55,0),(.17,.35,.17),glow,balloon)

# 13. Ghost train gallery: stone arches, timber coffers and a rounded touring car.
ghost_static=part('ghostcar-static',(28,0,-196))
block('Gallery_stone_foundation',(0,.08,0),(26,.22,25),stone,ghost_static,.07)
for side in[-1,1]:
    block('Gallery_masonry_side',(side*12.8,3.9,0),(.48,7.8,24),stone,ghost_static,.04)
    block('Gallery_front_wing',(side*9,3.9,12),(8,7.8,.5),wood,ghost_static,.04)
block('Gallery_rear_masonry',(0,3.9,-12),(26,7.8,.5),stone,ghost_static,.04)
for x in[-12,-6,0,6,12]:
    for zz in[-11.5,11.5]:
        block('Gallery_buttressed_pier',(x,3.9,zz),(.45,7.8,.55),iron,ghost_static,.045)
        block('Gallery_pier_capital',(x,7.5,zz),(.85,.4,.8),copper,ghost_static,.035)
for zz in[-8,-2,4,10]:
    curved('Gallery_crown_arch',[(-12,5.5,zz),(-8,7.2,zz),(0,8,zz),(8,7.2,zz),(12,5.5,zz)],.13,copper,ghost_static,36)
block('Gallery_roof_slab',(0,8.2,0),(26,.28,25),wood,ghost_static,.07)
for i in range(6):
    gx=(i%3-1)*7.2;gz=-8+(i//3)*12
    block('Gallery_tableau_plinth',(gx,.3,gz),(2.1,.6,1.9),stone,ghost_static,.07)
    sphere('Carved_gallery_wraith_head',(gx,3,gz),(.65,.8,.6),ivory,ghost_static,20,12)
    lathe('Draped_gallery_wraith',[(.6,0),(.6,.85),(1.2,.65),(2,.55),(2.5,.35),(2.6,0)],ivory,ghost_static,20).location=P((gx,0,gz))
    for side in[-1,1]:sphere('Wraith_inset_eye',(gx+side*.22,3.1,gz+.55),(.09,.13,.035),iron,ghost_static)
    sphere('Gallery_small_amber_spot',(gx,1,gz+1),(.07,.1,.07),glow,ghost_static)
ghost=part('ghostcar-cart',(28,.45,-187))
lathe('Touring_cart_center_motor',[(-.24,0),(-.24,.55),(-.05,.6),(.15,.5),(.2,0)],iron,ghost,24)
body_vertices=[]
for zz,rx0 in[(-1.9,.9),(-1.5,1.42),(1.4,1.42),(1.9,1.05)]:
    for xx,yy in[(-rx0,-.18),(-rx0,.37),(-rx0*.9,.65),(rx0*.9,.65),(rx0,.37),(rx0,-.18)]:body_vertices.append((xx,yy,zz))
shell=mesh('Lofted_rounded_gallery_vehicle',body_vertices,[(r*6+j,r*6+(j+1)%6,(r+1)*6+(j+1)%6,(r+1)*6+j)for r in range(3)for j in range(6)],wine,ghost,.045);shell.modifiers.new('Carriage_wall_thickness','SOLIDIFY').thickness=.08
for i in range(4):chair(ghost,(.6 if i%2 else -.6,.7,-.65 if i<2 else .7),id='ghostcar',index=i,width=.68)
for side in[-1,1]:
    sphere('Touring_cart_headlamp',(side*.85,.35,-1.85),(.14,.14,.08),glow,ghost)
    for zz in[-1.2,1.2]:beam('Touring_bogie_wheel',(side*1.2,-.2,zz),(side*1.43,-.2,zz),.22,iron,ghost,16)

# 14. Night wing: sculpted bat-wing canopy, load frame and two harness seats.
glide_static=foundation('glider',81,-196,13)
glide_points=[(0,6,10),(11,12,5),(10,20,-6),(0,23,-10),(-11,15,-6),(-10,8,5)]
glide_course=[Vector(p0) for p0 in path_contract['glider']]
for sign in[-1,1]:
    rail=[]
    for i,p0 in enumerate(glide_course):
        tangent=(glide_course[(i+1)%240]-glide_course[(i-1)%240]).normalized();side=Vector((tangent.z,0,-tangent.x)).normalized()*.2*sign
        rail.append(p0+side+Vector((0,4.1,0)))
    tube('Twin_overhead_glider_rail',rail,.07,iron,glide_static,closed=True)
for i in range(0,240,40):
    p0=glide_course[i]
    for side in[-1,1]:beam('Glider_support_portal',(p0.x+side*2.5,0,p0.z),(p0.x+side*2.5,p0.y+4.5,p0.z),.16,iron,glide_static,12,.11)
    beam('Glider_portal_crossbeam',(p0.x-2.5,p0.y+4.5,p0.z),(p0.x+2.5,p0.y+4.5,p0.z),.14,copper,glide_static,12)
glider=part('glider-carrier',(81,6,-186))
for i in range(2):chair(glider,(-.52 if i==0 else .52,.6,0),id='glider',index=i,width=.68)
block('Glider_sculpted_seat_frame',(0,.14,0),(2,.16,1.05),iron,glider,.08)
for side in[-1,1]:
    curved('Glider_load_frame',[(side*.85,.2,.15),(side*1,1.7,.05),(side*.45,3.4,.05),(0,3.6,0)],.045,copper,glider,28)
    wing=mesh('Sculpted_batwing_membrane',[(0,3.8,-1.1),(side*1.2,3.65,-.85),(side*3.2,3.35,.65),(side*1.7,3.13,.52),(side*1.05,3.05,.95),(side*.45,3.05,.8),(0,3.2,1.3)],[(0,1,3),(1,2,3),(0,3,4),(0,4,5),(0,5,6)],wine,glider)
    wing.modifiers.new('Wing_membrane_thickness','SOLIDIFY').thickness=.028
    for end in[(side*3.2,3.35,.65),(side*1.05,3.05,.95),(0,3.2,1.3)]:curved('Glider_curved_wing_spar',[(0,3.8,-1.1),(side*.6,3.55,.05),end],.03,copper,glider,20)
bogie=part('glider-bogie',(0,4.1,0),glider)
block('Glider_roller_bearing_block',(0,.1,0),(.72,.18,.58),iron,bogie,.035)
for x in[-.18,.18]:beam('Glider_overhead_running_wheel',(x-.045,.03,0),(x+.045,.03,0),.15,iron,bogie,16)
neck=part('glider-neck',(0,3.6,0),glider);neck.scale.z=.5
beam('Articulated_glider_hanger',(0,0,0),(0,1,0),.055,copper,neck,12)
horizontal_ring('Hanger_rod_collar',.075,.08,iron,neck,.02,16)
for i in range(1,3):
    p0=catmull(glide_points,(-i*.16)%1,True);copy_later(glider,'glider-carrier-'+str(i),(81+p0.x,p0.y,-196+p0.z))

# Exact shared path tangents locate the authoring pose, not a new motion clock.
for obj, key in [(raft,'raft'),(ghost,'ghostcar'),(glider,'glider')]:
    direction=Vector(path_contract[key][1])-Vector(path_contract[key][0]);obj.rotation_euler=P(direction).to_track_quat('Y','Z').to_euler()
rod_origin=P((81,2.6,-144));rod_end=P((90.4,1.5,-144));rod.location=(rod_origin+rod_end)/2;rod.rotation_euler=(rod_end-rod_origin).to_track_quat('Z','Y').to_euler();rod.scale.z=(rod_end-rod_origin).length
ghost_path=[Vector(p0)for p0 in path_contract['ghostcar']]
for sign in[-1,1]:
    rail=[]
    for i,p0 in enumerate(ghost_path):
        tangent=(ghost_path[(i+1)%240]-ghost_path[(i-1)%240]).normalized();side=Vector((tangent.z,0,-tangent.x)).normalized()*sign*.8;rail.append(p0+side-Vector((0,.36,0)))
    tube('Gallery_vehicle_rail',rail,.055,copper,ghost_static,closed=True)

titles={'drop':'月坠跳楼机','chairs':'幽灯飞椅','cups':'咒纹转转杯','saucer':'月影飞碟','train':'幽林观光列车','raft':'星河漂流艇','pendulum':'夜魇大摆锤','carpet':'星纹魔毯','octopus':'深海章鱼','jets':'幽灵喷气机','tower':'星雾观景塔','balloon':'月光热气球','ghostcar':'幽灵探险车','glider':'夜翼滑翔'}
sign_z={'drop':8.4,'chairs':10.7,'cups':9.5,'saucer':10.6,'train':14.5,'raft':14,'pendulum':13.5,'carpet':13.3,'octopus':13.3,'jets':13.3,'tower':12,'balloon':12,'ghostcar':12.35,'glider':13.3}
font_path=Path('C:/Windows/Fonts/msyh.ttc');font=bpy.data.fonts.load(str(font_path)) if font_path.exists() else None
for obj in runtime_parts:
    key=obj['runtime_key']
    if not key.endswith('-static'):continue
    ride=key[:-7];z0=sign_z[ride];yy=6.3 if ride=='ghostcar' else 3.25
    block('Authored_ride_nameboard',(0,yy,z0),(6.5,1.0,.16),wood,obj,.075)
    for side in[-1,1]:
        beam('Nameboard_turned_post',(side*3.4,.2,z0),(side*3.4,yy+.5,z0),.07,iron,obj,12)
        curved('Nameboard_scroll',[(side*3.4,yy-.5,z0),(side*3.2,yy+.2,z0),(side*2.75,yy+.6,z0),(side*2.4,yy+.45,z0)],.035,copper,obj,20)
    textdata=bpy.data.curves.new('Authored_Chinese_ride_title','FONT');textdata.body=titles[ride];textdata.align_x='CENTER';textdata.align_y='CENTER';textdata.size=.58;textdata.extrude=.01;textdata.bevel_depth=.003;textdata.bevel_resolution=1
    if font:textdata.font=font
    text=bpy.data.objects.new('Chinese_ride_title_'+ride,textdata);collection.objects.link(text);text.parent=obj;text.location=P((0,yy,z0+.105));text.rotation_euler.x=math.pi/2;textdata.materials.append(ivory);parts.append(text)

# Apply editable modelling modifiers and atlas UVs only to this new asset package.
seen=set()
for obj in list(parts):
    bpy.ops.object.select_all(action='DESELECT');obj.select_set(True);bpy.context.view_layer.objects.active=obj
    if obj.type in{'CURVE','FONT'}:bpy.ops.object.convert(target='MESH')
    if obj.modifiers:
        for modifier in list(obj.modifiers):bpy.ops.object.modifier_apply(modifier=modifier.name)
    if obj.data.as_pointer() in seen:continue
    seen.add(obj.data.as_pointer());bm=bmesh.new();bm.from_mesh(obj.data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(obj.data);bm.free()
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=.015);bpy.ops.object.mode_set(mode='OBJECT')
    tile=int(obj.data.materials[0].get('atlas_tile',0));tx,ty=tile%3,tile//3
    for uv in obj.data.uv_layers.active.data:uv.uv.x=(tx+.035+uv.uv.x*.93)/3;uv.uv.y=(ty+.035+uv.uv.y*.93)/2
    obj.data.calc_loop_triangles()

def linked_tree(source,parent):
    result=source.copy();result.data=source.data;collection.objects.link(result);result.parent=parent
    if result.type=='MESH':parts.append(result)
    for child in source.children:linked_tree(child,result)
    return result
for source,name,position,parent,yaw in copies:
    result=linked_tree(source,parent);result.name='authored-instance-'+name;result.location=P(position);result.rotation_euler.z=yaw
bpy.context.view_layer.update()
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'editable.blend'))
print('EDITABLE_14_RIDES_READY',str(OUT/'editable.blend'),flush=True)

# A material-batched runtime derivative: one template per moving role, not 8
# duplicate cabins/planes in the GLB. Source pivots and linked instances remain.
runtime=bpy.data.collections.new('RUNTIME_EXPANDED_RIDES');scene.collection.children.link(runtime)
report_parts=[];depsgraph=bpy.context.evaluated_depsgraph_get()
def component_meshes(obj):
    result=[]
    for child in obj.children:
        if child.type=='MESH':result.append(child)
        elif not child.get('runtime_key'):result.extend(component_meshes(child))
    return result
for source in runtime_parts:
    key=source['runtime_key'];source.name='source-expanded-'+key
    parent=bpy.data.objects.new('expanded-'+key,None);runtime.objects.link(parent)
    frame=Matrix.Identity(4) if key.endswith('-static') else source.matrix_world.copy();buckets={};objects=component_meshes(source)
    for original in objects:
        data=bpy.data.meshes.new_from_object(original.evaluated_get(depsgraph),preserve_all_data_layers=True,depsgraph=depsgraph);data.transform(frame.inverted()@original.matrix_world);data.update()
        obj=bpy.data.objects.new('runtime-part',data);runtime.objects.link(obj);buckets.setdefault(tuple(m.name for m in data.materials),[]).append(obj)
    for materials_key,items in buckets.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in items:obj.select_set(True)
        bpy.context.view_layer.objects.active=items[0]
        if len(items)>1:bpy.ops.object.join()
        obj=bpy.context.view_layer.objects.active;obj.name='expanded-'+key+'-'+materials_key[0];obj.parent=parent;obj.data.calc_loop_triangles()
    report_parts.append({'key':key,'meshes':len(parent.children),'triangles':sum(len(obj.data.loop_triangles)for obj in parent.children)})
bpy.ops.object.select_all(action='DESELECT')
for obj in runtime.all_objects:obj.select_set(True)
public=BASE/'assets/park/expanded-rides.glb'
bpy.ops.export_scene.gltf(filepath=str(public),export_format='GLB',use_selection=True,export_apply=True,export_materials='EXPORT',export_texcoords=True,export_normals=True,export_lights=False,export_cameras=False,export_animations=False)
raw=public.read_bytes();doc=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
assert all('NORMAL'in p['attributes']and'TEXCOORD_0'in p['attributes']for m in doc['meshes']for p in m['primitives'])
report={'stage':'runtime integration under review','source':'editable.blend','public':'assets/park/expanded-rides.glb','runtime_sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'ride_count':14,'rides':list(titles),'parts':report_parts,'materials':len(doc['materials']),'images':len(doc['images']),'seat_templates':seats_manifest,'no_previous_assets_written':True,'path_source':'path-contract.json contains motion centerlines only, not former mesh exports'}
(OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print('EXPANDED_GLTF_READY',json.dumps({'parts':len(report_parts),'materials':len(doc['materials']),'bytes':len(raw)},ensure_ascii=False),flush=True)

# The source scene has all fourteen full assemblies. Preview-only lights/camera
# are excluded from the asset GLB, and the editable source above stays clean.
runtime.hide_render=True;runtime.hide_viewport=True
preview=bpy.data.collections.new('REVIEW_ONLY');scene.collection.children.link(preview)
bpy.ops.mesh.primitive_plane_add(size=480);ground=bpy.context.object;ground.name='REVIEW_ground';ground.location=P((0,-.18,-90))
for c in list(ground.users_collection):c.objects.unlink(ground)
preview.objects.link(ground);review_mat=bpy.data.materials.new('REVIEW_neutral_floor');review_mat.diffuse_color=(.08,.095,.11,1);ground.data.materials.append(review_mat)
bpy.ops.object.camera_add(location=P((178,180,150)));camera=bpy.context.object;camera.name='REVIEW_all_14';camera.rotation_euler=(P((0,4,-90))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO';camera.data.ortho_scale=345;scene.camera=camera
for c in list(camera.users_collection):c.objects.unlink(camera)
preview.objects.link(camera)
for name,pos,energy,size0,color in[('Key',(40,130,20),180000,90,(1,.85,.68)),('Fill',(-90,100,-80),150000,100,(.65,.75,1))]:
    data=bpy.data.lights.new('REVIEW_'+name,'AREA');data.energy=energy;data.shape='DISK';data.size=size0;data.color=color;obj=bpy.data.objects.new(data.name,data);preview.objects.link(obj);obj.location=P(pos);obj.rotation_euler=(P((0,5,-90))-obj.location).to_track_quat('-Z','Y').to_euler()
scene.world.use_nodes=True;scene.world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.15,.18,.23,1);scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.55
scene.render.engine='CYCLES';scene.cycles.samples=16;scene.cycles.use_denoising=True;scene.render.resolution_x=1800;scene.render.resolution_y=1400;scene.render.resolution_percentage=100;scene.view_settings.view_transform='AgX';scene.render.image_settings.file_format='PNG';scene.render.filepath=str(OUT/'all-14-preview.png');bpy.ops.render.render(write_still=True)
print('EXPANDED_14_PREVIEW_READY',flush=True)



