"""New authored highland challenges and cooperative tidal relic; no legacy mesh import."""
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
OUT = BASE / 'assets' / 'production' / 'legacy-adventures-v1'
OUT.mkdir(parents=True, exist_ok=True)
if (OUT/'editable.blend').exists() and (OUT/'report.json').exists():
    previous=json.loads((OUT/'report.json').read_text(encoding='utf-8'))
    if previous.get('source_sha256')!=hashlib.sha256((OUT/'editable.blend').read_bytes()).hexdigest():
        raise RuntimeError('Editable source has changed since generation; preserve manual edits and create a new version')
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene; scene.unit_settings.system = 'METRIC'
collection = bpy.data.collections.new('ASSET_LEGACY_ADVENTURES'); scene.collection.children.link(collection)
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


base_image = image('adventure_basecolor', color_data, 'sRGB'); orm_image = image('adventure_orm', orm_data, 'Non-Color'); normal_image = image('adventure_normal', normal_data, 'Non-Color')
materials = []
for index, name in enumerate(['Adventure_Blackened_Iron', 'Adventure_Dark_Aged_Copper', 'Adventure_Oxblood_Leather_Enamel', 'Adventure_Old_Walnut', 'Adventure_Grey_Limestone', 'Adventure_Worn_Ivory']):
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
        mod = obj.modifiers.new('Rounded_cast_edge', 'BEVEL'); mod.width = edge; mod.segments = 1; bpy.context.view_layer.objects.active = obj; bpy.ops.object.modifier_apply(modifier=mod.name)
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

contract=BASE/'output/legacy-adventure-layout.json'
if contract.exists():(OUT/'layout-contract.json').write_bytes(contract.read_bytes())
layout=json.loads((OUT/'layout-contract.json').read_text(encoding='utf-8'))
runtime_parts=[];norms={};moving=[]
def part(key,p=(0,0,0),norm=(1,1,1),parent=None):
    obj=empty('adventure-'+key,p,parent);obj['runtime_key']=key;obj['normalization']=list(norm);runtime_parts.append(obj);norms[key]=norm;return obj
def lit(name,color,energy=.65):
    m=bpy.data.materials.new(name);m.use_nodes=True;m.use_backface_culling=True
    g=m.node_tree.nodes.get('Principled BSDF');g.inputs['Base Color'].default_value=(*color,1);g.inputs['Emission Color'].default_value=(*color,1);g.inputs['Emission Strength'].default_value=energy;g.inputs['Roughness'].default_value=.45
    return m
inlay=lit('Adventure_Lit_Inlay',(.35,.7,.6));amber=lit('Adventure_Controlled_Amber',(.72,.34,.08),.8)
ghostmat=bpy.data.materials.new('Adventure_Spectral_Cloth');ghostmat.use_nodes=True;ghostmat.surface_render_method='DITHERED';ghostmat.use_backface_culling=True
g=ghostmat.node_tree.nodes.get('Principled BSDF');g.inputs['Base Color'].default_value=(.50,.65,.57,1);g.inputs['Roughness'].default_value=.8;g.inputs['Alpha'].default_value=.72;g.inputs['Emission Color'].default_value=(.10,.25,.18,1);g.inputs['Emission Strength'].default_value=.3

def circle(name,r,y,mat,parent,width=.026,count=48):
    return tube(name,[(r*math.cos(i/count*math.tau),y,r*math.sin(i/count*math.tau))for i in range(count)],width,mat,parent,closed=True)
def stone_disc(name,r,h,parent,mat=stone):
    return lathe(name,[(0,0),(0,r-.07),(.04,r),(h-.04,r),(h,r-.07),(h,0)],mat,parent,40)
def emblem(element,parent,y=0,z=.045,s=.5,mat=inlay):
    # Sculpted curves with depth, not canvas symbols or copied line geometry.
    if element=='water':
        for k in [-1,0,1]:curved('Tide_glyph',[(x*s,(k*.36+math.sin(x*4)*.13)*s+y,z)for x in [-1,-.7,-.4,0,.4,.7,1]],.028*s,mat,parent,24)
    elif element=='lightning':
        tube('Lightning_glyph',[(.35*s,y+.8*s,z),(-.25*s,y+.05*s,z),(.25*s,y+.05*s,z),(-.35*s,y-.8*s,z)],.055*s,mat,parent)
    else:
        curved('Flame_glyph',[(-.4*s,y-.55*s,z),(-.6*s,y-.05*s,z),(-.05*s,y+.8*s,z),(.1*s,y+.05*s,z),(.4*s,y+.3*s,z),(.5*s,y-.3*s,z),(0,y-.65*s,z),(-.4*s,y-.55*s,z)],.045*s,mat,parent,36)
def obelisk(name,p,parent,height=2.1,width=.65,mat=stone):
    x,y,z=p;w=width
    mesh(name,[(x+sx*w*f,y+h,z+sz*w*f)for h,f in [(0,1),(.16,1.06),(height-.30,.72),(height,.06)]for sx,sz in[(-1,-1),(1,-1),(1,1),(-1,1)]],[(r*4+j,r*4+(j+1)%4,(r+1)*4+(j+1)%4,(r+1)*4+j)for r in range(3)for j in range(4)]+[(0,3,2,1),(12,13,14,15)],mat,parent,.025,False)

# Seven complete outdoor arenas retain the original walkable plane and clearance.
qstatic=part('quest-static')
for ix in range(9):
    for iz in range(7):block('Maze_worn_courtyard_floor',((ix-4)*1.84,-.095,-214.25+(iz-3)*1.93),(1.80,.18,1.89),stone,qstatic,.025)
