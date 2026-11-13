"""Four original ride assemblies for Blender style review; no game integration."""
import bpy
import bmesh
import json
import math
import struct
import hashlib
from pathlib import Path
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
import numpy as np

BASE = Path(__file__).resolve().parents[1]
OUT = BASE / 'assets' / 'production' / 'rides-v1'
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene; scene.unit_settings.system = 'METRIC'
collection = bpy.data.collections.new('ASSET_RIDES'); scene.collection.children.link(collection)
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


base_image = image('rides_basecolor', color_data, 'sRGB'); orm_image = image('rides_orm', orm_data, 'Non-Color'); normal_image = image('rides_normal', normal_data, 'Non-Color')
materials = []
for index, name in enumerate(['Ride_Blackened_Iron', 'Ride_Dark_Aged_Copper', 'Ride_Oxblood_Leather_Enamel', 'Ride_Old_Walnut', 'Ride_Grey_Limestone', 'Ride_Worn_Ivory']):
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


ferris = empty('ride-ferris', (-25, 0, -10)); ferris['ride_id'] = 'ferris'
wheel = empty('ferris-wheel-pivot', (0, 15.6, 0), ferris); wheel['axis'] = 'park-Z'
platform('Ferris_oval_cast_stone_ground', ferris, 8.3, .28).scale.y = .66
for side in [-1, 1]:
    for x in [-6.5, 6.5]:
        lathe('Ferris_anchor_foot', [(0, 0), (0, .65), (.25, .65), (.35, .48), (.35, 0)], stone, ferris, 24).location = P((x, 0, side * 2.6))
        beam('Ferris_tapered_A_column', (x, .3, side * 2.6), (0, 15.6, side * .8), .30, iron, ferris, 14, .19)
    for h in [2.7, 7.3]:
        x = 6.5 * (1 - h / 15.6); beam('Ferris_A_cross_brace', (-x, h, side * (2.6 - h / 15.6 * 1.8)), (x, h, side * (2.6 - h / 15.6 * 1.8)), .10, copper, ferris, 10)
beam('Ferris_axle_cast_hub', (0, 15.6, -.95), (0, 15.6, .95), .62, copper, ferris, 32)
for z in [-.42, .42]:
    ring('Ferris_outer_rolled_rim', 11.6, 0, z, iron, wheel, .17, 160)
    ring('Ferris_copper_inset_rim', 11.09, 0, z, copper, wheel, .052, 160)
    ring('Ferris_inner_hub_ring', 1.15, 0, z, copper, wheel, .11, 48)
    for i in range(32):
        a = i / 32 * math.tau; beam('Ferris_tension_spoke', (math.cos(a) * .8, math.sin(a) * .8, z), (math.cos(a) * 11.55, math.sin(a) * 11.55, z), .047 if i % 4 else .075, iron if i % 4 else copper, wheel, 8)
for i in range(32):
    a = i / 32 * math.tau; b = (i + 1) / 32 * math.tau
    beam('Ferris_lateral_rim_lattice', (math.cos(a) * 11.6, math.sin(a) * 11.6, -.42), (math.cos(b) * 11.6, math.sin(b) * 11.6, .42), .037, iron, wheel, 8)

# Reuse the actual prior cabinet mesh, relink its materials, then UV it once.
bpy.ops.import_scene.gltf(filepath=str(BASE / 'assets' / 'park' / 'ferris-cabinet.glb'))
imported = list(bpy.context.selected_objects)
cabinet = next(obj for obj in imported if obj.type == 'EMPTY' and obj.name.startswith('cabinet'))
cabinet.name = 'ferris-cabin-0'; cabinet.parent = ferris; cabinet.location = P((11.6, 14.5, 1.2)); cabinet['keep_upright'] = True; cabinet['wheel_attachment_index'] = 0
for obj in imported:
    link(obj)
    if obj.type == 'MESH':
        old_name = obj.data.materials[0].name.lower()
        mat = copper if 'gold' in old_name else wood if 'wood' in old_name or 'walnut' in old_name else ivory if 'ivory' in old_name else wine if 'oxblood' in old_name or 'teal' in old_name else iron
        obj.data.materials.clear(); obj.data.materials.append(mat); parts.append(obj)
