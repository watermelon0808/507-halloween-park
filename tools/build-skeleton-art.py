"""Articulated test skeleton with carved orbital cavities and finger bones."""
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
OUT = BASE / 'assets' / 'production' / 'skeleton-v1'
OUT.mkdir(parents=True, exist_ok=True)
if (OUT/'editable.blend').exists()and(OUT/'report.json').exists():
    previous_report=json.loads((OUT/'report.json').read_text(encoding='utf-8'))
    if previous_report.get('grip'):raise RuntimeError('Refined Grip source exists; use refine-skeleton-grip.py instead of replacing it with the initial generator')
    baseline=previous_report.get('source_sha256')
    if baseline and hashlib.sha256((OUT/'editable.blend').read_bytes()).hexdigest()!=baseline:raise RuntimeError('Manual skeleton edits detected; preserve before rebuilding')
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene; scene.unit_settings.system = 'METRIC'
collection = bpy.data.collections.new('ASSET_SKELETON_SOLDIER'); scene.collection.children.link(collection)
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
palette = [('#172126', (.09, .12, .13), .49, .88), ('#6d5032', (.32, .225, .14), .61, .88), ('#57252e', (.35, .35, .35), .70, .04), ('#5b3c24', (.24, .14, .075), .80, 0), ('#777b73', (.40, .42, .38), .88, 0), ('#c1b28c', (.70, .66, .55), .76, .02)]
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


base_image = image('skeleton_basecolor', color_data, 'sRGB'); orm_image = image('skeleton_orm', orm_data, 'Non-Color'); normal_image = image('skeleton_normal', normal_data, 'Non-Color')
materials = []
for index, name in enumerate(['Skeleton_Blackened_Iron', 'Skeleton_Dark_Aged_Copper', 'Skeleton_Oxblood_Leather_Enamel', 'Skeleton_Old_Walnut', 'Skeleton_Grey_Limestone', 'Skeleton_Worn_Ivory']):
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

rig=empty('SOURCE_Skeleton_Rig');templates=[]
def segment(key,p=(0,0,0),parent=rig):
    obj=empty('skeleton-'+key,p,parent);obj['runtime_key']=key;templates.append(obj);return obj
def bone(name,length,radius,parent,x=0,z=0):
    profile=[(0,radius*1.35),(-.025,radius*1.45),(-.06,radius*.85),(-length*.45,radius*.75),(-length+.05,radius*.95),(-length+.02,radius*1.35),(-length,radius*1.25)]
    obj=lathe(name,profile,ivory,parent,12);obj.location=P((x,0,z));sphere(name+'_proximal',(x,-.015,z),(radius*1.45,radius*.9,radius*1.25),ivory,parent,12,8)
    return obj
def phalanx(name,a,b,r,parent):
    beam(name,a,b,r,ivory,parent,8,end_radius=r*.82);sphere(name+'_joint',a,(r*1.12,r*1.12,r*1.12),ivory,parent,10,6)

body=segment('body')
for i in range(9):
    y=1.04+i*.061;obj=lathe('Individual_cervical_and_thoracic_vertebra',[(0,.034),(.012,.045),(.034,.045),(.047,.031)],ivory,body,10);obj.location=P((0,y,.055))
for i in range(6):
    y=1.18+i*.05;width=.17-abs(i-3)*.009
    for side in[-1,1]:
        curved('Anatomical_open_rib',[(0,y,.052),(side*width*.85,y+.025,.08),(side*width,y+.015,0),(side*width*.75,y-.018,-.102),(side*.021,y-.025,-.126)],.014,ivory,body,30)
beam('Carved_sternum',(0,1.20,-.13),(0,1.46,-.13),.019,ivory,body,10)
for side in[-1,1]:
    curved('Curved_clavicle',[(side*.012,1.49,-.05),(side*.12,1.50,-.035),(side*.245,1.475,0)],.018,ivory,body,24)
    curved('Open_iliac_crest',[(side*.025,1.015,.04),(side*.10,1.095,.035),(side*.175,1.055,0),(side*.15,.95,-.035),(side*.075,.925,-.045),(side*.025,1.015,.04)],.025,ivory,body,32)
    sphere('Femoral_socket',(side*.115,.945,0),(.044,.045,.045),ivory,body,14,8)
    # Shaped two-shell shoulders, rivets and rolled perimeter.
    sphere('Black_iron_pauldron',(side*.26,1.49,.005),(.116,.065,.125),iron,body,20,12)
    curved('Pauldron_rolled_edge',[(side*.16,1.475,-.085),(side*.26,1.44,-.115),(side*.365,1.475,-.075)],.009,copper,body,24)
    for z in[-.07,.07]:sphere('Shoulder_rivet',(side*.32,1.52,z),(.010,.010,.010),copper,body,8,6)
