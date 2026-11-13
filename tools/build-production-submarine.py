"""Lost-kingdom sightseeing submarine; original editable modelling and PBR runtime template."""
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
OUT = BASE / 'assets' / 'production' / 'submarines-v1'
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene; scene.unit_settings.system = 'METRIC'
collection = bpy.data.collections.new('ASSET_OCEAN_SUBMARINE'); scene.collection.children.link(collection)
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
size = 512
yy, xx = np.mgrid[0:size, 0:size]; u = (xx * 3 / size) % 1; v = (yy * 2 / size) % 1
tile = np.minimum(xx * 3 // size, 2) + (yy * 2 // size) * 3
noise = np.random.default_rng(50741).normal(0, 1, (size, size))
broad = np.sin(u * 13 + np.sin(v * 8)) * np.cos(v * 17 - u * 5)
palette = [('#172126', (.09, .12, .13), .49, .88), ('#6d5032', (.32, .225, .14), .61, .88), ('#57252e', (.055, .19, .17), .70, .04), ('#5b3c24', (.24, .14, .075), .80, 0), ('#777b73', (.40, .42, .38), .88, 0), ('#c1b28c', (.62, .56, .40), .76, .02)]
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


base_image = image('submarine_basecolor', color_data, 'sRGB'); orm_image = image('submarine_orm', orm_data, 'Non-Color'); normal_image = image('submarine_normal', normal_data, 'Non-Color')
materials = []
for index, name in enumerate(['Submarine_Blackened_Iron', 'Submarine_Dark_Aged_Copper', 'Submarine_Oxblood_Leather_Enamel', 'Submarine_Old_Walnut', 'Submarine_Grey_Limestone', 'Submarine_Worn_Ivory']):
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

# Complete new vehicle, authored here rather than exported from former JS parts.
body = empty('submarine-body')
propeller = empty('submarine-propeller', (0, -.55, 4.57))
glow = bpy.data.materials.new('Submarine_Controlled_Seafoam'); glow.use_nodes = True; glow.use_backface_culling = True
g = glow.node_tree.nodes.get('Principled BSDF'); g.inputs['Base Color'].default_value = (.08, .25, .19, 1)
g.inputs['Roughness'].default_value = .4; g.inputs['Emission Color'].default_value = (.18, .8, .56, 1); g.inputs['Emission Strength'].default_value = .8
glass = bpy.data.materials.new('Submarine_Clear_Glass'); glass.use_nodes = True; glass.surface_render_method = 'DITHERED'; glass.use_backface_culling = False
g = glass.node_tree.nodes.get('Principled BSDF'); g.inputs['Base Color'].default_value = (.22, .43, .42, 1); g.inputs['Roughness'].default_value = .17; g.inputs['Metallic'].default_value = .08; g.inputs['Alpha'].default_value = .045
# No transmission node: a single thin alpha shell, not refractive opaque passes.

profiles = [(-4.65,.08,.15),(-4.35,.70,.49),(-3.5,1.35,.85),(-2,1.69,1.04),(0,1.8,1.1),(2,1.67,1.02),(3.45,1.30,.8),(4.15,.68,.47),(4.5,.12,.16)]
vertices, faces = [], []
for z,w,h in profiles:
    for j in range(25):
        a=j/24*math.pi; vertices.append((w*math.cos(a),-.23-h*math.sin(a),z))
for r in range(len(profiles)-1):
    for j in range(24):
        a=r*25+j;faces.append((a,a+1,a+26,a+25))
faces.extend([tuple(range(24,-1,-1)),tuple(range((len(profiles)-1)*25,len(profiles)*25))])
mesh('Sculpted_limestone_pressure_hull',vertices,faces,stone,body)
# Separate longitudinal walnut floor planks have real thickness and bevels.
for i in range(11):
    x=(i-5)*.285; length=7.7*math.sqrt(max(.01,1-(x/1.73)**2))
    block('Cabin_walnut_deck',(x,-.26,0),(.276,.09,length),wood,body,.014)
for side in [-1,1]:
    outline=[(side*w,-.18,z)for z,w,h in profiles]
    curved('Swept_copper_gunwale',outline,.067,copper,body,80)
    curved('Lower_iron_keel_belt',[(side*w*.86,-.62,z)for z,w,h in profiles],.043,iron,body,72)
    # Deliberate curved seams and wave engraving remain below seated eye level.
    for z,w,h in profiles[1:-1]:
        tube('Hull_transverse_plate_seam',[(w*math.cos(j/24*math.pi),-.235-h*math.sin(j/24*math.pi),z)for j in range(25)],.014,iron,body)
    for z0 in [-2.55,-.85,.85,2.55]:
        for band in [0,1]:
            pts=[(side*(1.68+.018*math.cos(k/26*math.pi)), -.40-band*.18+.06*math.sin(k/26*math.tau),z0-.56+k/26*1.12)for k in range(27)]
            tube('Incised_brass_tide_scroll',pts,.013,copper,body)
        # Portholes low in the solid hull, with separate metal rim and inset.
        sphere('Inset_aged_teal_porthole',(side*1.64,-.63,z0),(.035,.16,.19),wine,body,16,8)
        tube('Riveted_porthole_rim',[(side*1.68,-.63+.19*math.sin(k/28*math.tau),z0+.22*math.cos(k/28*math.tau))for k in range(28)],.024,copper,body,closed=True)
        for k in range(8):
            a=k/8*math.tau;sphere('Porthole_copper_rivet',(side*1.70,-.63+.23*math.sin(a),z0+.26*math.cos(a)),(.027,.027,.027),copper,body,8,5)
    # Narrow fins also leave clearance at the tightest oblique passing bend.
    fin=[(side*1.12,-.63,2.4),(side*2.10,-.62,3.36),(side*1.95,-.62,3.8),(side*.9,-.62,3.95)]
    thick=fin+[(x,y-.075,z)for x,y,z in fin]
    mesh('Swept_stabilizer_fin',thick,[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)],iron,body,.025)
    tube('Fin_copper_leading_edge',fin[:2],.033,copper,body)