for q in layout['QUESTS']:
    if q['id']=='maze':continue
    c=q['center'];group=empty('Source_arena_'+q['id'],(c['x'],0,c['z']),qstatic)
    for ix in range(10):
        for iz in range(9):
            x=(ix-4.5)*1.9;z=(iz-4)*1.86
            block('Worn_courtyard_sett',(x,-.095,z),(1.86,.18,1.82),stone,group,.025)
    for side in [-1,1]:
        for z in [-7.8,7.8]:
            obelisk('Carved_boundary_finial',(side*9.2,0,z),group,2.4,.24)
            circle('Finial_turned_cap',.21,2.18,copper,empty('Finial_cap',(side*9.2,0,z),group))
            sphere('Restrained_finial_lens',(side*9.2,2.39,z),(.09,.10,.09),amber,group,12,6)
    # Low coping outside gameplay area; the entrance stays wide open.
    for side in [-1,1]:
        block('Courtyard_carved_edge',(side*9.45,.10,0),(.18,.20,16.8),copper,group,.035)
    block('Courtyard_north_edge',(0,.10,-8.35),(19,.20,.18),copper,group,.035)
    # Freestanding weathered wayboard, explicitly outside the central approach.
    for side in [-1,1]:beam('Noticeboard_support',(side*2.8,0,8.9),(side*2.8,2.7,8.9),.065,iron,group)
    block('Carved_noticeboard',(0,2.6,8.9),(5.8,.8,.14),wood,group,.06)
    for x in[-2.6,2.6]:curved('Notice_scroll',[(x,2.2,8.9),(x*.9,3,8.9),(x*.65,3.05,8.9)],.028,copper,group,20)

# Sculpted ring has real triangular braces, rivets and pierced inner ribs.
ringpart=part('quest-ring',norm=(1.25,1.25,1.25))
ring('Forged_jump_ring',1.40,0,0,copper,ringpart,.045,64)
ring('Inner_inlay',1.34,0,.015,inlay,ringpart,.019,64)
for k in range(12):
    a=k/12*math.tau;x,y=1.4*math.cos(a),1.4*math.sin(a)
    sphere('Ring_forged_rivet',(x,y,.035),(.044,.044,.045),iron,ringpart,8,5)
for x in[-1.42,1.42]:
    # Separate fixed support decorations exported in world coordinates below.
    pass
for q in layout['QUESTS']:
    if q['id']=='rings':
        for x,z in layout['RING_OFFSETS']:
            for side in[-1,1]:
                px=q['center']['x']+x+side*1.42;pz=q['center']['z']+z
                beam('Ring_carved_support',(px,0,pz),(px,1.7,pz),.045,iron,qstatic)
                block('Ring_support_stone_shoe',(px,.1,pz),(.30,.2,.34),stone,qstatic,.04)

# Draped apparition, shaped by asymmetric fabric folds and a scalloped hem.
ghost=part('quest-ghost');vs=[];fs=[]
for r in range(10):
    v=r/9;y=.10+v*1.22;radius=.55*(1-v*.65)
    for j in range(40):
        a=j/40*math.tau;fold=1+.10*math.cos(a*8)*(1-v);yy=y+(.10*math.cos(a*7)if r==0 else 0)
        vs.append((math.cos(a)*radius*fold,yy,math.sin(a)*radius*fold))
for r in range(9):
    for j in range(40):
        a=r*40+j;b=r*40+(j+1)%40;fs.append((a,b,b+40,a+40))
mesh('Scalloped_spectral_shroud',vs,fs,ghostmat,ghost)
sphere('Hooded_ghost_cranium',(0,1.22,0),(.30,.37,.28),ghostmat,ghost,24,12)
for side in[-1,1]:
    sphere('Hollow_spectral_eye',(side*.12,1.28,.246),(.065,.095,.035),iron,ghost,16,8)
    curved('Drifting_cloth_sleeve',[(side*.20,.98,0),(side*.52,.82,.04),(side*.67,.98,.1)],.075,ghostmat,ghost,24)
# Screens now have carved shutters, thin structural feet and curved tops.
for q in layout['QUESTS']:
    if q['id']!='ghosts':continue
    for i,(x,z)in enumerate(layout['GHOST_OFFSETS']):
        screen=empty('Carved_hideout_screen',(q['center']['x']+x+(1.7 if i%2 else-1.7),0,q['center']['z']+z),qstatic);screen.rotation_euler.z=i*.8
        block('Screen_bottom_sill',(0,.13,0),(1.25,.22,.48),stone,screen,.04)
        for side in[-1,1]:obelisk('Screen_upright',(side*.53,.18,0),screen,1.8,.075,iron)
        for k in range(5):block('Carved_shutter_slat',((k-2)*.205,1.02,0),(.18,1.55,.12),wood,screen,.025)
        curved('Screen_arched_copper_crown',[(-.62,1.6,0),(-.4,1.96,0),(0,2.08,0),(.4,1.96,0),(.62,1.6,0)],.045,copper,screen)

pad=part('quest-pad',norm=(1.2,1,1.2));stone_disc('Chiselled_memory_dais',1.2,.09,pad)
circle('Memory_dais_copper_rim',1.08,.1,copper,pad,.025)
for i in range(8):
    a=i/8*math.tau;beam('Memory_dais_inlay',(.76*math.cos(a),.105,.76*math.sin(a)),(1.02*math.cos(a),.105,1.02*math.sin(a)),.025,inlay,pad,6)
