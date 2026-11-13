"""Build and inspect one original Blender street-lantern style sample, not a game scene."""
import bpy
import bmesh
import json
import math
import struct
from pathlib import Path
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
import numpy as np

OUT = Path(__file__).resolve().parents[1] / 'assets' / 'production' / 'lantern-v1'
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1
model = bpy.data.collections.new('LANTERN_V1_EDITABLE')
scene.collection.children.link(model)
parts = []


def move_collection(obj, collection):
    for old in list(obj.users_collection):
        old.objects.unlink(obj)
    collection.objects.link(obj)


def finish(obj, name, mat, smooth=True):
    obj.name = name
    move_collection(obj, model)
    obj.data.materials.append(mat)
    if smooth:
        for face in obj.data.polygons:
            face.use_smooth = True
    parts.append(obj)
    return obj


# These three real image atlases are the complete export material system.
# Six tiles contain original deterministic stone, iron, copper, glass and wick data.
size = 512
rng = np.random.default_rng(507112)
yy, xx = np.mgrid[0:size, 0:size]
tile_x = np.minimum((xx * 3 // size), 2)
tile_y = yy * 2 // size
u = (xx * 3 / size) % 1
v = (yy * 2 / size) % 1
noise = rng.normal(0, 1, (size, size))
broad = np.sin(u * 12 + np.sin(v * 9)) * np.cos(v * 14 - u * 4)
base = np.ones((size, size, 4), dtype=np.float32)
orm = np.ones_like(base)
height = np.zeros((size, size), dtype=np.float32)
palette = [
    ((0.40, 0.415, 0.39), .86, 0),
    ((0.075, 0.090, 0.095), .42, .92),
    ((0.30, 0.20, 0.115), .61, .9),
    ((0.66, 0.70, 0.65), .17, 0),
    ((1.0, .67, .18), .30, 0),
    ((.24, .26, .25), .7, 0),
]
for index, (rgb, rough, metal) in enumerate(palette):
    mask = (tile_x + tile_y * 3) == index
    variation = 1 + broad * (.065 if index < 3 else .012) + noise * (.018 if index < 3 else .006)
    for channel in range(3):
        base[:, :, channel][mask] = np.clip(rgb[channel] * variation[mask], 0, 1)
    if index == 0:
        height[mask] = (broad * .05 + noise * .014)[mask]
    elif index == 1:
        height[mask] = (np.sin(u * 180 + v * 5) * .002 + noise * .003)[mask]
    elif index == 2:
        # Roof petals use real longitudinal U/V: oxidation gathers unevenly
        # below, while seams and the eave are worn by handling and runoff.
        seam_wear = np.exp(-np.minimum(u, 1 - u) * 45)
        eave_wear = np.exp(-v * 32)
        wear = np.maximum(seam_wear, eave_wear) * .64
        streak = np.clip(.5 + np.sin(u * 17 + np.sin(v * 5) * .8) * .35 + np.sin(u * 5 - v * 12) * .25 - .45, 0, 1)
        patina = streak * (.2 + .8 * (1 - v)) * .8
        brush = np.sin(u * 250 + v * 9 + np.sin(v * 50) * .7)
        for channel, tone in enumerate([.105, .19, .165]):
            field = base[:, :, channel]
            worn = [0.47, 0.34, 0.20][channel]
            field[mask] = ((field * (1 - patina) + tone * patina) * (1 - wear) + worn * wear + brush * .003)[mask]
        height[mask] = (noise * .002 + np.sin(u * 43) * np.cos(v * 31) * .008 + brush * .0015)[mask]
    orm[:, :, 0][mask] = 1
    orm[:, :, 1][mask] = np.clip(rough + broad[mask] * .025 + noise[mask] * .009, .1, 1)
    orm[:, :, 2][mask] = metal
    if index == 2:
        orm[:, :, 1][mask] = np.clip(.60 + streak[mask] * .16 + brush[mask] * .018 - wear[mask] * .24, .32, .8)
dy, dx = np.gradient(height)
normal = np.ones_like(base)
norm = np.stack([-dx * 9, -dy * 9, np.ones_like(height)], axis=-1)
norm /= np.linalg.norm(norm, axis=-1, keepdims=True)
normal[:, :, :3] = norm * .5 + .5


def image(name, array, color_space):
    img = bpy.data.images.new(name, width=size, height=size, alpha=True)
    img.colorspace_settings.name = color_space
    img.pixels.foreach_set(np.clip(array, 0, 1).astype(np.float32).ravel())
    img.filepath_raw = str(OUT / (name + '.png'))
    img.file_format = 'PNG'
    img.save()
    img.pack()
    img.filepath = '//' + name + '.png'
    return img


color_image = image('lantern_basecolor', base, 'sRGB')
orm_image = image('lantern_orm', orm, 'Non-Color')
normal_image = image('lantern_normal', normal, 'Non-Color')
material_tiles = {}


def pbr(name, tile, alpha=1, emission=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True
    mat.diffuse_color = (*palette[tile][0], alpha)
    material_tiles[mat.name] = tile
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes.get('Principled BSDF')
    tex = nodes.new('ShaderNodeTexImage'); tex.image = color_image; tex.label = 'Exported base color atlas'
    packed = nodes.new('ShaderNodeTexImage'); packed.image = orm_image; packed.label = 'Exported R=AO G=roughness B=metallic'
    split = nodes.new('ShaderNodeSeparateColor')
    links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    links.new(packed.outputs['Color'], split.inputs['Color'])
    links.new(split.outputs['Green'], bsdf.inputs['Roughness'])
    links.new(split.outputs['Blue'], bsdf.inputs['Metallic'])
    nt = nodes.new('ShaderNodeTexImage'); nt.image = normal_image
    nm = nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = .38
    links.new(nt.outputs['Color'], nm.inputs['Color']); links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    bsdf.inputs['Alpha'].default_value = alpha
    bsdf.inputs['IOR'].default_value = 1.46
    if alpha < 1:
        try:
            mat.surface_render_method = 'BLENDED'
        except (AttributeError, TypeError):
            pass
        mat.use_backface_culling = True
    if emission:
        links.new(tex.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = emission
    return mat


stone = pbr('01_Old_grey_limestone', 0)
iron = pbr('02_Blackened_wrought_iron', 1)
copper = pbr('03_Dark_aged_copper', 2)
glass = pbr('04_Thin_clear_lantern_panes', 3, .045)
amber = pbr('05_Controlled_amber_filament', 4, emission=1.7)


def bevel(obj, width, segments=2):
    mod = obj.modifiers.new('Manufactured edge thickness', 'BEVEL')
    mod.width = width; mod.segments = segments


def block(name, location, dimensions, mat, edge=.01):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object; obj.scale = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    finish(obj, name, mat, False)
    if edge:
        bevel(obj, edge)
    return obj


def lathe(name, profile, mat, sides=24, fluting=0):
    vertices, faces = [], []
    for r, z in profile:
        for j in range(sides):
            angle = j / sides * math.tau
            rr = r + (fluting * math.cos(angle * 8) if .45 < z < 2.75 else 0)
            vertices.append((rr * math.cos(angle), rr * math.sin(angle), z))
    for i in range(len(profile) - 1):
        for j in range(sides):
            a = i * sides + j; b = i * sides + (j + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    mesh = bpy.data.meshes.new(name); mesh.from_pydata(vertices, [], faces); mesh.update()
    obj = bpy.data.objects.new(name, mesh); scene.collection.objects.link(obj)
    return finish(obj, name, mat)


def curve(name, coordinates, mat, radius=.014, resolution=3):
    data = bpy.data.curves.new(name, 'CURVE'); data.dimensions = '3D'; data.resolution_u = resolution
    data.bevel_depth = radius; data.bevel_resolution = 1; data.use_fill_caps = True
    spline = data.splines.new('BEZIER'); spline.bezier_points.add(len(coordinates) - 1)
    for p, co in zip(spline.bezier_points, coordinates):
        p.co = co; p.handle_left_type = p.handle_right_type = 'AUTO'
    obj = bpy.data.objects.new(name, data); scene.collection.objects.link(obj)
    obj.data.materials.append(mat); move_collection(obj, model); parts.append(obj)
    return obj


def rivet(name, position, radius=.018, mat=copper):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=4, radius=radius, location=position)
    return finish(bpy.context.object, name, mat)


block('Stone_plinth_lower_chamfer', (0, 0, .07), (.57, .57, .14), stone, .035)
block('Stone_plinth_upper_rebate', (0, 0, .17), (.45, .45, .08), stone, .018)
lathe('Iron_flared_anchor_pedestal', [(0, .19), (.172, .19), (.175, .225), (.147, .25), (.13, .32), (.107, .39), (.09, .45), (.082, .5), (0, .5)], iron)
lathe('Eight_flute_tapered_iron_shaft', [(.082, .43), (.077, .55), (.071, .7), (.064, 1.2), (.057, 1.8), (.052, 2.3), (.048, 2.65), (.055, 2.75), (.07, 2.8)], iron, 32, .004)
for z, r, h in [(.29, .142, .035), (.48, .087, .025), (1.02, .072, .026), (2.5, .062, .025), (2.76, .075, .038)]:
    lathe('Copper_shaft_collar_' + str(z), [(r - .01, z - h), (r, z - h), (r + .003, z - h * .5), (r + .003, z + h * .5), (r, z + h), (r - .01, z + h)], copper)
for x in [-.15, .15]:
    for y in [-.15, .15]:
        rivet('Pedestal_anchor_bolt', (x, y, .218), .019, iron)

# Four real scroll brackets connect the narrowed shaft to the lantern's bottom cup.
for side in range(4):
    a = side * math.pi / 2
    points = [(0, 2.61), (.13, 2.73), (.255, 2.91), (.23, 3.005), (.14, 2.98), (.145, 2.9), (.205, 2.93)]
    curve('Forged_acanthus_scroll_' + str(side), [(r * math.cos(a), r * math.sin(a), z) for r, z in points], iron, .017, 4)
    rivet('Scroll_pinned_copper_terminal', (.205 * math.cos(a), .205 * math.sin(a), 2.93), .022)
lathe('Copper_lower_lantern_cup', [(0, 2.78), (.072, 2.78), (.075, 2.84), (.14, 2.92), (.195, 2.98), (.21, 3.03), (.205, 3.07), (.17, 3.08), (0, 3.08)], copper, 24)
lathe('Black_vented_lantern_floor', [(0, 3.055), (.19, 3.055), (.195, 3.075), (.19, 3.105), (0, 3.105)], iron, 24)


def housing_radius(t):
    return .185 + .12 * math.sin(t * math.pi / 2) ** .78


for panel in range(6):
    a = (panel / 6 + 1 / 12) * math.tau
    coordinates = [(housing_radius(t) * math.cos(a), housing_radius(t) * math.sin(a), 3.09 + t * .66) for t in [0, .24, .62, 1]]
    curve('Thick_hexagonal_iron_frame_' + str(panel), coordinates, iron, .013, 5)
    for z, r in [(3.12, .198), (3.715, .302)]:
        rivet('Frame_copper_through_rivet', (r * math.cos(a), r * math.sin(a), z), .012)
    vertices, faces = [], []
    for row in range(6):
        t = row / 5; r = housing_radius(t) - .008; z = 3.11 + t * .61
        for col in range(6):
            u = col / 5
            b = a + math.tau / 6
            x = r * ((1 - u) * math.cos(a) + u * math.cos(b))
            y = r * ((1 - u) * math.sin(a) + u * math.sin(b))
            bow = math.sin(u * math.pi) * .012
            middle = a + math.pi / 6; x += math.cos(middle) * bow; y += math.sin(middle) * bow
            vertices.append((x, y, z))
    for row in range(5):
        for col in range(5):
            i = row * 6 + col; faces.append((i, i + 1, i + 7, i + 6))
    mesh = bpy.data.meshes.new('Gently_curved_glass_panel'); mesh.from_pydata(vertices, [], faces); mesh.update()
    obj = bpy.data.objects.new('Thin_curved_glass_pane_' + str(panel), mesh); scene.collection.objects.link(obj); finish(obj, obj.name, glass)
    thick = obj.modifiers.new('Glass_sheet_real_thickness_3mm', 'SOLIDIFY'); thick.thickness = .003
    # Pointed Gothic arch in each face, with actual wire/metal depth.
    middle = a + math.pi / 6; tangent = Vector((-math.sin(middle), math.cos(middle), 0)); normal = Vector((math.cos(middle), math.sin(middle), 0))
    arch = []
    for offset, z in [(-.105, 3.16), (-.1, 3.45), (-.06, 3.61), (0, 3.69), (.06, 3.61), (.1, 3.45), (.105, 3.16)]:
        t = max(0, min(1, (z - 3.09) / .66))
        c = normal * (housing_radius(t) * math.cos(math.pi / 6) + .013) + tangent * offset; arch.append((c.x, c.y, z))
    curve('Copper_pointed_pane_arch_' + str(panel), arch, copper, .0085, 3)

# Six swept roof petals, with a scalloped thick eave and raised seam ridges.
profile = [(.365, 3.742), (.375, 3.775), (.345, 3.845), (.27, 3.925), (.17, 3.99), (.078, 4.045), (.032, 4.09)]
for petal in range(6):
    a = (petal / 6 + 1 / 12) * math.tau
    vertices, faces = [], []
    for row, (r, z) in enumerate(profile):
        for col in range(7):
            u = col / 6; angle = a + u * math.pi / 3
            relief = math.sin(u * math.pi) * .018 * math.sin(row / (len(profile) - 1) * math.pi)
            vertices.append(((r + relief) * math.cos(angle), (r + relief) * math.sin(angle), z - .012 * math.sin(u * math.pi) * (1 - row / 6)))
    for row in range(len(profile) - 1):
        for col in range(6):
            i = row * 7 + col; faces.append((i, i + 1, i + 8, i + 7))
    mesh = bpy.data.meshes.new('Swept_copper_roof_petal'); mesh.from_pydata(vertices, [], faces); mesh.update()
    obj = bpy.data.objects.new('Sculpted_roof_petal_' + str(petal), mesh); scene.collection.objects.link(obj); finish(obj, obj.name, copper)
    thick = obj.modifiers.new('Roof_sheet_thickness_12mm', 'SOLIDIFY'); thick.thickness = .012
    bevel(obj, .004, 1)
    curve('Raised_roof_petal_seam_' + str(petal), [(r * math.cos(a), r * math.sin(a), z) for r, z in profile], copper, .008, 3)
lathe('Iron_crown_finial', [(0, 4.065), (.035, 4.065), (.04, 4.09), (.027, 4.12), (.013, 4.155), (0, 4.2)], iron, 16)

# Open burner, wick and two physically modelled warm filament hairpins.
lathe('Copper_burner_socket', [(0, 3.102), (.064, 3.102), (.065, 3.14), (.052, 3.165), (.038, 3.18), (.029, 3.205), (0, 3.205)], copper, 16)
lathe('Black_wick_insulator', [(0, 3.20), (.026, 3.20), (.023, 3.26), (0, 3.26)], iron, 12)
for angle in [0, math.pi / 2]:
    coordinates = []
    for r, z in [(-.024, 3.25), (-.03, 3.43), (-.015, 3.5), (.015, 3.5), (.03, 3.43), (.024, 3.25)]:
        coordinates.append((r * math.cos(angle), r * math.sin(angle), z))
    curve('Actual_amber_filament_hairpin', coordinates, amber, .008, 6)

# Apply exportable construction, preserve named editable parts, and UV every surface.
for obj in parts:
    bpy.ops.object.select_all(action='DESELECT'); obj.select_set(True); bpy.context.view_layer.objects.active = obj
    if obj.type == 'CURVE':
        bpy.ops.object.convert(target='MESH')
    for mod in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bm = bmesh.new(); bm.from_mesh(obj.data); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces)); bm.to_mesh(obj.data); bm.free()
    if obj.name.startswith('Sculpted_roof_petal_'):
        petal_index = int(obj.name.rsplit('_', 1)[-1]); start_angle = (petal_index / 6 + 1 / 12) * math.tau
        uv_layer = obj.data.uv_layers.new(name='Petal_seam_and_runoff_UV')
        for loop in obj.data.loops:
            co = obj.data.vertices[loop.vertex_index].co; angle = math.atan2(co.y, co.x)
            while angle < start_angle - .01:
                angle += math.tau
            uv_layer.data[loop.index].uv = (max(0, min(1, (angle - start_angle) / (math.pi / 3))), max(0, min(1, (co.z - 3.73) / .37)))
    else:
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.025)
        bpy.ops.object.mode_set(mode='OBJECT')
    tile = material_tiles[obj.data.materials[0].name]; tx, ty = tile % 3, tile // 3
    for uv in obj.data.uv_layers.active.data:
        uv.uv.x = (tx + .04 + uv.uv.x * .92) / 3
        uv.uv.y = (ty + .04 + uv.uv.y * .92) / 2
    obj.data.calc_loop_triangles()

export_parts = []
for mat in [stone, iron, copper, glass, amber]:
    bpy.ops.object.select_all(action='DESELECT'); copies = []
    for obj in parts:
        if obj.data.materials[0] != mat:
            continue
        copy = obj.copy(); copy.data = obj.data.copy(); scene.collection.objects.link(copy); copy.select_set(True); copies.append(copy)
    bpy.context.view_layer.objects.active = copies[0]; bpy.ops.object.join()
    joined = bpy.context.object; joined.name = 'RUNTIME_' + mat.name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); export_parts.append(joined)