empty('seat-ferris-0', (0, -.15, -.34), cabinet, True)
for i in range(1, 8):
    a = i / 8 * math.tau; duplicate_plans.append((cabinet, ferris, 'ferris-cabin-' + str(i), (math.cos(a) * 11.6, 15.6 + math.sin(a) * 11.6 - 1.1, 1.2), 0, 'ferris', i))
for i in range(8):
    a = i / 8 * math.tau; beam('Ferris_hanging_yoke', (math.cos(a) * 11.6, 15.6 + math.sin(a) * 11.6, 1.2), (math.cos(a) * 11.6, 15.6 + math.sin(a) * 11.6 - .5, 1.2), .07, copper, ferris)
block('Ferris_loading_landing', (0, 1.92, 2.5), (5.4, .3, 4.2), wood, ferris, .05)
for i in range(7): block('Ferris_loading_step', (0, .13 + i * .26, 6.8 - i * .4), (3, .26, .44), stone, ferris, .025)
fence_segment('Ferris_platform_left_guard', (-2.7, .5), (-2.7, 4.6), ferris, base=2.07)
fence_segment('Ferris_platform_right_guard', (2.7, .5), (2.7, 4.6), ferris, base=2.07)

carousel = empty('ride-carousel', (23, 0, 22)); carousel['ride_id'] = 'carousel'; platform('Carousel_moulded_stone_plinth', carousel, 8.3, .28)
rotor = empty('carousel-rotor', (0, .35, 0), carousel); rotor['axis'] = 'park-Y'
lathe('Carousel_moulded_rotating_deck', [(0, 0), (0, 6.5), (.12, 6.65), (.55, 6.65), (.7, 6.45), (.7, 0)], wood, rotor, 80)
lathe('Carousel_fluted_central_mast', [(.55, 0), (.55, 1.15), (.8, 1.25), (1.0, 1.15), (1.15, .9), (5.7, .9), (5.85, 1.23), (6.1, 1.25), (6.1, 0)], iron, rotor, 48)
for i in range(12):
    a = i / 12 * math.tau; beam('Carousel_carved_mast_flute', (math.cos(a) * .93, 1.15, math.sin(a) * .93), (math.cos(a) * .93, 5.6, math.sin(a) * .93), .045, copper, rotor, 8)
roof_profile = [(0.08, 9.18), (1.4, 8.85), (3.0, 8.17), (4.65, 7.23), (6.15, 6.4), (6.85, 6.15)]
for panel in range(16):
    vertices, faces = [], []
    for row, (r, y) in enumerate(roof_profile):
        for col in range(7):
            u = col / 6; a = (panel + u) / 16 * math.tau; vertices.append((math.cos(a) * r, y - math.sin(u * math.pi) * .07 * row / 5, math.sin(a) * r))
    for row in range(5):
        for col in range(6):
            n = row * 7 + col; faces.append((n, n + 1, n + 8, n + 7))
    obj = mesh('Carousel_curved_canopy_petal_' + str(panel), vertices, faces, wine if panel % 2 else iron, rotor)
    mod = obj.modifiers.new('Roof_timber_shell_thickness', 'SOLIDIFY'); mod.thickness = .075
    a = panel / 16 * math.tau; tube('Carousel_canopy_copper_seam', [(math.cos(a) * r, y + .025, math.sin(a) * r) for r, y in roof_profile], .035, copper, rotor)
    a = (panel + .5) / 16 * math.tau
    curved('Carousel_scalloped_fretwork', [(math.cos(a - .15) * 6.7, 6.15, math.sin(a - .15) * 6.7), (math.cos(a) * 6.72, 5.7, math.sin(a) * 6.72), (math.cos(a + .15) * 6.7, 6.15, math.sin(a + .15) * 6.7)], .035, copper, rotor, 20)
lathe('Carousel_roof_finial', [(9.15, 0), (9.15, .22), (9.42, .12), (9.65, 0)], copper, rotor, 20)