# Five structural ribs land BETWEEN seat rows. No metal crosses a passenger's
# outward horizontal eye ray (local eye y=.89, rows -2.55/-0.85/.85/2.55).
for z in [-3.42,-1.7,0,1.7,3.42]:
    section=math.sqrt(1-(z/4.25)**2)
    for dz in [-.035,.035]:
        tube('Forged_canopy_arch',[(1.72*section*math.cos(k/40*math.pi),-.15+1.93*section*math.sin(k/40*math.pi),z+dz)for k in range(41)],.026,copper,body)
    for side in [-1,1]:
        x=side*1.72*section
        sphere('Arch_foot_cast_collar',(x,-.11,z),(.095,.105,.085),iron,body,12,6)
        sphere('Arch_foot_rivet',(x,0,z),(.038,.038,.038),copper,body,8,5)
curved('Canopy_crown_spine',[(0,-.15+1.93*math.sqrt(max(0,1-(z/4.25)**2)),z)for z in [-4.2,-3.5,-2,0,2,3.5,4.2]],.042,iron,body,80)
verts,fs=[],[]
for r in range(15):
    theta=.012+(math.pi/2-.012)*r/14
    for j in range(48):
        a=j/48*math.tau;verts.append((1.72*math.cos(a)*math.sin(theta),-.15+1.93*math.cos(theta),4.25*math.sin(a)*math.sin(theta)))
for r in range(14):
    for j in range(48):
        a=r*48+j;b=r*48+(j+1)%48;fs.append((a,b,b+48,a+48))
mesh('Thin_single_shell_observation_glazing',verts,fs,glass,body)