bpy.ops.object.select_all(action='DESELECT')
for obj in export_parts:
    obj.select_set(True)
glb_path = OUT / 'lantern-v1.glb'
bpy.ops.export_scene.gltf(filepath=str(glb_path), export_format='GLB', use_selection=True, export_apply=True, export_texcoords=True, export_normals=True, export_materials='EXPORT', export_cameras=False, export_lights=False, export_yup=True)
for obj in export_parts:
    mesh = obj.data; bpy.data.objects.remove(obj, do_unlink=True); bpy.data.meshes.remove(mesh)
triangles = sum(len(obj.data.loop_triangles) for obj in parts)
corners = [obj.matrix_world @ Vector(corner) for obj in parts for corner in obj.bound_box]
minimum = [min(v[axis] for v in corners) for axis in range(3)]; maximum = [max(v[axis] for v in corners) for axis in range(3)]
assert triangles <= 20000, triangles
assert glb_path.stat().st_size <= 2 * 1024 * 1024, glb_path.stat().st_size
assert 4.1 <= maximum[2] - minimum[2] <= 4.3
assert all(obj.data.uv_layers.active and len(obj.data.uv_layers.active.data) == len(obj.data.loops) for obj in parts)

# Studio objects never participate in the GLB. Day/night pairs use identical cameras.
studio = bpy.data.collections.new('PREVIEW_STUDIO_NOT_EXPORTED'); scene.collection.children.link(studio)
bpy.ops.mesh.primitive_plane_add(size=200)
floor = bpy.context.object; floor.name = 'STUDIO_ground'; move_collection(floor, studio)
floor_mat = bpy.data.materials.new('STUDIO_ground_only'); floor_mat.use_nodes = True
floor_mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = (.045, .052, .055, 1)
floor_mat.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value = .85; floor.data.materials.append(floor_mat)
bpy.ops.object.camera_add(location=(4.8, -6.7, 3.5)); camera = bpy.context.object; camera.name = 'STUDIO_same_camera_day_night'; move_collection(camera, studio)
scene.camera = camera; camera.data.lens = 56


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()