def build_horse(parent):
    sphere('Horse_barrel_sculpture', (0, .01, .02), (.4, .42, .83), ivory, parent)
    sphere('Horse_shoulder_muscle', (0, -.02, -.48), (.35, .43, .34), ivory, parent)
    sphere('Horse_haunch_muscle', (0, -.03, .48), (.395, .43, .36), ivory, parent)
    neck = [(-.45, -.2), (-.8, .05), (-.95, .48), (-1.27, .6), (-1.48, .78), (-1.46, .89), (-1.23, 1.05), (-1.1, 1.21), (-.96, 1.23), (-.8, 1.08), (-.72, .86), (-.55, .52), (-.22, .29)]
    neck = [(z, y - .32 * max(0, min(1, (y - .6) / .65))) for z, y in neck]
    sweep_profile('Horse_curved_bevelled_head_neck', neck, .25, ivory, parent, .055)
    for x in [-.135, .135]:
        sphere('Horse_pointed_ear', (x, .99, -.98), (.06, .105, .05), ivory, parent)
        sphere('Horse_dark_eye', (x * 1.6, .86, -1.16), (.035, .045, .035), iron, parent)
        sphere('Horse_nostril', (x * .75, .73, -1.49), (.027, .024, .01), iron, parent)
    curved('Horse_carved_mane', [(0, .99, -.95), (0, .9, -.78), (0, .63, -.64), (0, .35, -.3)], .095, wood, parent, 26)
    curved('Horse_swept_tail', [(0, .17, .76), (.05, .18, 1.02), (.12, -.08, 1.24), (.03, -.5, 1.19), (-.04, -.69, 1.0)], .105, wood, parent, 28)
    for shoulder, knee, foot in [((-.28, -.21, -.47), (-.3, -.6, -.7), (-.3, -.98, -.96)), ((.28, -.21, -.47), (.31, -.54, -.7), (.31, -.65, -.38)), ((-.28, -.22, .46), (-.3, -.56, .69), (-.3, -1, .55)), ((.28, -.22, .46), (.31, -.51, .69), (.31, -.88, .91))]:
        beam('Horse_tapered_upper_leg', shoulder, knee, .105, ivory, parent, 10, .08); beam('Horse_tapered_lower_leg', knee, foot, .07, ivory, parent, 10, .055)
        sphere('Horse_carved_knee', knee, (.09, .1, .1), ivory, parent); sphere('Horse_hoof', (foot[0], foot[1] - .045, foot[2] - .035), (.11, .095, .16), iron, parent)
    pad = [(-.48, .36), (-.4, .54), (-.3, .56), (0, .51), (.35, .56), (.48, .37), (0, .25)]
    sweep_profile('Horse_thick_leather_saddle_pad', pad, .66, wine, parent, .025)
    for side in [-1, 1]:
        curved('Horse_saddle_gold_piping', [(side * .35, .4, -.43), (side * .35, .31, 0), (side * .35, .4, .43)], .018, copper, parent, 20)
        beam('Horse_original_rein', (side * .2, .73, -1.1), (side * .2, .78, -.24), .025, wood, parent)
    beam('Horse_original_hand_bar', (-.24, .78, -.24), (.24, .78, -.24), .04, copper, parent)


horse = empty('carousel-horse-0', (4.6, 2.1, 0), rotor); build_horse(horse); empty('seat-carousel-0', (0, .59, 0), horse, True)
for i in range(1, 8):
    a = i / 8 * math.tau; duplicate_plans.append((horse, rotor, 'carousel-horse-' + str(i), (math.cos(a) * 4.6, 2.1, math.sin(a) * 4.6), -a, 'carousel', i))
for i in range(8):
    a = i / 8 * math.tau; beam('Carousel_brass_horse_pole', (math.cos(a) * 4.6, .6, math.sin(a) * 4.6), (math.cos(a) * 4.6, 6.1, math.sin(a) * 4.6), .055, copper, rotor)

pirate = empty('ride-pirate', (-27, 0, 25)); pirate['ride_id'] = 'pirate'; platform('Pirate_stone_foundation', pirate, 9.8, .25)
swing = empty('pirate-swing', (0, 12, 0), pirate); swing['axis'] = 'park-Z'
hull = empty('pirate-hull', (0, -8, 0), swing)
for side in [-1, 1]:
    for x in [-6.5, 6.5]:
        block('Pirate_anchor_foot', (x, .15, side * 3.3), (1.15, .3, 1.1), stone, pirate, .05)
        beam('Pirate_tapered_support_pylon', (x, .3, side * 3.3), (0, 12, side * 3.3), .31, iron, pirate, 14, .22)
    beam('Pirate_A_frame_cross_tie', (-4.2, 4.4, side * 3.3), (4.2, 4.4, side * 3.3), .11, copper, pirate)