block('Rolled_iron_belt',(0,1.04,0),(.265,.044,.145),iron,body,.018)
block('Belt_buckle_with_recess',(0,1.04,-.082),(.055,.058,.015),copper,body,.008)
block('Buckle_hollow',(0,1.04,-.093),(.028,.030,.009),iron,body,.003)
scarf=lathe('Layered_fabric_collar',[(0,.086),(.026,.092),(.046,.081),(.046,.055),(0,.055),(0,.086)],wine,body,28);scarf.location=P((0,1.52,0))
mesh('Scarf_folded_tail',[(.02,1.52,-.095),(.12,1.50,-.10),(.135,1.30,-.16),(.075,1.28,-.165),(.065,1.39,-.14)],[(0,1,2,3,4)],wine,body,.003,False)

head=segment('head',(0,1.745,0),body)
skull=sphere('Carved_cranium',(0,.035,.006),(.177,.193,.151),ivory,head,48,32)
bpy.ops.object.select_all(action='DESELECT');skull.select_set(True);bpy.context.view_layer.objects.active=skull;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
skull.data.materials.append(iron)
def cavity(name,p,scale):
    cutter=sphere(name,p,scale,iron,head,32,20)
    cutter.data=cutter.data.copy();cutter.data.materials.clear();cutter.data.materials.append(ivory);cutter.data.materials.append(iron)
    for f in cutter.data.polygons:f.material_index=1
    bpy.context.view_layer.update();bpy.context.view_layer.objects.active=skull
    mod=skull.modifiers.new(name,'BOOLEAN');mod.operation='DIFFERENCE';mod.solver='EXACT';mod.object=cutter;bpy.ops.object.modifier_apply(modifier=mod.name)
    parts.remove(cutter);bpy.data.objects.remove(cutter,do_unlink=True)
for side in[-1,1]:cavity('Deep_orbital_cavity',(side*.074,.047,-.137),(.065,.070,.114))
cavity('Nasal_bone_cavity',(0,-.027,-.141),(.029,.052,.088))
cavity('Maxillary_mouth_recess',(0,-.107,-.115),(.115,.036,.105))
for side in[-1,1]:
    curved('Zygomatic_bone_arch',[(side*.146,.020,-.102),(side*.16,-.035,-.10),(side*.118,-.068,-.142),(side*.086,-.073,-.145)],.017,ivory,head,26)
    curved('Mandible_ramus',[(side*.123,-.060,.015),(side*.123,-.13,-.038),(side*.078,-.151,-.105),(0,-.153,-.12)],.022,ivory,head,26)
for row in[0,1]:
    for i in range(8):
        x=(i-3.5)*.023;z=-.143+abs(i-3.5)*.004;y=-.087-row*.049
        tooth=block('Separated_upper_lower_tooth',(x,y,z),(.018,.027 if row==0 else .024,.029),ivory,head,.005)
for side in[-1,1]:
    # Sutures lie on the crown and back; no black patches disguise eye sockets.
    curved('Cranial_suture',[(side*.012,.222,-.01),(side*.03,.21,.06),(side*.02,.17,.118),(side*.035,.09,.15)],.0015,iron,head,20)
eyes=segment('eyes',parent=head)
eye_mat=bpy.data.materials.new('Skeleton_Accent_Eye');eye_mat.use_nodes=True;eye_mat.use_backface_culling=True
e=eye_mat.node_tree.nodes.get('Principled BSDF');e.inputs['Base Color'].default_value=(.45,.22,.06,1);e.inputs['Emission Color'].default_value=(1,.48,.12,1);e.inputs['Emission Strength'].default_value=.65
for side in[-1,1]:sphere('Inset_orbital_ember',(side*.074,.047,-.086),(.013,.016,.012),eye_mat,eyes,16,10)