# Seats share the exact old hip anchors and outward orientation; backrests sit
# towards the center aisle, never in a passenger's outward field of view.
seat_manifest=[]
for i in range(8):
    side=1 if i%2 else -1;x=side*.6;z=-2.55+(i//2)*1.7;yaw=-math.pi/2 if side>0 else math.pi/2
    seat=empty('ride-seat-template-'+str(i),(x,.23,z),body,True);seat.rotation_euler.z=yaw
    seat_manifest.append({'index':i,'position':{'x':x,'y':.23,'z':z},'yaw':yaw})
    sphere('Individual_teal_leather_seat',(x,.14,z),(.34,.095,.36),wine,body,20,10)
    sphere('Shaped_padded_backrest',(x-side*.29,.46,z),(.085,.31,.32),wine,body,20,10)
    for dz in [-.29,.29]:
        beam('Seat_cast_pedestal',(x-side*.19,-.21,z+dz),(x-side*.19,.35,z+dz),.028,iron,body)
        tube('Curved_chair_arm',[(x-side*.20,.48,z+dz),(x,.48,z+dz),(x+side*.19,.42,z+dz)],.025,copper,body)
    tube('Restrained_copper_lap_rail',[(x+side*.23,.40,z-.28),(x+side*.34,.46,z-.20),(x+side*.34,.46,z+.20),(x+side*.23,.40,z+.28)],.022,iron,body)
    for dz in [-.23,.23]:sphere('Backrest_button',(x-side*.185,.46,z+dz),(.025,.025,.025),copper,body,8,5)

# Bow heraldry and tail machinery: real thickness, hollow propeller guard,
# curved blade profiles and asymmetric pitch rather than rectangles.
sphere('Bow_bronze_medallion',(0,-.17,-4.50),(.26,.24,.075),copper,body,24,12)
for k in range(5):
    a=(k-2)*.26
    curved('Bow_kingdom_filigree',[(math.sin(a)*.14,-.18,-4.58),(math.sin(a)*.32,-.38,-4.42),(math.sin(a)*.44,-.56,-4.11)],.023,iron,body,20)
for side in [-1,1]:
    sphere('Recessed_bow_lamp_housing',(side*.48,-.10,-4.12),(.19,.14,.13),iron,body,16,8)
    sphere('Controlled_teal_bow_lamp',(side*.48,-.10,-4.23),(.12,.085,.025),glow,body,16,8)
    tube('Interior_low_level_guide_light',[(side*1.51,-.03,z)for z in [-2.8,-1.5,0,1.5,2.8]],.012,glow,body)
beam('Propeller_drive_shaft',(0,-.55,3.93),(0,-.55,4.71),.13,iron,body,20)
ring('Propeller_protective_cowl',.51,-.55,4.57,copper,body,.048,48)
sphere('Spinner_hub',(0,0,.035),(.15,.15,.18),copper,propeller,20,10)
blade_outline=[(.10,-.02),(.25,-.20),(.49,-.15),(.47,.02),(.33,.17),(.16,.13)]
for k in range(3):
    a=k/3*math.tau;pts=[]
    for zz in [-.035,.035]:
        for x,y in blade_outline:pts.append((x*math.cos(a)-y*math.sin(a),x*math.sin(a)+y*math.cos(a),zz+.09*x))
    n=len(blade_outline);fs=[tuple(range(n-1,-1,-1)),tuple(range(n,n*2))]+[(j,(j+1)%n,(j+1)%n+n,j+n)for j in range(n)]
    mesh('Curved_pitched_propeller_blade',pts,fs,copper,propeller,.015)
fin=[(-.045,-.31,3.25),(-.045,.62,4.08),(-.045,.70,4.38),(-.045,-.37,4.38)]
verts=fin+[(.045,y,z)for x,y,z in fin]
mesh('Dorsal_rudder',verts,[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)],iron,body,.025)

# Real UVs with per-material atlas islands. Linked source meshes stay editable.
seen=set()
for obj in parts:
    bpy.ops.object.select_all(action='DESELECT');obj.select_set(True);bpy.context.view_layer.objects.active=obj
    if obj.type=='CURVE':bpy.ops.object.convert(target='MESH')
    for modifier in list(obj.modifiers):bpy.ops.object.modifier_apply(modifier=modifier.name)
    if obj.data.as_pointer() in seen:continue
    seen.add(obj.data.as_pointer());bm=bmesh.new();bm.from_mesh(obj.data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(obj.data);bm.free()
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=.02);bpy.ops.object.mode_set(mode='OBJECT')
    idx=int(obj.data.materials[0].get('atlas_tile',0));tx,ty=idx%3,idx//3
    for uv in obj.data.uv_layers.active.data:uv.uv.x=(tx+.035+uv.uv.x*.93)/3;uv.uv.y=(ty+.035+uv.uv.y*.93)/2
    obj.data.calc_loop_triangles()