beam('Pirate_main_axle', (0, 12, -3.85), (0, 12, 3.85), .32, copper, pirate, 24)
for x in [-4.8, 4.8]:
    for z in [-2.35, 2.35]: beam('Pirate_hull_suspension_link', (0, 0, z), (x, -8, z), .10, iron, swing, 12)


def ship_point(u, v, inset=0):
    x = (u * 2 - 1) * 6.35; q = abs(x / 6.35); width = .085 + 2.32 * max(0, 1 - q * q) ** .36
    keel, rim = -1.07 + 1.62 * q ** 2.7, 1.02 + .23 * q ** 2.5; a = v * math.pi
    return (x, keel + (rim - keel) * (1 - math.sin(a) ** .72) + inset * math.sin(a), (width - inset) * math.cos(a))


def patch(name, fn, nu, nv, mat, parent, thickness=0):
    vertices = [fn(i / nu, j / nv) for i in range(nu + 1) for j in range(nv + 1)]; faces = []
    for i in range(nu):
        for j in range(nv):
            a = i * (nv + 1) + j; b = a + nv + 1; faces.append((a, b, b + 1, a + 1))
    obj = mesh(name, vertices, faces, mat, parent)
    if thickness:
        mod = obj.modifiers.new('Physical_shell_thickness', 'SOLIDIFY'); mod.thickness = thickness
    return obj


for plank in range(14): patch('Pirate_clinker_curved_plank_' + str(plank), lambda u, v, p=plank: ship_point(u, p / 14 + .001 + v * (1 / 14 - .002)), 64, 3, wood, hull, .055)
patch('Pirate_open_inner_shell', lambda u, v: ship_point(u, v, .12), 48, 20, wood, hull)
patch('Pirate_curved_deck', lambda u, v: ((u * 2 - 1) * 5.96, .285 + .32 * abs(u * 2 - 1) ** 7, (v * 2 - 1) * (.085 + 2.32 * max(0, 1 - (((u * 2 - 1) * 5.96) / 6.35) ** 2) ** .36 - .18)), 48, 14, wood, hull, .08)
for side in [0, 1]:
    tube('Pirate_swept_copper_gunwale', [ship_point(i / 80, side) for i in range(81)], .065, copper, hull)
for i in range(15): tube('Pirate_external_hull_rib', [ship_point(.06 + i / 14 * .88, j / 24, -.035) for j in range(25)], .045, iron, hull)
tube('Pirate_sculpted_keel', [(x, -1.12 + 1.62 * abs(x / 6.35) ** 2.7, 0) for x in np.linspace(-6.35, 6.35, 65)], .11, iron, hull)
for side in [-1, 1]:
    for x in [-4.5, -3, -1.5, 0, 1.5, 3, 4.5]:
        p = ship_point((x / 6.35 + 1) / 2, .095 if side > 0 else .905, -.05)
        tube('Pirate_copper_porthole_ring', [(p[0] + math.cos(j / 20 * math.tau) * .17, p[1] + math.sin(j / 20 * math.tau) * .17, p[2]) for j in range(20)], .032, copper, hull, closed=True)
        sphere('Pirate_dark_porthole_recess', p, (.145, .145, .025), iron, hull)
for row in range(4):
    x = -3.2 + row * 2.1
    block('Pirate_round_edge_bench', (x, .65, 0), (1.65, .35, 3.9), wine, hull, .09)
    patch('Pirate_curved_bench_back', lambda u, v, x=x: (x - .6 - math.sin(v * math.pi) * .05, .61 + v * .7, (u * 2 - 1) * 1.94), 16, 7, wood, hull, .12)
    curved('Pirate_bench_back_copper_rim', [(x - .67, 1.31, -1.94), (x - .67, 1.34, 0), (x - .67, 1.31, 1.94)], .03, copper, hull, 22)
    bar = -2.45 + row * 2.1; beam('Pirate_exact_grip_bar', (bar, 1.25, -1.75), (bar, 1.25, 1.75), .06, copper, hull)
    for side in [-1, 1]:
        beam('Pirate_grip_support', (bar, .635, side * 1.7), (bar, 1.285, side * 1.7), .05, iron, hull)
        empty('seat-pirate-' + str(row * 2 + (side > 0)), (x, .85, side * 1.2), hull, True)