lights = []
for name, location, power, size, color in [
    ('Broad_key', (3, -4, 6), 1000, 4, (1, .85, .68)),
    ('Cool_fill', (-3, -1, 4.2), 650, 3, (.55, .7, 1)),
    ('Edge_rim', (2, 3, 5), 1250, 3, (.7, .82, 1)),
]:
    data = bpy.data.lights.new('STUDIO_' + name, 'AREA'); data.energy = power; data.shape = 'DISK'; data.size = size; data.color = color
    obj = bpy.data.objects.new('STUDIO_' + name, data); studio.objects.link(obj); obj.location = location; aim(obj, (0, 0, 2.5)); lights.append(obj)
core_data = bpy.data.lights.new('STUDIO_filament_light_not_exported', 'POINT'); core_data.energy = 3; core_data.color = (1, .45, .13); core_data.shadow_soft_size = .055
core_light = bpy.data.objects.new(core_data.name, core_data); studio.objects.link(core_light); core_light.location = (0, 0, 3.39)
scene.world.use_nodes = True
background = scene.world.node_tree.nodes.get('Background')
scene.render.engine = 'CYCLES'; scene.cycles.samples = 48; scene.cycles.use_denoising = True; scene.cycles.max_bounces = 5; scene.cycles.transparent_max_bounces = 6
scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_mode = 'RGBA'
scene.render.film_transparent = False; scene.view_settings.view_transform = 'AgX'
scene.render.use_stamp = False
render_records = []