bpy.context.view_layer.update();bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'editable.blend'))
runtime=bpy.data.collections.new('RUNTIME_SUBMARINE');scene.collection.children.link(runtime);report_parts=[]
for key,source in [('body',body),('propeller',propeller)]:
    source.name='source-submarine-'+key;parent=bpy.data.objects.new('submarine-'+key,None);runtime.objects.link(parent);buckets={}
    for original in list(source.children):
        if original.type!='MESH':continue
        data=original.data.copy();data.transform(source.matrix_world.inverted()@original.matrix_world)
        obj=bpy.data.objects.new('Runtime_piece',data);runtime.objects.link(obj);buckets.setdefault(data.materials[0].name,[]).append(obj)
    for name,items in buckets.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in items:obj.select_set(True)
        bpy.context.view_layer.objects.active=items[0]
        if len(items)>1:bpy.ops.object.join()
        obj=bpy.context.view_layer.objects.active;obj.name='submarine-'+key+'-'+name;obj.parent=parent;obj.data.calc_loop_triangles()
    report_parts.append({'key':key,'meshes':len(parent.children),'triangles':sum(len(o.data.loop_triangles)for o in parent.children)})
bpy.ops.object.select_all(action='DESELECT')
for obj in runtime.all_objects:obj.select_set(True)
public=BASE/'assets/park/production-submarine.glb'
bpy.ops.export_scene.gltf(filepath=str(public),export_format='GLB',use_selection=True,export_apply=True,export_materials='EXPORT',export_texcoords=True,export_normals=True,export_lights=False,export_cameras=False,export_animations=False)
raw=public.read_bytes();doc=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
assert all('NORMAL'in p['attributes']and'TEXCOORD_0'in p['attributes']for m in doc['meshes']for p in m['primitives'])
bounds=[obj.matrix_world@Vector(corner)for obj in parts for corner in obj.bound_box]
dimensions={'width':max(p.x for p in bounds)-min(p.x for p in bounds),'height':max(p.z for p in bounds)-min(p.z for p in bounds),'length':max(p.y for p in bounds)-min(p.y for p in bounds)}
report={'stage':'runtime integration review','source':'editable.blend','runtime':'assets/park/production-submarine.glb','sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'parts':report_parts,'materials':len(doc['materials']),'embedded_images':len(doc['images']),'seats':seat_manifest,'glass':'One alpha .045 shell; no transmission; runtime forceSinglePass/depthWrite=false','dimensions_metres':dimensions,'geometry_origin':'New Blender-authored hull/arch/chair/propeller geometry; previous JS model not imported'}
(OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print('SUBMARINE_RUNTIME_READY',json.dumps(report_parts),flush=True)

# Single same-camera source review; no review floor/lights are exported or saved.
runtime.hide_render=True;runtime.hide_viewport=True
bpy.ops.mesh.primitive_plane_add(size=200);floor=bpy.context.object;floor.name='REVIEW_ONLY_floor';floor.location.z=-1.38
mat=bpy.data.materials.new('REVIEW_ONLY_slate');mat.diffuse_color=(.055,.075,.085,1);floor.data.materials.append(mat)
bpy.ops.object.camera_add(location=P((10,6.8,-12)));camera=bpy.context.object;camera.rotation_euler=(P((0,.2,0))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO';camera.data.ortho_scale=13;scene.camera=camera
for name,pos,energy,size0,color in [('Key',(4,9,-6),1500,7,(1,.83,.63)),('Fill',(-7,5,1),1800,8,(.48,.73,1)),('Rim',(2,5,7),1800,5,(.45,1,.83))]:
    data=bpy.data.lights.new('REVIEW_'+name,'AREA');data.energy=energy;data.shape='DISK';data.size=size0;data.color=color;obj=bpy.data.objects.new(data.name,data);scene.collection.objects.link(obj);obj.location=P(pos);obj.rotation_euler=(P((0,0,0))-obj.location).to_track_quat('-Z','Y').to_euler()
scene.world.use_nodes=True;scene.world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.12,.17,.21,1);scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.4
scene.render.engine='CYCLES';scene.cycles.samples=24;scene.cycles.use_denoising=True;scene.render.resolution_x=1600;scene.render.resolution_y=1100;scene.render.resolution_percentage=100;scene.view_settings.view_transform='AgX';scene.render.image_settings.file_format='PNG';scene.render.filepath=str(OUT/'submarine-review.png');bpy.ops.render.render(write_still=True)
print('SUBMARINE_REVIEW_READY',flush=True)