dragon = [(5.7, .28), (5.9, .35), (6.4, .37), (6.65, .73), (7.02, .94), (6.88, 1.08), (6.73, 1.03), (6.53, 1.12), (6.45, .95), (6.15, .65), (5.7, .55)]
obj = sweep_profile('Pirate_curled_dragon_figurehead', dragon, .26, copper, hull, .035)
# The profile helper extrudes across park X; this figurehead profile is X/Y.
for vertex in obj.data.vertices:
    x, y, z = vertex.co; vertex.co = (-y, x, z)
for side in [-1, 1]: sphere('Pirate_figurehead_eye', (6.69, .94, side * .18), (.045, .035, .012), iron, hull)
beam('Pirate_mast', (0, .3, 0), (0, 6.94, 0), .10, wood, hull)
beam('Pirate_upper_sail_yard', (0, 6.55, -2.6), (0, 6.55, 2.6), .075, wood, hull)
for x in [-5.3, 5.3]:
    for side in [-1, 1]: curved('Pirate_roped_stay', [(0, 6.8, side * .05), (x * .5, 3.8, side), (x, 1.15, side * 1.9)], .018, wood, hull, 30)
def sail(u, v):
    z = (u * 2 - 1) * 2.18; y = 3.08 + v * 3.36 + (1 - v) * (.07 + .055 * math.cos(u * math.tau * 4))
    return (.05 + math.sin(u * math.pi) * math.sin(v * math.pi) * .56, y, z)
patch('Pirate_billowed_oxblood_canvas', sail, 32, 24, wine, hull, .014)
skull = [(-.31, -.30), (.31, -.30), (.33, -.12), (.45, -.03), (.5, .22), (.38, .43), (0, .54), (-.38, .43), (-.5, .22), (-.45, -.03), (-.33, -.12)]
vertices = []
for z, y in skull:
    y += 5.04; vertices.append((.08 + math.sin((z + 2.18) / 4.36 * math.pi) * math.sin((y - 3.08) / 3.36 * math.pi) * .56, y, z))
mesh('Pirate_geometric_skull_canvas_relief', vertices, [tuple(range(len(vertices)))], ivory, hull, .008, False)
for z in [-.19, .19]: sphere('Pirate_skull_eye_socket', (.68, 5.14, z), (.014, .10, .085), iron, hull)
for side in [-1, 1]:
    beam('Pirate_crossed_bone_relief', (.61, 4.17, side * -.56), (.61, 4.64, side * .56), .05, ivory, hull)
block('Pirate_port_loading_landing', (-5.4, 3.95, 2.8), (2.2, .25, 3.1), wood, pirate, .04)
for i in range(12): block('Pirate_loading_stair', (-6, .17 + i * .34, 7.3 - i * .3), (1.55, .34, .34), stone, pirate, .025)
fence_segment('Pirate_loading_outside_guard', (-6.5, 1.3), (-6.5, 4.25), pirate, base=4.075)

coaster = empty('ride-coaster'); coaster['ride_id'] = 'coaster'
track_points = [(11, 2, -11), (20, 4, -5), (40, 5, -5), (48, 15, -18), (41, 20, -31), (25, 7, -35), (12, 3, -28), (8, 7, -19)]
track = [catmull(track_points, i / 480, True) for i in range(480)]
frames = []
for i, p in enumerate(track):
    tangent = (track[(i + 1) % 480] - track[(i - 1) % 480]).normalized(); side = Vector((-tangent.z, 0, tangent.x)).normalized(); frames.append((p, tangent, side))
for sign in [-1, 1]: tube('Coaster_continuous_double_rail', [p + side * sign * .67 for p, _, side in frames], .09, copper, coaster, closed=True)
tube('Coaster_lower_box_spine', [p + Vector((0, -.47, 0)) for p, _, _ in frames], .12, iron, coaster, closed=True)
for i in range(0, 480, 8):
    p, tangent, side = frames[i]; tie = block('Coaster_track_sleeper', p + Vector((0, -.12, 0)), (1.66, .13, .19), iron, coaster, .012); tie.rotation_euler.z = math.atan2(-side.z, side.x)
    next_p = frames[(i + 8) % 480][0]
    for sign in [-1, 1]: beam('Coaster_triangular_spine_brace', p + side * sign * .62, next_p + Vector((0, -.47, 0)), .037, iron, coaster, 8)