def lighting(night):
    factors = [.18, .27, .30] if night else [1, 1, 1]
    for obj, base_power, factor in zip(lights, [1000, 650, 1250], factors):
        obj.data.energy = base_power * factor
    background.inputs['Color'].default_value = (.018, .024, .045, 1) if night else (.20, .24, .29, 1)
    background.inputs['Strength'].default_value = .25 if night else .55
    core_data.energy = 7 if night else 1.0
    scene.view_settings.exposure = .15 if night else 0


for close in [False, True]:
    camera.location = (1.7, -2.35, 3.9) if close else (4.8, -6.7, 3.5)
    camera.data.lens = 65 if close else 56; aim(camera, (0, 0, 3.48) if close else (0, 0, 2.07))
    scene.render.resolution_x = 1200 if close else 1000; scene.render.resolution_y = 1200 if close else 1400; scene.render.resolution_percentage = 100
    for night in [False, True]:
        lighting(night)
        filename = ('close' if close else 'full') + ('-night.png' if night else '-day.png')
        scene.render.filepath = str(OUT / filename)
        print('LANTERN_RENDER_BEGIN', filename, flush=True)
        bpy.ops.render.render(write_still=True)
        render_records.append({'file': filename, 'camera': list(camera.location), 'target': [0, 0, 3.48] if close else [0, 0, 2.07], 'lens_mm': camera.data.lens, 'night': night})