upper=segment('upper-arm',(.255,1.445,0),body);bone('Humerus_with_condyles',.29,.025,upper)
fore=segment('forearm',(0,-.29,0),upper)
bone('Radius',.27,.013,fore,-.015,0);bone('Ulna',.27,.014,fore,.015,.008)
for i in range(4):
    x=(i-1.5)*.018
    phalanx('Metacarpal',(x*.65,-.272,-.004),(x,-.324,-.005),.0075,fore)
    phalanx('Proximal_finger',(x,-.324,-.005),(x,-.350,-.022),.0068,fore)
    phalanx('Middle_finger',(x,-.350,-.022),(x,-.340,-.045),.0058,fore)
    phalanx('Distal_finger',(x,-.340,-.045),(x,-.316,-.045),.0050,fore)
phalanx('Thumb_metacarpal',(-.022,-.281,-.004),(-.044,-.302,-.012),.008,fore)
phalanx('Thumb_proximal',(-.044,-.302,-.012),(-.038,-.327,-.034),.0068,fore)
phalanx('Thumb_distal',(-.038,-.327,-.034),(-.020,-.322,-.044),.0057,fore)
socket=empty('hand-socket',(0,-.305,-.005),fore,True)
thigh=segment('thigh',(.115,.94,0),body);bone('Femur_with_knee_condyles',.45,.034,thigh)
shin=segment('shin',(0,-.45,0),thigh);bone('Tibia',.4425,.026,shin,-.012,0);bone('Fibula',.4425,.013,shin,.025,.009)
boot=lathe('Tapered_iron_ankle_cuff',[(-.49,.060),(-.475,.073),(-.32,.067),(-.28,.059)],iron,shin,20)
bootmesh=mesh('Sculpted_sabaton',[(sx*w,y,z)for z,w,y in[(-.18,.065,-.477),(-.15,.076,-.39),(.06,.065,-.36),(.085,.055,-.47)]for sx in[-1,1]],[(0,1,3,2),(2,3,5,4),(4,5,7,6),(6,7,1,0),(0,2,4,6),(1,7,5,3)],iron,shin,.007,False)
block('Grounded_boot_sole',(0,-.4825,-.047),(.15,.015,.27),iron,shin,.006)
for y in[-.34,-.39]:ring('Boot_copper_clasp',.069,y,0,copper,shin,.006,24).rotation_euler.x=math.pi/2
# Clasps are horizontal at the ankle, so translate after rotating local rings.
for obj in list(shin.children):
    if obj.name.startswith('Boot_copper_clasp'):
        y=-.34 if obj.name.endswith('clasp')else-.39;obj.data.transform(Matrix.Translation(P((0,-y,0))));obj.location=P((0,y,0))

# UV processing preserves multi-material Boolean cavity faces.
seen=set()
for obj in parts:
    bpy.ops.object.select_all(action='DESELECT');obj.select_set(True);bpy.context.view_layer.objects.active=obj
    if obj.type=='CURVE':bpy.ops.object.convert(target='MESH')
    if obj.data.users>1:obj.data=obj.data.copy()
    for mod in list(obj.modifiers):bpy.ops.object.modifier_apply(modifier=mod.name)
    bm=bmesh.new();bm.from_mesh(obj.data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(obj.data);bm.free()
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=.018);bpy.ops.object.mode_set(mode='OBJECT')
    for face in obj.data.polygons:
        mat=obj.data.materials[face.material_index];idx=int(mat.get('atlas_tile',0));tx,ty=idx%3,idx//3
        for li in face.loop_indices:uv=obj.data.uv_layers.active.data[li].uv;uv.x=(tx+.03+uv.x*.94)/3;uv.y=(ty+.03+uv.y*.94)/2
    obj.data.calc_loop_triangles()
def mirror(source,parent,p):
    obj=source.copy();collection.objects.link(obj);obj.parent=parent;obj.location=P(p);obj.scale.x=-1;obj['assembly_instance']=True
    def children(src,dst):
        for child in src.children:
            c=child.copy();c.data=child.data;collection.objects.link(c);c.parent=dst;children(child,c)
    children(source,obj);return obj