circle('Memory_inner_ring',.72,.11,inlay,pad,.02)

lantern=part('quest-lantern')
for h,r in[(-.35,.16),(-.23,.24),(.20,.23),(.31,.12)]:circle('Star_lantern_moulding',r,h,copper,lantern,.027,32)
for k in range(6):
    a=k/6*math.tau
    curved('Star_lantern_forged_rib',[(.16*math.cos(a),-.35,.16*math.sin(a)),(.25*math.cos(a),0,.25*math.sin(a)),(.12*math.cos(a),.31,.12*math.sin(a))],.022,iron,lantern,20)
sphere('Restrained_lantern_glass',(0,-.01,0),(.14,.23,.14),amber,lantern,16,10)
curved('Star_lantern_handle',[(-.10,.31,0),(-.12,.48,0),(0,.53,0),(.12,.48,0),(.10,.31,0)],.023,copper,lantern,20)

rock=part('quest-rock',norm=(.9,1.45,.9));vs=[];fs=[]
for r in range(5):
    y=-1.10+r*.55;radius=[.50,.77,.72,.62,.27][r]
    for j in range(10):
        a=j/10*math.tau+.08*r;rr=radius*(1+.13*math.sin(j*4.7+r));vs.append((rr*math.cos(a),y,rr*math.sin(a)))
for r in range(4):
    for j in range(10):a=r*10+j;b=r*10+(j+1)%10;fs.append((a,b,b+10,a+10))
fs.extend([tuple(range(9,-1,-1)),tuple(range(40,50))]);mesh('Fractured_seal_monolith',vs,fs,stone,rock,.018,False)
curved('Monolith_luminous_fissure',[(-.05,1.12,.28),(.1,.60,.63),(-.14,.18,.73),(.06,-.37,.69),(-.1,-.95,.5)],.016,inlay,rock,30)
for y in[-.75,.55]:circle('Ancient_seal_iron_binding',.69,y,iron,rock,.04,32)
debris=part('quest-debris');mesh('Authored_rubble_chip',[(-.28,-.19,-.2),(.31,-.12,-.16),(.15,.24,-.12),(-.24,.16,.16),(.24,.06,.22),(-.04,-.23,.16)],[(0,1,2),(0,2,3),(0,3,5),(1,4,2),(2,4,3),(3,4,5),(0,5,1),(1,5,4)],stone,debris,0,False)

# Altar assembly: open carved bowl, stepped plinth and individually curved fins.
altar_static=empty('Element_altar_base',(133,0,-183),qstatic)
lathe('Three_step_altar_plinth',[(0,0),(0,1.4),(.12,1.4),(.18,1.23),(.30,1.23),(.36,1.03),(.55,1.03),(.61,.78),(1.10,.54),(1.12,0)],stone,altar_static,48)
for k in range(6):
    a=k/6*math.tau
    curved('Altar_bowl_flying_rib',[(.5*math.cos(a),.65,.5*math.sin(a)),(.86*math.cos(a),1.08,.86*math.sin(a)),(.75*math.cos(a),1.32,.75*math.sin(a))],.055,copper,altar_static,24)
core=part('quest-altar-core',norm=(1.6,1.6,1.6))
mesh('Faceted_elemental_reliquary',[(math.cos(j/6*math.tau)*r,y,math.sin(j/6*math.tau)*r)for y,r in[(-.46,0),(-.20,.35),(.22,.35),(.52,0)]for j in range(6)],[(r*6+j,r*6+(j+1)%6,(r+1)*6+(j+1)%6,(r+1)*6+j)for r in range(3)for j in range(6)],inlay,core,0,False)
ar=part('quest-altar-ring',norm=(.9,.9,.9));ring('Element_armillary_frame',1.0,0,0,copper,ar,.032,64)
for k in range(12):a=k/12*math.tau;sphere('Armillary_index_stud',(math.cos(a),math.sin(a),0),(.04,.04,.04),inlay,ar,8,5)

# Maze wall is a single material-batched tile reused by the existing InstancedMesh.
wall=part('quest-maze-wall',norm=(1.5,2.2,1.5))
for r in range(5):
    for col in range(2):
        x=(col-.5)*.75
        block('Maze_five_course_stone',(x,-1.1+(r+.5)*.43,0),(.73,.412,1.46),stone,wall,.025)
block('Maze_chamfered_coping',(0,1.04,0),(1.49,.12,1.49),stone,wall,.035)
mr=part('quest-maze-rune');stone_disc('Runic_pickup_medallion',.30,.08,mr,copper)
emblem('lightning',mr,.05,.12,.25)
portal=part('quest-portal',norm=(.6,.8,.6));ring('Carved_exit_arch',.80,0,0,copper,portal,.06,64);ring('Exit_inner_rune_inlay',.73,0,.015,inlay,portal,.025,64)
arrow=part('quest-arrow',norm=(.26,.65,.26));mesh('Sculpted_wayfinding_spike',[(-.16,-.22,-.12),(.16,-.22,-.12),(.16,-.22,.12),(-.16,-.22,.12),(0,.35,0)],[(0,3,2,1),(0,1,4),(1,2,4),(2,3,4),(3,0,4)],copper,arrow,.01,False)