camera.location = (4.8, -6.7, 3.5); camera.data.lens = 56; aim(camera, (0, 0, 2.07)); lighting(False)
scene.render.resolution_x = 1000; scene.render.resolution_y = 1400
scene.render.filepath = '//full-day.png'
bpy.context.view_layer.update()
projected = [world_to_camera_view(scene, camera, corner) for corner in corners]
frame_margins = {'top': 1 - max(p.y for p in projected), 'bottom': min(p.y for p in projected), 'left': min(p.x for p in projected), 'right': 1 - max(p.x for p in projected)}
assert min(frame_margins['top'], frame_margins['bottom']) >= .08, frame_margins
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'lantern-v1.blend'))
raw = glb_path.read_bytes(); chunk_length = struct.unpack_from('<I', raw, 12)[0]; gltf = json.loads(raw[20:20 + chunk_length])
gltf_triangles = sum(gltf['accessors'][primitive['indices']]['count'] // 3 for mesh in gltf['meshes'] for primitive in mesh['primitives'])
assert all('TEXCOORD_0' in primitive['attributes'] for mesh in gltf['meshes'] for primitive in mesh['primitives'])
assert len(gltf.get('materials', [])) <= 5
assert len(gltf.get('meshes', [])) == 5
assert all(not m.get('doubleSided', False) for m in gltf.get('materials', []) if m.get('alphaMode', 'OPAQUE') == 'OPAQUE')
report = {
    'asset': 'lantern-v1.glb', 'editable_source': 'lantern-v1.blend', 'stage': 'style-review-only; not integrated into the game',
    'blender_version': bpy.app.version_string, 'triangles_blender': triangles, 'triangles_glb': gltf_triangles,
    'editable_mesh_parts': len(parts), 'runtime_meshes_glb': len(gltf.get('meshes', [])), 'materials_glb': len(gltf.get('materials', [])), 'material_names': [m['name'] for m in gltf.get('materials', [])],
    'textures_glb': len(gltf.get('images', [])), 'texture_sources': ['lantern_basecolor.png', 'lantern_orm.png', 'lantern_normal.png'],
    'texture_resolution': [512, 512], 'uv': 'All model mesh loops have UVs; all GLB primitives contain TEXCOORD_0; material islands confined to padded atlas tiles',
    'dimensions_m_blender_xyz': [maximum[i] - minimum[i] for i in range(3)], 'origin': 'base centre at ground level; GLB is Y-up',
    'glb_bytes': glb_path.stat().st_size, 'construction': 'Chamfered stone; tapered fluted iron; four acanthus brackets; six thick curved panes; six thick swept copper roof petals; rivets and actual filament hairpins',
    'pbr_export': [{'name': m['name'], 'base_color_texture': 'baseColorTexture' in m.get('pbrMetallicRoughness', {}), 'metallic_roughness_texture': 'metallicRoughnessTexture' in m.get('pbrMetallicRoughness', {}), 'normal_texture': 'normalTexture' in m, 'alpha_mode': m.get('alphaMode', 'OPAQUE'), 'double_sided': m.get('doubleSided', False)} for m in gltf.get('materials', [])],
    'lighting': 'Preview-only studio lights; no camera or light exported. No compositor glow or bloom. Shared amber filament emission strength 1.7 in both lighting states.',
    'copper_weathering': 'Directional brushing, low irregular oxidation concentrated toward eave runoff, lighter worn petal seams and edges; roof-specific UVs preserve this alignment in GLB.',
    'renders': render_records, 'metadata': 'Source contains neutral model names and relative asset identifiers; no user name, account, or private data. PNG metadata audit is handled by the parent task.',
    'full_frame_margins_fraction': frame_margins, 'blend_default_render_size': [1000, 1400],
}
(OUT / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
print('LANTERN_PRODUCTION_REPORT', json.dumps(report), flush=True)