for i in range(0, 480, 20):
    p, _, side = frames[i]
    for sign in [-1, 1]:
        foot = p + side * sign * .9; foot.y = .15
        block('Coaster_cast_footing', (foot.x, .14, foot.z), (.75, .28, .75), stone, coaster, .04)
        beam('Coaster_tapered_support', foot, p + side * sign * .22 + Vector((0, -.55, 0)), .17, iron, coaster, 10, .115)
    if p.y > 7: beam('Coaster_support_cross_tie', (p.x - side.x * .7, p.y * .5, p.z - side.z * .7), (p.x + side.x * .7, p.y * .5, p.z + side.z * .7), .065, copper, coaster)


def build_cart(parent):
    contour = [(-.88, -.2), (.88, -.2), (.98, .0), (.93, .55), (.8, .68), (-.8, .68), (-.93, .55), (-.98, 0)]
    vertices = [(x, y, z) for z, factor in [(-1.22, .82), (-.85, 1), (.85, 1), (1.13, .9)] for x, y in contour for x in [x * factor]]
    faces = []
    for j in range(3):
        for k in range(8): faces.append((j * 8 + k, j * 8 + (k + 1) % 8, (j + 1) * 8 + (k + 1) % 8, (j + 1) * 8 + k))
    shell = mesh('Coaster_rounded_cast_car_body', vertices, faces, iron, parent, .035); mod = shell.modifiers.new('Car_body_wall_thickness', 'SOLIDIFY'); mod.thickness = .08
    block('Coaster_oxblood_seat_cushion', (0, .39, .02), (1.47, .28, 1.36), wine, parent, .11)
    block('Coaster_curved_back_cushion', (0, .81, .82), (1.47, .72, .21), wine, parent, .10)
    beam('Coaster_exact_grip_bar', (-.75, .9, -.55), (.75, .9, -.55), .06, copper, parent)
    for x in [-.78, .78]: beam('Coaster_grip_upright', (x, .3, -.55), (x, .9, -.55), .045, iron, parent)
    for x in [-.94, .94]:
        for z in [-.82, .78]:
            beam('Coaster_running_wheel', (x - .09, -.24, z), (x + .09, -.24, z), .22, iron, parent, 16)
            sphere('Coaster_wheel_hub', (x * 1.06, -.24, z), (.032, .10, .10), copper, parent, 10, 6)
    curved('Coaster_bow_copper_trace', [(-.78, .38, -1.18), (0, .58, -1.25), (.78, .38, -1.18)], .025, copper, parent, 24)
    empty('seat-coaster-0', (0, .65, 0), parent, True)


cart = empty('coaster-cart-0', (0, 0, 0), coaster); build_cart(cart)
for i in range(4):
    u = (-i * .024) % 1; p = catmull(track_points, u, True); tangent = (catmull(track_points, u + .0001, True) - catmull(track_points, u - .0001, True)).normalized()
    f = P(tangent); right = f.cross(Vector((0, 0, 1))).normalized(); up = right.cross(f).normalized()
    matrix = Matrix((right, f, up)).transposed().to_4x4(); matrix.translation = P(p) + up * .65
    if i == 0: cart.matrix_local = matrix
    else: duplicate_plans.append((cart, coaster, 'coaster-cart-' + str(i), None, matrix, 'coaster', i))
block('Coaster_station_timber_platform', (11, 1.55, -12), (5.8, .3, 4), wood, coaster, .05)
for i in range(8): block('Coaster_loading_step', (11, .1 + i * .2, -7.5 - i * .3), (2.7, .2, .34), stone, coaster, .02)
fence_segment('Coaster_station_left_guard', (8.1, -10), (8.1, -14), coaster, base=1.7)
fence_segment('Coaster_station_right_guard', (13.9, -10), (13.9, -14), coaster, base=1.7)

# Prepare each unique mesh once, preserving linked primitive data and later ride copies.
seen = set()
for obj in list(parts):
    bpy.ops.object.select_all(action='DESELECT'); obj.select_set(True); bpy.context.view_layer.objects.active = obj
    if obj.type == 'CURVE': bpy.ops.object.convert(target='MESH')
    if obj.modifiers:
        for modifier in list(obj.modifiers): bpy.ops.object.modifier_apply(modifier=modifier.name)
    if obj.data.as_pointer() in seen: continue
    seen.add(obj.data.as_pointer()); bm = bmesh.new(); bm.from_mesh(obj.data); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces)); bm.to_mesh(obj.data); bm.free()
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.015); bpy.ops.object.mode_set(mode='OBJECT')
    index = int(obj.data.materials[0]['atlas_tile']); tx, ty = index % 3, index // 3
    for uv in obj.data.uv_layers.active.data: uv.uv.x = (tx + .035 + uv.uv.x * .93) / 3; uv.uv.y = (ty + .035 + uv.uv.y * .93) / 2
    obj.data.calc_loop_triangles()