# Tidal relic: authored architectural spaces, not copies of prototype boxes.
rstatic=part('relic-static');rx=layout['RELIC']['x'];floor=-90;ceiling=-81
sections=[(8,-14,10,-90),(-14,-40,10,-96),(-40,-86,10,-90),(-86,-114,13,-90),(-114,-126,10,-90)]
for south,north,hw,bottom in sections:
    depth=south-north;cz=(south+north)/2
    for side in[-1,1]:
        block('Structural_tidal_wall',(rx+side*(hw+.33),(bottom+ceiling)/2,cz),(.66,ceiling-bottom,depth),stone,rstatic,.05)
        block('Continuous_wall_plinth',(rx+side*(hw-.08),bottom+.26,cz),(.26,.52,depth),iron,rstatic,.04)
        block('Stepped_wall_cornice',(rx+side*(hw-.12),ceiling-.22,cz),(.38,.44,depth),stone,rstatic,.05)
    block('Ceiling_coffer_backing',(rx,ceiling+.2,cz),(hw*2,.4,depth),iron,rstatic,.02)
    # Real individual chamfered tiles, deliberate joints and worn edges.
    n=math.ceil(depth/2)
    for iz in range(n):
        zz=north+(iz+.5)*depth/n
        for ix in range(int(hw)):
            block('Hand_laid_relic_floor',(rx-hw+1+ix*2,bottom-.13,zz),(1.96,.24,depth/n-.04),stone,rstatic,.028)
    for zz in range(math.ceil(north+2),math.floor(south),6):
        for side in[-1,1]:
            x=rx+side*(hw-.30)
            # Built-up pilaster profiles stay in the legacy wall-side margin.
            col=empty('Tidal_fluted_pilaster',(x,bottom,zz),rstatic)
            lathe('Pilaster_stepped_base',[(0,0),(0,.39),(.14,.39),(.22,.30),(.40,.30),(.45,.24)],stone,col,16)
            beam('Pilaster_shaft',(0,.4,0),(0,ceiling-bottom-.65,0),.23,stone,col,12,end_radius=.19)
            for y,w in[(ceiling-bottom-.65,.29),(ceiling-bottom-.36,.34)]:block('Carved_capital',(0,y,0),(w*2,.22,.65),copper,col,.035)
            # Recess relief facing the corridor, a carved lancet framed in copper.
            panel=empty('Wall_tide_relief',(rx+side*(hw-.39),bottom+3.4,zz+2.5),rstatic);panel.rotation_euler.z=-side*math.pi/2
            block('Recessed_lancet_slab',(0,0,0),(1.5,2.1,.08),iron,panel,.08)
            curved('Relief_lancet_frame',[(-.72,-1,0),(-.72,.55,0),(0,1.2,0),(.72,.55,0),(.72,-1,0)],.038,copper,panel,40)
            emblem('water',panel,-.12,.07,.5)
    # Broad vault ribs are elliptical and layered, high above the walk path.
    for zz in range(math.ceil(north+1),math.floor(south),9):
        for dz in[-.16,.16]:
            tube('Stone_vault_rib',[(rx+math.cos(k/48*math.pi)*(hw-.35),floor+1+math.sin(k/48*math.pi)*7.5,zz+dz)for k in range(49)],.11,stone,rstatic)
        block('Vault_crest_keystone',(rx,-81.55,zz),(.72,.55,.8),copper,rstatic,.06)
for z in[8.3,-126.3]:block('Relic_endwall',(rx,-85.5,z),(21.4,9,.6),stone,rstatic,.04)
for z in[-14,-40]:block('Sunken_airlock_solid_ledge',(rx,-93,z),(20,6,.16),stone,rstatic,.025)
for b in layout['RELIC_OBSTACLES']:
    x=(b['minX']+b['maxX'])/2;y=(b['minY']+b['maxY'])/2;z=(b['minZ']+b['maxZ'])/2;w=b['maxX']-b['minX'];h=b['maxY']-b['minY'];d=b['maxZ']-b['minZ']
    block('Legacy_collision_sized_sculpted_obstacle',(x,y,z),(w-.025,h,d-.025),stone,rstatic,.06)
    for yy in[b['minY']+.18,b['maxY']-.18]:block('Obstacle_carved_band',(x,yy,z),(w,.22,d),copper,rstatic,.025)
    for side in[-1,1]:beam('Obstacle_fluting',(x+side*w*.30,b['minY']+.4,z+d*.48),(x+side*w*.30,b['maxY']-.4,z+d*.48),.035,iron,rstatic)
for gate in layout['RELIC_GATES']:
    z=gate['z']
    for side in[-1,1]:
        block('Gate_jamb_foot',(rx+side*10.15,-89.72,z),(.48,.56,1.0),stone,rstatic,.05)
        block('Gate_jamb_column',(rx+side*10.15,-85.4,z),(.36,8.2,.82),copper,rstatic,.04)
    block('Portcullis_overhead_lintel',(rx,-81.27,z),(20.7,.5,1.10),stone,rstatic,.06)
gatepart=part('relic-gate',norm=(10,9,.65))
block('Massive_recessed_stone_gate',(0,0,0),(9.96,8.96,.62),stone,gatepart,.08)
for x in[-4.5,4.5]:block('Gate_raised_stile',(x,0,.33),(.28,8.5,.07),copper,gatepart,.025)
for y in[-4.1,4.1]:block('Gate_raised_rail',(0,y,.33),(9.2,.26,.07),copper,gatepart,.025)
for x in[-2.8,0,2.8]:
    curved('Deep_carved_gate_lancet',[(x-.95,-3.5,.34),(x-.95,1.9,.34),(x,3.6,.34),(x+.95,1.9,.34),(x+.95,-3.5,.34)],.07,iron,gatepart,50)