mirror(upper,body,(-.255,1.445,0));mirror(thigh,body,(-.115,.94,0))
bpy.context.view_layer.update();bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'editable.blend'))
runtime=bpy.data.collections.new('RUNTIME_SKELETON');scene.collection.children.link(runtime);report_parts=[]
for source in templates:
    key=source['runtime_key'];source.name='source-skeleton-'+key;target=empty('runtime-temporary')
    collection.objects.unlink(target);runtime.objects.link(target);target.name='skeleton-'+key;buckets={}
    for original in source.children:
        if original.type!='MESH':continue
        data=original.data.copy();data.transform(source.matrix_world.inverted()@original.matrix_world);obj=bpy.data.objects.new('Runtime_piece',data);runtime.objects.link(obj);buckets.setdefault(tuple(m.name for m in data.materials),[]).append(obj)
    for names,objects in buckets.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in objects:obj.select_set(True)
        bpy.context.view_layer.objects.active=objects[0]
        if len(objects)>1:bpy.ops.object.join()
        obj=bpy.context.view_layer.objects.active;obj.name='skeleton-'+key+'-'+names[0];obj.parent=target;obj.data.calc_loop_triangles()
    report_parts.append({'key':key,'meshes':len(target.children),'triangles':sum(len(o.data.loop_triangles)for o in target.children)})
bpy.ops.object.select_all(action='DESELECT')
for obj in runtime.all_objects:obj.select_set(True)
public=BASE/'assets/park/skeleton-soldier.glb';bpy.ops.export_scene.gltf(filepath=str(public),export_format='GLB',use_selection=True,export_apply=True,export_materials='EXPORT',export_texcoords=True,export_normals=True,export_lights=False,export_cameras=False,export_animations=False)
raw=public.read_bytes();doc=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
report={'stage':'authored export under review','source':'editable.blend','source_sha256':hashlib.sha256((OUT/'editable.blend').read_bytes()).hexdigest(),'runtime':'assets/park/skeleton-soldier.glb','sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'parts':report_parts,'materials':len(doc['materials']),'images':len(doc['images']),'rig':{'feet':0,'front':'-Z','head':1.745,'shoulder':1.445,'upperArm':.29,'forearm':.27,'handSocket':[0,-.305,-.005],'hip':.94,'thigh':.45,'shin':.4425},'scope':'One shared test skeleton, not the reserved twenty-character/costume system','detail':'True Boolean orbital/nasal/mouth recesses, separate jaw and teeth, carved zygomatic arches, five articulated-looking rigid fingers per hand'}
(OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');print('SKELETON_EXPORT_READY',json.dumps(report_parts),flush=True)
runtime.hide_render=True;runtime.hide_viewport=True
bpy.ops.mesh.primitive_plane_add(size=200);ground=bpy.context.object;ground.location.z=-.008;mat=bpy.data.materials.new('REVIEW_floor');mat.diffuse_color=(.08,.10,.12,1);ground.data.materials.append(mat)
bpy.ops.object.camera_add();cam=bpy.context.object;scene.camera=cam
lamps=[]
for col,power in[((1,.85,.66),220),((.50,.70,1),170)]:
    data=bpy.data.lights.new('REVIEW_area','AREA');data.energy=power;data.size=3;obj=bpy.data.objects.new(data.name,data);scene.collection.objects.link(obj);lamps.append(obj)
scene.world.use_nodes=True;scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.35
scene.render.engine='CYCLES';scene.cycles.samples=24;scene.cycles.use_denoising=True;scene.render.resolution_x=1200;scene.render.resolution_y=1300;scene.render.resolution_percentage=100;scene.view_settings.view_transform='AgX';scene.render.image_settings.file_format='PNG'
for name,p,target,scale in[('front',(2.6,1.8,-4),(0,1,0),2.3),('back',(-2.2,1.7,4),(0,1,0),2.3),('skull-close',(.45,1.86,-1),(0,1.75,0),.68),('hand-close',(.55,1.08,-.65),(.255,.85,-.02),.25)]:
    cam.location=P(p);cam.rotation_euler=(P(target)-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.type='ORTHO';cam.data.ortho_scale=scale
    for lamp,delta in zip(lamps,[(2,2,-3),(-2,2,2)]):lamp.location=P(tuple(target[i]+delta[i]for i in range(3)));lamp.rotation_euler=(P(target)-lamp.location).to_track_quat('-Z','Y').to_euler()
    scene.render.filepath=str(OUT/(name+'.png'));bpy.ops.render.render(write_still=True)
print('SKELETON_REVIEW_READY',flush=True)