def linked_tree(source, parent):
    result = source.copy(); result.data = source.data; collection.objects.link(result); result.parent = parent
    if result.type == 'MESH': parts.append(result)
    for child in source.children: linked_tree(child, result)
    return result


for source, parent, name, position, rotation, ride, index in duplicate_plans:
    result = linked_tree(source, parent); result.name = name
    if position is None: result.matrix_local = rotation
    else: result.location = P(position); result.rotation_euler.z = rotation
    if ride == 'ferris': result['keep_upright'] = True; result['wheel_attachment_index'] = index
    for child in result.children_recursive:
        if child.type == 'EMPTY' and child.get('role') == 'seat_hip_anchor': child.name = f'seat-{ride}-{index}'; markers.append(child)

for obj in parts: obj.data.calc_loop_triangles()
triangles = sum(len(obj.data.loop_triangles) for obj in parts)
unique_meshes = {obj.data.as_pointer(): obj.data for obj in parts}
assert triangles <= 600000, triangles
assert all(obj.data.uv_layers.active for obj in parts)
bpy.context.view_layer.update()
# Check the ship against the real seated eye convention before handing it off.
vertices, faces = [], []
for obj in hull.children_recursive:
    if obj.type != 'MESH': continue
    offset = len(vertices); vertices.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
    obj.data.calc_loop_triangles(); faces.extend(tuple(offset + i for i in face.vertices) for face in obj.data.loop_triangles)