for y in[-2.5,0,2.5]:
    for x in[-4.5,4.5]:sphere('Forged_gate_rivet',(x,y,.385),(.08,.08,.025),copper,gatepart,12,6)
sigil=part('relic-gate-sigil',norm=(.45,1.1,.12));emblem('water',sigil,0,.08,.58)

for element in['water','lightning','fire']:
    tablet=part('relic-clue-'+element,norm=(.48,.72,.48))
    # Broken bevelled tablet, distinct irregular silhouette and carved inlay.
    polygon=[(-.4,-.55),(.21,-.61),(.46,-.32),(.40,.45),(.10,.61),(-.34,.51),(-.46,.12)]
    verts=[(x,y,z)for z in[-.09,.09]for x,y in polygon];n=len(polygon)
    mesh('Broken_tide_tablet',verts,[tuple(range(n-1,-1,-1)),tuple(range(n,n*2))]+[(j,(j+1)%n,(j+1)%n+n,j+n)for j in range(n)],stone,tablet,.035,False)
    emblem(element,tablet,0,.14,.40)
halo=part('relic-halo',norm=(.95,.95,.95));ring('Interlaced_reliquary_orbit',.82,0,0,copper,halo,.022,48)
for i in range(8):a=i/8*math.tau;sphere('Halo_index_light',(.82*math.cos(a),.82*math.sin(a),0),(.035,.035,.035),inlay,halo,8,5)
for rune in layout['RELIC_RUNES']:
    p=rune['position'];ped=empty('Rune_stone_pedestal',(p['x'],-90,p['z']),rstatic)
    lathe('Rune_station_moulded_plinth',[(0,0),(0,1.12),(.15,1.12),(.22,.92),(.63,.78),(.80,.82),(.90,.72),(.90,0)],stone,ped,32)
for clue in layout['RELIC_CLUES']:
    p=clue['position'];plinth=empty('Sunken_tablet_plinth',(p['x'],-96,p['z']),rstatic);stone_disc('Carved_sunken_plinth',1.15,.6,plinth)
for element in['water','lightning','fire']:
    rune=part('relic-rune-'+element,norm=(.6,.85,.3))
    obelisk('Rune_lancet_reliquary',(0,-.75,0),rune,1.6,.52,stone)
    curved('Rune_reliquary_frame',[(-.43,-.59,.53),(-.38,.40,.40),(0,.78,.08),(.38,.40,.40),(.43,-.59,.53)],.035,copper,rune,40)
    emblem(element,rune,-.05,.55,.44)
    glyph=part('relic-glyph-'+element);emblem(element,glyph,0,0,.72)
pad_rim=part('relic-pad-rim');ring('Pressure_pad_cast_rim',1,0,0,copper,pad_rim,.038,64);ring('Pressure_pad_charged_inlay',.90,0,.02,inlay,pad_rim,.018,64)
pad_charge=part('relic-pad-charge',norm=(.25,.08,.25));stone_disc('Pressure_pad_chiselled_center',.26,.075,pad_charge,copper)
for p in layout['RELIC_PADS']:
    o=empty('Pressure_plate_base',(p['position']['x'],-90,p['position']['z']),rstatic);stone_disc('Pressure_plate_moulded_base',1.1,.08,o)
for b in layout['RELIC_BEAMS']:
    for side in[-1,1]:
        o=empty('Beam_emitter_assembly',(rx+side*9.7,-90,b['z']),rstatic)
        lathe('Beam_emitter_stone_plinth',[(0,0),(0,.36),(.20,.36),(.27,.25),(2.5,.22),(2.7,.34),(2.85,.30)],stone,o,20)
        for k in range(4):
            a=k/4*math.tau;curved('Emitter_copper_finger',[(.28*math.cos(a),2.4,.28*math.sin(a)),(.40*math.cos(a),2.9,.40*math.sin(a)),(.16*math.cos(a),3.1,.16*math.sin(a))],.034,copper,o,18)
        sphere('Emitter_recessed_crystal',(0,2.78,0),(.15,.23,.15),inlay,o,12,8)

# The guardian is an articulated armoured tidal sentinel, with hollow rib-cage,
# carved stone greaves and a crown/helmet rather than a sphere and cube monster.
guard=part('relic-guard-body');guard.scale=(1,1,.72)
for side in[-1,1]:
    foot=empty('Sentinel_sabatons',(side*.85,0,.2),guard)
    sphere('Carved_stone_sabaton',(0,.35,.25),(.66,.34,.98),iron,foot,24,12)
    for k in range(4):curved('Sabatons_overlapping_armour',[(-.57,.48,-.30+k*.35),(0,.64,-.30+k*.35),(.57,.48,-.30+k*.35)],.045,copper,foot,24)
    obelisk('Sentinel_tapered_greave',(side*.85,.62,0),guard,2.05,.46,stone)
    sphere('Gilded_knee_guard',(side*.85,2.0,.43),(.49,.47,.17),copper,guard,20,10)
beam('Sentinel_exposed_spine',(0,2.35,-.30),(0,5.0,-.30),.18,iron,guard,12)
for y in[2.55,2.95,3.35,3.75,4.15,4.55]:
    for side in[-1,1]:curved('Open_sentinel_rib',[(side*.1,y,-.35),(side*1.38,y+.18,-.25),(side*1.42,y+.12,.55),(side*.48,y-.08,.82)],.11,stone,guard,24)
for y,r in[(2.2,1.05),(4.7,1.30)]:
    circle('Sentinel_waist_and_collar',r,y,copper,guard,.085)
for side in[-1,1]:
    curved('Sentinel_shoulder_harness',[(side*1.35,3.5,-.2),(side*1.5,4.5,.3),(side*.55,5.0,.4)],.12,copper,guard,30)
# Helmet cheeks curve inward around an actual recessed face cavity.
sphere('Helmet_recessed_skull',(0,5.75,0),(.88,.85,.61),iron,guard,28,16)
for side in[-1,1]:
    cheek=[(side*x,y,z)for x,y,z in[(.18,6.35,.30),(.78,6.40,.12),(1.01,5.92,.22),(.87,5.34,.48),(.44,5.18,.61),(.30,5.55,.72),(.56,5.90,.66),(.18,6.06,.60)]]
    mesh('Angular_carved_helmet_cheek',cheek+[(x,y,z-.13)for x,y,z in cheek],[tuple(range(8)),tuple(range(15,7,-1))]+[(j,(j+1)%8,(j+1)%8+8,j+8)for j in range(8)],stone,guard,.025,False)
    curved('Heavy_sentinel_brow',[(side*.08,6.12,.58),(side*.45,6.18,.65),(side*.85,6.02,.48)],.10,copper,guard,24)
    sphere('Inset_sentinel_eye',(side*.40,5.97,.63),(.18,.085,.045),inlay,guard,16,8)
    curved('Swept_crown_horn',[(side*.78,6.18,-.08),(side*1.23,6.55,-.18),(side*1.35,7.10,-.38),(side*1.12,7.38,-.48)],.09,copper,guard,30)
    for k in range(3):beam('Stone_sentinel_teeth',(side*(.18+k*.20),5.34,.62),(side*(.18+k*.20),5.10,.64),.075,ivory,guard,8,end_radius=.018)
beam('Helmet_tapered_nasal_ridge',(0,6.12,.7),(0,5.50,.72),.12,stone,guard,8,end_radius=.055)
for side,label in[(-1,'left'),(1,'right')]:
    arm=part('relic-guard-arm-'+label,(side*1.9,4.8,0),parent=guard)
    sphere('Layered_sentinel_pauldron',(side*.2,0,0),(.90,.72,.72),copper,arm,24,12)
    for k in range(3):curved('Shoulder_armour_lamella',[(side*(-.4+k*.12),-.12,.57),(side*.25,-.60-k*.15,.66),(side*.85,-.15,.43)],.07,iron,arm,24)
    beam('Visible_elbow_bone',(side*.25,-.55,0),(side*.3,-1.9,.05),.27,stone,arm,12)
    sphere('Elbow_articulation',(side*.30,-1.35,.05),(.42,.4,.42),iron,arm,20,10)
    obelisk('Sentinel_gauntlet',(side*.30,-2.55,.2),arm,1.1,.45,stone)
    for i in range(3):curved('Curved_blunt_gauntlet_finger',[(side*.30+(i-1)*.29,-2.4,.52),(side*.30+(i-1)*.29,-2.85,.80),(side*.30+(i-1)*.29,-2.9,1.04)],.105,copper,arm,20)
tail=part('relic-guard-tail');sphere('Tidal_spinal_tail_plate',(0,0,0),(1,.85,.95),stone,tail,16,10)
for side in[-1,1]:curved('Tail_engraved_copper_ridge',[(side*.75,-.15,.50),(side*.7,.40,0),(side*.4,.60,-.60)],.065,copper,tail,24)
weak=part('relic-guard-core');sphere('Cut_elemental_heart',(0,0,0),(.70,.85,.5),inlay,weak,16,10)
ring('Heart_housing_copper_ring',.71,0,.28,copper,weak,.055,40)

# Hollow wood-and-bronze reliquary chest, separately exported hinge and coins.
chest=part('relic-chest')
stone_disc('Treasure_carved_plinth',2.6,.28,chest)
for side in[-1,1]:
    block('Chest_thick_end',(side*1.20,.9,0),(.18,1.25,1.65),wood,chest,.04)
    block('Chest_front_back_panel',(0,.9,side*.75),(2.4,1.25,.16),wood,chest,.045)
block('Chest_inside_floor',(0,.33,0),(2.45,.16,1.56),wood,chest,.025)
for x in[-1,1]:
    for z in[-.85,.85]:block('Chest_riveted_corner',(x,.91,z),(.15,1.4,.07),copper,chest,.015)
for x in[-.93,.93]:
    for yy in[.42,.73,1.05,1.4]:sphere('Chest_hand_forged_nail',(x,yy,.89),(.04,.04,.025),iron,chest,10,6)
block('Chest_lock_plate',(0,1.16,.88),(.40,.48,.12),copper,chest,.07)
curved('Chest_lock_keyhole',[(0,1.26,.96),(0,1.11,.96),(.05,1.04,.96),(-.05,1.04,.96),(0,1.11,.96)],.025,iron,chest,20)
lid=part('relic-chest-lid');verts=[];fs=[]
for x in[-1.34,1.34]:
    for j in range(25):
        a=j/24*math.pi;verts.append((x,.10+.55*math.sin(a),.8+.87*math.cos(a)))