tree = BVHTree.FromPolygons(vertices, faces, all_triangles=True)
pirate_eye_checks = []
for i in range(8):
    eye = hull.matrix_world @ P((-3.2 + (i // 2) * 2.1, 1.51, 1.2 if i % 2 else -1.2))
    hit = tree.ray_cast(eye, Vector((1, 0, 0)), 14)
    pirate_eye_checks.append({'seat': i, 'eye_hull_local_y': 1.51, 'clear_forward_14m': hit[0] is None})
assert all(check['clear_forward_14m'] for check in pirate_eye_checks), pirate_eye_checks
for i in range(8):
    cabin = collection.objects.get('ferris-cabin-' + str(i))
    assert cabin and (cabin.matrix_world.to_quaternion() @ Vector((0, 0, 1))).dot(Vector((0, 0, 1))) > .9999
scene['production_stage'] = 'style-review-only; not approved or integrated'
scene['coordinate_conversion'] = 'park(x,y,z) -> Blender(x,-z,y)'
blend_path = OUT / 'rides-v1.blend'
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
print('RIDES_APPEND_COLLECTION_READY', str(blend_path), 'ASSET_RIDES', triangles, flush=True)
bpy.ops.object.select_all(action='DESELECT')
for obj in collection.all_objects: obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(OUT / 'rides-v1.glb'), export_format='GLB', use_selection=True, export_apply=True, export_materials='EXPORT', export_texcoords=True, export_normals=True, export_lights=False, export_cameras=False)

# One broad combination render is enough for assembly/proportion self-review.
studio = bpy.data.collections.new('PREVIEW_ONLY'); scene.collection.children.link(studio)
bpy.ops.mesh.primitive_plane_add(size=230); floor = bpy.context.object; floor.name = 'PREVIEW_ground'
floor_material = bpy.data.materials.new('PREVIEW_ONLY_neutral_ground'); floor_material.use_nodes = True
floor_material.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = (.09, .105, .105, 1)
floor_material.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value = .9; floor.data.materials.append(floor_material)
for c in list(floor.users_collection): c.objects.unlink(floor)
studio.objects.link(floor)
bpy.ops.object.camera_add(location=P((76, 57, 115))); camera = bpy.context.object; camera.name = 'PREVIEW_combination_camera'; scene.camera = camera; camera.data.lens = 42
camera.rotation_euler = (P((0, 9, 0)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
for name, position, energy, area, color in [('Key', (15, 65, 20), 65000, 55, (1, .85, .68)), ('Fill', (-50, 45, 0), 45000, 45, (.55, .68, 1)), ('Rim', (0, 50, -60), 70000, 40, (.65, .75, 1))]:
    data = bpy.data.lights.new('PREVIEW_' + name, 'AREA'); data.energy = energy; data.shape = 'DISK'; data.size = area; data.color = color
    obj = bpy.data.objects.new(data.name, data); studio.objects.link(obj); obj.location = P(position); obj.rotation_euler = (P((0, 6, 0)) - obj.location).to_track_quat('-Z', 'Y').to_euler()
scene.world.use_nodes = True; background = scene.world.node_tree.nodes.get('Background'); background.inputs['Color'].default_value = (.13, .16, .20, 1); background.inputs['Strength'].default_value = .5
scene.render.engine = 'CYCLES'; scene.cycles.samples = 32; scene.cycles.use_denoising = True; scene.cycles.max_bounces = 4
scene.view_settings.view_transform = 'AgX'; scene.render.resolution_x = 1800; scene.render.resolution_y = 1200; scene.render.resolution_percentage = 100; scene.render.image_settings.file_format = 'PNG'; scene.render.use_stamp = False
scene.render.filepath = str(OUT / 'combined-preview.png'); bpy.ops.render.render(write_still=True)
scene.render.filepath = '//combined-preview.png'; bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
raw = (OUT / 'rides-v1.glb').read_bytes(); length = struct.unpack_from('<I', raw, 12)[0]; gltf = json.loads(raw[20:20 + length])
assert all('TEXCOORD_0' in primitive['attributes'] and 'NORMAL' in primitive['attributes'] for m in gltf['meshes'] for primitive in m['primitives'])
report = {'stage': 'style-review-only; not yet integrated or user-approved', 'collection': 'ASSET_RIDES', 'source': 'rides-v1.blend', 'glb': 'rides-v1.glb', 'triangles_evaluated_instances': triangles, 'triangles_unique_meshes': sum(len(mesh.loop_triangles) for mesh in unique_meshes.values()), 'mesh_objects': len(parts), 'unique_meshes': len(unique_meshes), 'materials': len(gltf.get('materials', [])), 'images': len(gltf.get('images', [])), 'glb_bytes': (OUT / 'rides-v1.glb').stat().st_size, 'blender': bpy.app.version_string, 'coordinate_conversion': 'park(x,y,z) -> Blender(x,-z,y); export Y-up', 'roots': ['ride-ferris', 'ride-carousel', 'ride-pirate', 'ride-coaster'], 'pivots': ['ferris-wheel-pivot', 'ferris-cabin-0..7 (keep_upright)', 'carousel-rotor', 'carousel-horse-0..7', 'pirate-swing', 'pirate-hull', 'coaster-cart-0..3'], 'seat_empty_count': len(markers), 'textures': ['rides_basecolor.png', 'rides_orm.png', 'rides_normal.png'], 'uv_export': 'UV0 and NORMAL present on every exported primitive; packed image PBR atlas', 'previous_cabinet_source_reused': 'assets/park/ferris-cabinet.glb', 'preview': 'combined-preview.png'}
report['pirate_first_person_eye_checks'] = pirate_eye_checks
report['ferris_cabins_upright'] = True
report['glb_sha256'] = hashlib.sha256(raw).hexdigest()
report['linked_assemblies'] = {'ferris_cabins': 8, 'carousel_horses': 8, 'coaster_cars': 4}
report['motion_stage'] = 'Static style pose; distinct editable pivots/hip anchors retained, no runtime ride animation baked.'
report['park_bounds_by_ride'] = {}
bpy.context.view_layer.update()
for name in report['roots']:
    corners = [obj.matrix_world @ Vector(corner) for obj in collection.objects[name].children_recursive if obj.type == 'MESH' for corner in obj.bound_box]
    values = [(p.x, p.z, -p.y) for p in corners]
    report['park_bounds_by_ride'][name] = {'minimum_xyz': [min(p[a] for p in values) for a in range(3)], 'maximum_xyz': [max(p[a] for p in values) for a in range(3)]}
(OUT / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
print('RIDES_PRODUCTION_REPORT', json.dumps(report), flush=True)