for j in range(24):fs.append((j,j+1,j+26,j+25))
fs.extend([tuple(range(24,-1,-1)),tuple(range(25,50)),(0,25,49,24)])
mesh('Barrel_vaulted_chest_lid',verts,fs,wood,lid,.025)
for x in[-1.05,1.05]:tube('Curved_lid_bronze_strap',[(x,.12+.57*math.sin(j/32*math.pi),.8+.89*math.cos(j/32*math.pi))for j in range(33)],.055,copper,lid)
for x in[-.95,.95]:beam('Visible_chest_pin_hinge',(x-.16,.02,0),(x+.16,.02,0),.085,copper,lid,12)
coin=part('relic-coin',norm=(.22,.12,.22));stone_disc('Hammered_kingdom_coin',.23,.065,coin,copper)
emblem('water',coin,.08,.10,.10,mat=ivory)

# Signs are actual Blender lettering. Runtime HUD/status text stays engine UI.
font=bpy.data.fonts.load('C:/Windows/Fonts/msyh.ttc')
for q in layout['QUESTS']:
    if q['id']=='maze':continue
    data=bpy.data.curves.new('Carved_Chinese_challenge_name','FONT');data.body=q['name'];data.align_x='CENTER';data.align_y='CENTER';data.size=.48;data.extrude=.004;data.bevel_depth=.001;data.bevel_resolution=0;data.resolution_u=3;data.font=font
    obj=bpy.data.objects.new('Challenge_title_'+q['id'],data);collection.objects.link(obj);obj.parent=qstatic;obj.location=P((q['center']['x'],2.6,q['center']['z']+9));obj.rotation_euler.x=math.pi/2;data.materials.append(ivory);parts.append(obj)

# All template geometry is UV-unwrapped. Shared modular data is processed once.
seen=set()
for obj in parts:
    bpy.ops.object.select_all(action='DESELECT');obj.select_set(True);bpy.context.view_layer.objects.active=obj
    if obj.type in{'CURVE','FONT'}:bpy.ops.object.convert(target='MESH')
    for modifier in list(obj.modifiers):bpy.ops.object.modifier_apply(modifier=modifier.name)
    if obj.data.as_pointer() in seen:continue
    seen.add(obj.data.as_pointer());bm=bmesh.new();bm.from_mesh(obj.data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(obj.data);bm.free()
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=.015);bpy.ops.object.mode_set(mode='OBJECT')
    idx=int(obj.data.materials[0].get('atlas_tile',0));tx,ty=idx%3,idx//3
    for uv in obj.data.uv_layers.active.data:uv.uv.x=(tx+.035+uv.uv.x*.93)/3;uv.uv.y=(ty+.035+uv.uv.y*.93)/2
    obj.data.calc_loop_triangles()

# Visible source assemblies include linked instances of the animated templates.
bykey={obj['runtime_key']:obj for obj in runtime_parts}
def instance(key,p,parent=qstatic,rotation=(0,0,0)):
    source=bykey[key];copy=source.copy();copy.data=None;collection.objects.link(copy);copy.name='Assembly_'+key;copy['assembly_instance']=True;copy.parent=parent;copy.location=P(p);copy.scale=(1,1,1);copy.rotation_euler=rotation
    for child in source.children:
        if child.type!='MESH':continue
        c=child.copy();c.data=child.data;collection.objects.link(c);c.parent=copy
    return copy
for q in layout['QUESTS']:
    c=q['center'];id=q['id']
    entries={'rings':('quest-ring','RING_OFFSETS',1.7),'ghosts':('quest-ghost','GHOST_OFFSETS',.5),'runes':('quest-pad','PAD_OFFSETS',.06),'lanterns':('quest-lantern','LANTERN_OFFSETS',1.15),'giant':('quest-rock','ROCK_OFFSETS',.95)}
    if id in entries:
        key,offsets,y=entries[id]
        for x,z in layout[offsets]:instance(key,(c['x']+x,y,c['z']+z))
    if id=='altar':instance('quest-altar-core',(c['x'],1.65,c['z']));instance('quest-altar-ring',(c['x'],1.65,c['z']))
for iz,row in enumerate(layout['QUEST_MAZE']['rows']):
    for ix,tile in enumerate(row):
        if tile=='#':instance('quest-maze-wall',(layout['QUEST_MAZE']['x']+(ix+.5)*1.5,1.1,layout['QUEST_MAZE']['z']+(iz+.5)*1.5))
for clue,element in zip(layout['RELIC_CLUES'],['water','lightning','fire']):
    p=clue['position'];instance('relic-clue-'+element,(p['x'],p['y'],p['z']),rstatic)
for rune in layout['RELIC_RUNES']:
    p=rune['position'];instance('relic-rune-'+rune['element'],(p['x'],-88.55,p['z']),rstatic)
for gate in layout['RELIC_GATES']:
    for side in[-1,1]:instance('relic-gate',(rx+side*5,-85.5,gate['z']),rstatic)
for pd in layout['RELIC_PADS']:
    p=pd['position'];instance('relic-pad-rim',(p['x'],-89.89,p['z']),rstatic,(-math.pi/2,0,0))
guard.location=P((530,-90,-100));instance('relic-guard-core',(0,2.77778,1.35),guard)
for i in range(5):
    copy=instance('relic-guard-tail',(0,2-i*.26,-1.2-i*.65),guard);copy.scale=(.8-i*.12,.65,.5)
chest.location=P((530,-90,-120));lid.parent=chest;lid.location=P((0,1.55,-.8))
bpy.context.view_layer.update();bpy.ops.file.pack_all();bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'editable.blend'))
print('LEGACY_EDITABLE_READY',flush=True)

runtime=bpy.data.collections.new('RUNTIME_LEGACY_ADVENTURES');scene.collection.children.link(runtime);report_parts=[]
def component_meshes(source):
    result=[]
    for obj in source.children:
        if obj.get('assembly_instance') or obj.get('runtime_key'):continue
        if obj.type=='MESH':result.append(obj)
        else:result.extend(component_meshes(obj))
    return result
for source in runtime_parts:
    key=source['runtime_key'];source.name='source-adventure-'+key
    parent=bpy.data.objects.new('adventure-'+key,None);runtime.objects.link(parent);buckets={}
    # Static assemblies retain world coords; dynamic geometry is normalized to
    # each original animation parent's default scale, preserving every trigger.
    frame=Matrix.Identity(4)if key.endswith('-static')else source.matrix_world.copy()
    sx,sy,sz=norms[key];normal=Matrix.Diagonal((1/sx,1/sz,1/sy,1))
    for original in component_meshes(source):
        data=original.data.copy();data.transform(normal@frame.inverted()@original.matrix_world)
        obj=bpy.data.objects.new('Runtime_piece',data);runtime.objects.link(obj);buckets.setdefault(data.materials[0].name,[]).append(obj)
    for name,objects in buckets.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in objects:obj.select_set(True)
        bpy.context.view_layer.objects.active=objects[0]
        if len(objects)>1:bpy.ops.object.join()
        obj=bpy.context.view_layer.objects.active;obj.name='adventure-'+key+'-'+name;obj.parent=parent;obj.data.calc_loop_triangles()
    report_parts.append({'key':key,'meshes':len(parent.children),'triangles':sum(len(o.data.loop_triangles)for o in parent.children),'normalization':list(norms[key])})
bpy.ops.object.select_all(action='DESELECT')
for obj in runtime.all_objects:obj.select_set(True)
public=BASE/'assets/park/legacy-adventures.glb'
bpy.ops.export_scene.gltf(filepath=str(public),export_format='GLB',use_selection=True,export_apply=True,export_materials='EXPORT',export_texcoords=True,export_normals=True,export_lights=False,export_cameras=False,export_animations=False)
raw=public.read_bytes();doc=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
report={'stage':'integrated art under review','source':'editable.blend','source_sha256':hashlib.sha256((OUT/'editable.blend').read_bytes()).hexdigest(),'runtime':'assets/park/legacy-adventures.glb','sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'parts':report_parts,'materials':len(doc['materials']),'images':len(doc['images']),'coverage':['challenge:'+q['id']for q in layout['QUESTS']]+['relic:'+x for x in['assembly','masonry','stage-gate','clue-tablets','pressure-pads','beam-emitter','guardian','treasure']],'engine_retained':['Water shader surfaces','Beam/attack danger VFX','Health and required-player UI pips','Chinese room/current-status dynamic UI','Dust particles'],'geometry_origin':'Fresh Blender-authored masonry, vaults, carved prop silhouettes, hollow chest and articulated sentinel. No old JS geometry imported.'}
(OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');print('LEGACY_RUNTIME_READY',len(raw),flush=True)

# Review frames isolate actual authored objects and exclude raw template stacks.
runtime.hide_render=True;runtime.hide_viewport=True
for obj in runtime_parts:
    if not obj['runtime_key'].endswith('-static')and obj not in[guard,chest,lid]and obj.parent!=guard:
        obj.hide_render=True
        for child in obj.children:child.hide_render=True
review=bpy.data.collections.new('REVIEW_ONLY');scene.collection.children.link(review)
bpy.ops.object.camera_add();camera=bpy.context.object;scene.camera=camera
for c in list(camera.users_collection):c.objects.unlink(camera)
review.objects.link(camera)
lights=[]
for name,energy,color in[('Key',2200,(.72,.84,1)),('Fill',1700,(.35,.65,.72)),('Warm',900,(1,.58,.26))]:
    data=bpy.data.lights.new('REVIEW_'+name,'AREA');data.energy=energy;data.size=10;obj=bpy.data.objects.new(data.name,data);review.objects.link(obj);lights.append(obj)
scene.world.use_nodes=True;scene.world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.08,.12,.15,1);scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.35
scene.render.engine='CYCLES';scene.cycles.samples=20;scene.cycles.use_denoising=True;scene.render.resolution_x=1600;scene.render.resolution_y=1050;scene.render.resolution_percentage=100;scene.view_settings.view_transform='AgX';scene.render.image_settings.file_format='PNG'
for name,pos,target,ortho in [('highland-rings',(-117,14,-103),(-133,0,-125),25),('highland-props',(146,8,-135),(133,1,-153),23),('relic-entry',(530,-86.3,5),(530,-86.5,-20),None),('relic-guardian',(539,-85,-87),(530,-87,-100),None),('relic-treasure',(533.2,-86.9,-117),(530,-88.8,-120),None)]:
    camera.location=P(pos);camera.rotation_euler=(P(target)-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO'if ortho else'PERSP';camera.data.ortho_scale=ortho or 20;camera.data.lens=28
    for obj,offset in zip(lights,[(4,8,4),(-7,5,-3),(3,4,-7)]):
        obj.location=P(tuple(target[i]+offset[i]for i in range(3)));obj.rotation_euler=(P(target)-obj.location).to_track_quat('-Z','Y').to_euler()
    scene.render.filepath=str(OUT/(name+'.png'));bpy.ops.render.render(write_still=True)
print('LEGACY_REVIEW_READY',flush=True)

