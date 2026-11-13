"""Original editable architecture for the approved dark-eerie park sample.

Run with the installed Blender, never imports/changes the live game assets.
Park Y-up coordinates become Blender (x, -z, y). All export materials use UVs.
"""
import bpy
import bmesh
import json
import math
import random
import struct
import zlib
from pathlib import Path
from contextlib import contextmanager
from mathutils import Vector, Matrix

BASE = Path(__file__).resolve().parents[1]
OUT = BASE / 'assets' / 'production' / 'architecture-v1'
OUT.mkdir(parents=True, exist_ok=True)
TEX = OUT / 'textures'
TEX.mkdir(exist_ok=True)
random.seed(817)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
SCENE = bpy.context.scene
ASSETS = bpy.data.collections.new('ASSET_ARCHITECTURE')
SCENE.collection.children.link(ASSETS)
PREVIEW = bpy.data.collections.new('PREVIEW_ONLY')
SCENE.collection.children.link(PREVIEW)
FRAME = (0, 0, 0)
PART = 'Architecture'
OBJECTS = []
MATERIALS = {}


def world(p):
    x, y, z = p
    cx, cz, a = FRAME
    return (cx + x * math.cos(a) + z * math.sin(a), y, cz - x * math.sin(a) + z * math.cos(a))


def coord(p):
    x, y, z = world(p)
    return Vector((x, -z, y))


@contextmanager
def frame(name, x, z, angle=0):
    global FRAME, PART
    previous, previous_part = FRAME, PART
    FRAME, PART = (x, z, angle), name
    yield
    FRAME, PART = previous, previous_part


def move_collection(obj, collection):
    for old in list(obj.users_collection):
        old.objects.unlink(obj)
    collection.objects.link(obj)


def register(obj, material, name, smooth=False):
    obj.name = PART + '__' + name
    obj['architecture_part'] = PART
    move_collection(obj, ASSETS)
    obj.data.materials.clear()
    obj.data.materials.append(material)
    if smooth:
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
    OBJECTS.append(obj)
    return obj


def bevel(obj, width=.035, segments=2):
    if not width:
        return obj
    mod = obj.modifiers.new('Rounded crafted edges', 'BEVEL')
    mod.width, mod.segments = width, segments
    return obj


def mesh(name, vertices, faces, material, edge=0, smooth=False):
    data = bpy.data.meshes.new(PART + '__' + name)
    data.from_pydata([coord(p) for p in vertices], [], faces)
    data.update()
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(data)
    bm.free()
    obj = bpy.data.objects.new(name, data)
    ASSETS.objects.link(obj)
    register(obj, material, name, smooth)
    return bevel(obj, edge)


def block(name, p, size, material, edge=.035):
    bpy.ops.mesh.primitive_cube_add(size=1, location=coord(p))
    obj = bpy.context.object
    obj.scale = (size[0], size[2], size[1])
    obj.rotation_euler.z = FRAME[2]
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    register(obj, material, name)
    return bevel(obj, edge)


def ball(name, p, scale, material, segments=14, rings=8):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=1, location=coord(p))
    obj = bpy.context.object
    obj.scale = (scale[0], scale[2], scale[1])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return register(obj, material, name, True)


def tube(name, points, radius, material, sides=6):
    points = [coord(p) for p in points]
    vertices, faces = [], []
    for i, p in enumerate(points):
        delta = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        a = delta.cross(Vector((0, 0, 1)))
        if a.length < .01:
            a = delta.cross(Vector((0, 1, 0)))
        a.normalize()
        b = delta.cross(a).normalized()
        for j in range(sides):
            angle = j / sides * math.tau
            vertices.append(p + radius * (a * math.cos(angle) + b * math.sin(angle)))
    for row in range(len(points) - 1):
        for j in range(sides):
            a = row * sides + j
            b = row * sides + (j + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    faces += [tuple(range(sides - 1, -1, -1)), tuple((len(points) - 1) * sides + j for j in range(sides))]
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    ASSETS.objects.link(obj)
    return register(obj, material, name, True)


def beam(name, a, b, radius, material):
    return tube(name, [a, b], radius, material)


def lathe(name, p, profile, material, sides=20):
    vertices, faces = [], []
    for radius, h in profile:
        for j in range(sides):
            a = j / sides * math.tau
            vertices.append((p[0] + math.cos(a) * radius, p[1] + h, p[2] + math.sin(a) * radius))
    for row in range(len(profile) - 1):
        for j in range(sides):
            a, b = row * sides + j, row * sides + (j + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    faces += [tuple(range(sides - 1, -1, -1)), tuple((len(profile) - 1) * sides + j for j in range(sides))]
    return mesh(name, vertices, faces, material, smooth=True)


def write_png(path, width, height, data):
    def chunk(kind, payload):
        return struct.pack('>I', len(payload)) + kind + payload + struct.pack('>I', zlib.crc32(kind + payload) & 0xffffffff)
    raw = b''.join(b'\0' + bytes(data[y * width * 3:(y + 1) * width * 3]) for y in range(height))
    path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 7)) + chunk(b'IEND', b''))


def texture_set(kind, size=512):
    color, rough, normal = bytearray(size * size * 3), bytearray(size * size * 3), bytearray(size * size * 3)
    heights = [0.] * (size * size)
    palette = {'stone': (86, 99, 101), 'trim': (133, 140, 133), 'slate': (38, 52, 72), 'wood': (62, 42, 38), 'copper': (73, 68, 48), 'plaster': (121, 121, 113)}
    base = palette[kind]
    for y in range(size):
        for x in range(size):
            u, v = x / size, y / size
            noise = math.sin(x * 127.1 + y * 311.7) * 43758.5453
            noise -= math.floor(noise)
            broad = math.sin(u * math.tau * 3 + math.sin(v * math.tau * 2)) * math.cos(v * math.tau * 5)
            seam, h = 1., .5
            if kind in ('stone', 'trim'):
                row = math.floor(v * 8)
                fx, fy = (u * 5 + (row % 2) * .5) % 1, v * 8 % 1
                seam = min(1., min(fx, 1 - fx, fy, 1 - fy) / .045)
                block = (math.sin(math.floor(u * 5 + row % 2 * .5) * 71.7 + row * 39.3) + 1) * .5
                variation = (.80 + block * .25 + noise * .08 + broad * .06) * (.52 + .48 * seam)
                h = seam * .55 + noise * .045 + broad * .02
                r = .88 + noise * .08
            elif kind == 'slate':
                row = math.floor(v * 10)
                fx, fy = (u * 7 + row % 2 * .5) % 1, v * 10 % 1
                seam = min(1., min(fx, 1 - fx, fy) / .05)
                variation = (.82 + noise * .16 + broad * .12) * (.5 + .5 * seam)
                h = seam * (.66 - fy * .22) + noise * .02
                r = .74 + noise * .12
            elif kind == 'wood':
                grain = math.sin(u * math.tau * 23 + math.sin(v * math.tau * 3) * 2)
                seam = min(1., min((u * 6) % 1, 1 - (u * 6) % 1) / .035)
                variation = (.88 + grain * .11 + noise * .09 + broad * .09) * (.55 + .45 * seam)
                h = seam * .5 + grain * .035
                r = .77 + noise * .12
            elif kind == 'copper':
                variation = .85 + broad * .18 + noise * .13
                h = noise * .05 + broad * .025
                r = .48 + noise * .18
            else:
                variation = .90 + broad * .10 + noise * .07
                h = noise * .06 + broad * .04
                r = .9
            i = (y * size + x) * 3
            for c in range(3):
                color[i + c] = max(0, min(255, round(base[c] * variation)))
                rough[i + c] = max(0, min(255, round(r * 255)))
            if kind == 'copper' and broad > .22:
                color[i + 1] = min(255, color[i + 1] + 19)
                color[i + 2] = min(255, color[i + 2] + 14)
            heights[y * size + x] = h
    for y in range(size):
        for x in range(size):
            dx = (heights[y * size + (x + 1) % size] - heights[y * size + (x - 1) % size]) * 1.3
            dy = (heights[((y + 1) % size) * size + x] - heights[((y - 1) % size) * size + x]) * 1.3
            n = Vector((-dx, -dy, 1)).normalized()
            i = (y * size + x) * 3
            normal[i:i + 3] = bytes(round((n[c] * .5 + .5) * 255) for c in range(3))
    images = {}
    for role, data in [('color', color), ('roughness', rough), ('normal', normal)]:
        path = TEX / f'{kind}-{role}.png'
        write_png(path, size, size, data)
        image = bpy.data.images.load(str(path), check_existing=True)
        if role != 'color':
            image.colorspace_settings.name = 'Non-Color'
        image.pack()
        images[role] = image
    return images


def material(name, color, texture_kind=None, metal=0, rough=.8, emission=None):
    mat = bpy.data.materials.new('Arch_' + name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Roughness'].default_value = rough
    if texture_kind:
        for role, image in TEXTURES[texture_kind].items():
            node = nodes.new('ShaderNodeTexImage')
            node.image, node.label = image, f'Packed UV {role}'
            if role == 'color':
                links.new(node.outputs['Color'], shader.inputs['Base Color'])
            elif role == 'roughness':
                links.new(node.outputs['Color'], shader.inputs['Roughness'])
            else:
                normal = nodes.new('ShaderNodeNormalMap')
                normal.inputs['Strength'].default_value = .28
                links.new(node.outputs['Color'], normal.inputs['Color'])
                links.new(normal.outputs['Normal'], shader.inputs['Normal'])
    if emission:
        shader.inputs['Emission Color'].default_value = (*emission, 1)
        shader.inputs['Emission Strength'].default_value = .18
    MATERIALS[name] = mat
    return mat


TEXTURES = {kind: texture_set(kind) for kind in ['stone', 'trim', 'slate', 'wood', 'copper', 'plaster']}
STONE = material('WeatheredBlueStone', (.28, .32, .33), 'stone')
TRIM = material('CarvedPaleLimestone', (.46, .49, .46), 'trim')
SLATE = material('MidnightSlate', (.05, .08, .13), 'slate')
WOOD = material('AgedWalnut', (.12, .07, .055), 'wood')
COPPER = material('OxidizedDarkBronze', (.24, .24, .15), 'copper', metal=.72)
PLASTER = material('OldCoolPlaster', (.37, .37, .34), 'plaster')
IRON = material('BlackenedWroughtIron', (.025, .035, .045), metal=.78, rough=.48)
RECESS = material('DeepWindowRecess', (.009, .014, .02), rough=.98)
WARM = material('CandleWindow', (.32, .13, .035), rough=.35, emission=(1, .35, .075))
AMBER = material('LanternAmber', (.42, .20, .055), metal=.1, rough=.32, emission=(1, .48, .12))
JADE = material('FaintSpectralGlass', (.025, .10, .105), rough=.4, emission=(.08, .32, .30))
PLUM = material('MutedOxbloodEnamel', (.15, .035, .045), metal=.15, rough=.65)
NAME_COPPER = material('InlaidNameCopper', (.48, .28, .10), metal=.72, rough=.45)


def arch_points(w, h, steps=10):
    points = [(-w / 2, 0), (-w / 2, h * .58)]
    for i in range(1, steps + 1):
        t = i / steps
        points.append((-w / 2 * (1 - t * t), (1 - t) ** 2 * h * .58 + 2 * (1 - t) * t * h * .84 + t * t * h))
    points += [(-x, y) for x, y in points[1:-1][::-1]]
    points.append((w / 2, 0))
    return points


def prism(name, p, profile, depth, mat, edge=0):
    n = len(profile)
    vertices = [(p[0] + x, p[1] + y, p[2] + z) for z in [-depth / 2, depth / 2] for x, y in profile]
    faces = [tuple(range(n - 1, -1, -1)), tuple(range(n, n * 2))]
    faces += [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    return mesh(name, vertices, faces, mat, edge)


def arch_ring(name, p, w, h, thickness=.16, depth=.18, mat=TRIM):
    inner, outer = arch_points(w, h), arch_points(w + thickness * 2, h + thickness * 1.6)
    n = len(inner)
    vertices = []
    for z in [-depth / 2, depth / 2]:
        vertices += [(p[0] + x, p[1] + y, p[2] + z) for x, y in inner]
        vertices += [(p[0] + x, p[1] + y - thickness * .4, p[2] + z) for x, y in outer]
    faces = []
    for i in range(n):
        j = (i + 1) % n
        faces += [(i, j, n + j, n + i), (2*n+i, 3*n+i, 3*n+j, 2*n+j), (i, 2*n+i, 2*n+j, j), (n+i, n+j, 3*n+j, 3*n+i)]
    return mesh(name, vertices, faces, mat, .018)


def window(wall, x, y, z, w, h, glow=WARM, bars=True, extra_wall=None):
    cutter = prism('TEMP_window_cutter', (x, y, z), arch_points(w, h), 1.5, RECESS)
    for target in [wall] + ([extra_wall] if extra_wall else []):
        bpy.context.view_layer.objects.active = target
        modifier = target.modifiers.new('True pointed arch opening', 'BOOLEAN')
        modifier.object, modifier.operation, modifier.solver = cutter, 'DIFFERENCE', 'EXACT'
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    OBJECTS.remove(cutter)
    bpy.data.objects.remove(cutter, do_unlink=True)
    prism('Inset_window_glass', (x, y + .02, z - .24), arch_points(w * .95, h * .97), .045, glow)
    arch_ring('Carved_archivolt', (x, y, z + .08), w, h, .18, .32)
    arch_ring('Bronze_inner_reveal', (x, y + .025, z + .005), w * .96, h * .975, .035, .055, COPPER)
    block('Drip_sill', (x, y - .07, z + .17), (w + .52, .16, .58), TRIM, .03)
    if bars:
        for dx in [-w * .22, 0, w * .22]:
            beam('Lead_mullion', (x + dx, y + .04, z + .055), (x + dx, y + h * (.94 if not dx else .83), z + .055), .025, IRON)
        for height in [.34, .61]:
            beam('Lead_transom', (x - w * .47, y + h * height, z + .055), (x + w * .47, y + h * height, z + .055), .022, IRON)
        for side in [-1, 1]:
            tube('Branching_tracery', [(x, y+h*.63,z+.06),(x+side*w*.21,y+h*.78,z+.06),(x+side*w*.10,y+h*.9,z+.06)], .025, IRON)


def cornice(x, z, w, d, heights):
    for y, overhang, thickness in heights:
        block('Stepped_cornice', (x, y, z), (w + overhang, thickness, d + overhang), TRIM, .025)


def finial(x, y, z, size=1):
    lathe('Pinnacle', (x, y, z), [(0,0),(.19*size,0),(.20*size,.10*size),(.11*size,.25*size),(.13*size,.34*size),(.025*size,.95*size),(0,1.10*size)], COPPER, 12)
    ball('Pinnacle_knuckle', (x, y+.37*size, z), (.16*size,.18*size,.16*size), COPPER,12,6)


def scroll(x, y, z, scale=.6, flip=1):
    points = []
    for i in range(22):
        t = i / 21
        a = t * math.tau * 1.13
        r = scale * (.85 - t * .72)
        points.append((x + flip * math.cos(a) * r, y + math.sin(a) * r, z))
    tube('Hand_forged_scroll', points, .026, IRON)


def lantern(x, y, z, size=.7):
    beam('Lantern_hook', (x,y+.55*size,z-.3*size),(x,y+.55*size,z),.045,IRON)
    block('Lantern_glass',(x,y,z),(.4*size,.68*size,.4*size),AMBER,.025)
    for dx in [-.24,.24]:
        for dz in [-.24,.24]:
            beam('Lantern_cage',(x+dx*size,y-.37*size,z+dz*size),(x+dx*size,y+.37*size,z+dz*size),.027*size,IRON)
    lathe('Lantern_cap',(x,y+.37*size,z),[(.39*size,0),(.38*size,.08*size),(.10*size,.30*size),(0,.36*size)],IRON,8)
    lathe('Lantern_foot',(x,y-.5*size,z),[(0,0),(.28*size,.1*size),(.33*size,.18*size),(.25*size,.24*size)],COPPER,8)


def mansard(name, p, w, d, h):
    layers=[(0,.98,1.01),(.18,1.04,1.04),(h*.18,1.01,1.01),(h*.48,.86,.94),(h*.82,.56,.85),(h,.035,.75)]
    vertices=[]
    for y,sx,sz in layers:
        x,z=w*sx/2,d*sz/2
        cut=min(.7,x*.2)
        vertices += [(p[0]+a,p[1]+y,p[2]+b) for a,b in [(-x+cut,-z),(x-cut,-z),(x,-z+cut),(x,z-cut),(x-cut,z),(-x+cut,z),(-x,z-cut),(-x,-z+cut)]]
    faces=[]
    for row in range(len(layers)-1):
        for j in range(8):
            a,b=row*8+j,row*8+(j+1)%8
            faces.append((a,b,b+8,a+8))
    faces += [tuple(range(7,-1,-1)),tuple((len(layers)-1)*8+j for j in range(8))]
    mesh(name,vertices,faces,SLATE,.025)
    for side in [-1,1]:
        points=[(p[0]+side*w*sx/2,p[1]+y,p[2]+d*sz*.46) for y,sx,sz in layers]
        tube('Swept_roof_seam',points,.035,COPPER)
    beam('Ridge_copper',(p[0],p[1]+h,p[2]-d*.39),(p[0],p[1]+h,p[2]+d*.39),.09,COPPER)
    for z in [-.35,0,.35]:
        finial(p[0],p[1]+h,p[2]+d*z,.65)


def buttress(x,z,height=7,flip=1):
    profile=[(-.27,0),(.27,0),(.27,height*.52),(.16,height*.83),(-.16,height),(-.27,height)]
    prism('Sloped_buttress',(x,0,z),profile,.72,STONE,.03)
    for y in [.4,height*.5,height*.78]:
        block('Buttress_cap',(x,y,z+.04),(.72,.17,.87),TRIM,.025)
    finial(x,height-.06,z,.42)


def door(wall,x,y,z,w=2.7,h=4.9):
    window(wall,x,y,z,w,h,RECESS,False)
    prism('Deep_oak_door',(x,y+.05,z-.12),arch_points(w*.88,h*.93),.18,WOOD,.025)
    for side in [-1,1]:
        for row in range(3):
            px=x+side*w*.22
            block('Raised_door_panel',(px,y+.7+row*1.05,z+.005),(w*.33,.80,.065),WOOD,.04)
            for dy in [-.36,.36]:
                block('Panel_bronze_edge',(px,y+.7+row*1.05+dy,z+.05),(w*.32,.035,.025),COPPER,.008)
        for yy in [1.3,2.8]:
            beam('Ornate_door_hinge',(x+side*.07,y+yy,z+.1),(x+side*w*.39,y+yy+.05,z+.1),.036,IRON)
        ring=[]
        for i in range(25):
            a=i/24*math.tau
            ring.append((x+side*.22+math.cos(a)*.105,y+2.25+math.sin(a)*.15,z+.13))
        tube('Door_knocker',ring,.026,COPPER)


def balcony(x,y,z,w=4.7):
    block('Balcony_carved_floor',(x,y,z),(w,.25,1.55),TRIM,.055)
    for dx in [-w*.38,w*.38]:
        tube('Balcony_console',[(x+dx,y-.9,z-.5),(x+dx,y-.45,z+.3),(x+dx,y-.1,z+.65)],.13,STONE)
    for dx in [-w/2,w/2]:
        beam('Balcony_end',(x+dx,y+.1,z+.65),(x+dx,y+1.05,z+.65),.06,IRON)
    for yy in [y+.18,y+.97]:
        beam('Balcony_rail',(x-w/2,yy,z+.65),(x+w/2,yy,z+.65),.042,IRON)
    for i in range(9):
        px=x+(i-4)*w/9
        beam('Balcony_spindle',(px,y+.18,z+.65),(px,y+.97,z+.65),.022,IRON)
        if i%2==0:
            scroll(px,y+.59,z+.65,.20,1 if i%4 else -1)


# Refine the previously authored full arched entrance, not the old primitive gate.
old_source=BASE/'assets'/'park'/'crafted-entrance.blend'
with bpy.data.libraries.load(str(old_source),link=False) as (data_from,data_to):
    data_to.objects=[name for name in data_from.objects if name.startswith('Crafted_Entrance__')]
mapping={'Limestone':TRIM,'Shadow_Stone':STONE,'Slate':SLATE,'Iron':IRON,'Bronze':COPPER,'Walnut':WOOD,'Glow_Warm':AMBER,'Glow_Mint':WARM,'Pumpkin':PLUM,'Stem':WOOD}
for obj in data_to.objects:
    if obj is None or obj.type!='MESH':
        continue
    ASSETS.objects.link(obj)
    old_name=obj.data.materials[0].name
    mat=next((value for key,value in mapping.items() if key in old_name),STONE)
    obj.data=obj.data.copy()
    register(obj,mat,'Entrance_refined_source')
    obj['architecture_part']='Entrance'

with frame('Entrance',0,0):
    # Built-in Blender font, converted to solid metal glyphs following the arch.
    # No font file is distributed and no plaque crosses the open passage.
    inscription='TWILIGHT PARK'
    for i,letter in enumerate(inscription):
        if letter==' ':
            continue
        x=(i-(len(inscription)-1)/2)*.62
        q=math.sqrt(1-(x/10.9)**2)
        y=6.25+q*4.22-.22
        slope=-4.22*x/(10.9**2*q)
        curve=bpy.data.curves.new('Solid arch inscription','FONT')
        curve.body=letter;curve.size=.85;curve.align_x='CENTER'
        curve.extrude=.035;curve.bevel_depth=.012;curve.bevel_resolution=2;curve.resolution_u=8
        obj=bpy.data.objects.new('Arch_metal_letter_'+letter,curve)
        ASSETS.objects.link(obj);obj.location=coord((x,y,56.7))
        tangent=Vector((1,0,slope)).normalized()
        upright=Vector((-slope,0,1)).normalized()
        obj.rotation_euler=Matrix((tangent,upright,Vector((0,-1,0)))).transposed().to_euler()
        register(obj,NAME_COPPER,'Inlaid_park_name_'+letter)
    # A small sculpted bat-and-crescent crest replaces signage as the gate emblem.
    for side in [-1,1]:
        points=[(side*.10,9.6,56.05),(side*.65,10.05,56.05),(side*1.1,9.82,56.05),(side*.82,9.53,56.05),(side*.53,9.55,56.05),(side*.24,9.25,56.05)]
        mesh('Bat_wing_relief',points,[tuple(range(len(points)))],COPPER,.025)
    ball('Bat_body',(0,9.62,56.05),(.18,.34,.12),IRON)
    for x in [-11,11]:
        for side in [-1,1]:
            scroll(x+side*.72,8.55,54.36,.40,side)
        lantern(x,5.1,54.25,.85)

# An asymmetrical, genuinely hollow-windowed northern manor skyline.
with frame('Manor',0,-40):
    block('Stepped_raft',(0,.13,0),(23.8,.26,15.4),STONE,.08)
    for yy,w,d in [(.38,18.8,13.3),(.62,18.2,12.8)]:
        block('Moulded_stylobate',(0,yy,0),(w,.26,d),TRIM,.045)
    front=block('Perforated_front_facade',(0,4.9,6.0),(17,8.55,.52),PLASTER,0)
    back=block('Rear_stone_wall',(0,4.9,-5.9),(17,8.55,.6),STONE,.035)
    for side in [-1,1]:
        side_wall=block('Side_wall',(side*8.2,4.9,.05),(.6,8.55,11.6),STONE,0)
        with frame('Manor',side*8.2,-39.95,side*math.pi/2):
            for xx in [-3.65,0,3.65]:
                for yy in [1.3,5.0]:
                    window(side_wall,xx,yy,0,1.15,2.65,WARM if side>0 else JADE)
    for x in [-6.1,-3.7,3.7,6.1]:
        for y in [1.3,5.0]:
            window(front,x,y,6.0,1.25,2.7,WARM if x>0 else JADE)
    door(front,0,.76,6.0,3.2,5.5)
    # A raised gallery and projecting bay interrupt the flat facade.
    upper=block('Central_gallery_face',(0,7.8,6.6),(4.4,3.9,.48),STONE,0)
    window(upper,0,6.55,6.6,1.85,2.65,WARM)
    balcony(0,6.4,7.03,4.5)
    for x in [-7.9,-2.4,2.4,7.9]:
        buttress(x,6.37,8.8)
    for yy in [1,4.3,8.8,9.05]:
        block('Facade_belt',(0,yy,6.3),(17.5,.16,.35),TRIM,.025)
    for side in [-1,1]:
        block('Eaves_console',(side*8.45,8.7,.05),(.26,.5,12.4),TRIM,.03)
    mansard('Deep_swept_mansard',(0,9.1,0),18.2,13.2,5.25)
    # Tall, triangular central gable with stone tracery and roof behind it.
    gable=prism('High_central_gable',(0,8.6,6.5),[(-2.85,0),(2.85,0),(2.4,2.5),(0,6.3),(-2.4,2.5)],.5,STONE,.035)
    window(gable,0,10.0,6.5,1.35,2.65,WARM)
    tube('Gable_copper_verge',[(-2.9,8.62,6.85),(-2.4,11.1,6.85),(0,15.05,6.85),(2.4,11.1,6.85),(2.9,8.62,6.85)],.085,COPPER)
    finial(0,15.05,6.72,.85)
    # Lateral dormers and tall clustered chimney stacks.
    for side in [-1,1]:
        dorm=block('Dormer_face',(side*5.1,10.6,5.35),(2.25,2.4,.42),STONE,0)
        window(dorm,side*5.1,9.65,5.35,1.0,1.95,WARM)
        mansard('Dormer_bonnet',(side*5.1,11.85,4.95),2.9,2.5,1.9)
        for z in [-3.0,-2.2]:
            block('Chimney_shaft',(side*5.8,13.35,z),(.68,3.6,.68),STONE,.035)
            block('Chimney_cap',(side*5.8,15.2,z),(.86,.23,.86),TRIM,.035)
            lathe('Chimney_pot',(side*5.8,15.34,z),[(.19,0),(.22,.4),(.27,.55),(.23,.65)],WOOD,12)
    for side,h,r,z in [(-1,13.3,2.5,-.4),(1,10.8,2.1,1.3)]:
        x=side*10.0
        core=lathe('Octagonal_tower_core',(x,0,z),[(r+.4,0),(r+.4,.45),(r,.8),(r,h),(r+.2,h+.2),(r+.2,h+.55)],STONE,8)
        # Separate vertical pilasters and projecting paired windows define faceting.
        for j in range(8):
            a=j/8*math.tau
            px,pz=x+math.cos(a)*r,z+math.sin(a)*r
            beam('Tower_corner_shaft',(px,.8,pz),(px,h+.2,pz),.13,TRIM)
        # Front bay wall has real cut-outs, not an illuminated rectangle on stone.
        bay=block('Tower_open_front',(x,h*.51,z+r+.045),(r*1.25,h*.91,.42),STONE,0)
        for y in [2.0,7.0] if side<0 else [1.6,5.9]:
            window(bay,x,y,z+r+.045,.9,2.65,JADE if side<0 else WARM,extra_wall=core)
        lathe('Bulging_witch_spire',(x,h+.55,z),[(r*1.12,0),(r*1.15,.20),(r*1.02,.65),(r*.91,1.7),(r*.61,3.6),(r*.31,5.2),(r*.11,6.7),(0,7.9 if side<0 else 6.6)],SLATE,24)
        for yy,rr in [(h+.65,r*1.13),(h+2.3,r*.91),(h+4.15,r*.61)]:
            ring=[(x+math.cos(j/48*math.tau)*rr,yy,z+math.sin(j/48*math.tau)*rr) for j in range(49)]
            tube('Spire_copper_band',ring,.045,COPPER)
        finial(x,h+8.2 if side<0 else h+7.0,z,.8)
    # Entrance steps, broad porch and a tracery canopy.
    for i in range(4):
        block('Porch_step',(0,.12+i*.17,8.3-i*.42),(6.7-i*.35,.22,1.4),TRIM,.045)
    for x in [-2.2,2.2]:
        lathe('Porch_clustered_column',(x,.65,7.6),[(.35,0),(.35,.25),(.21,.4),(.20,3.9),(.32,4.05),(.33,4.3)],TRIM,12)
        lantern(x*1.3,3.4,6.64,.85)
    arch_ring('Open_porch_arch',(0,2.75,7.6),3.9,2.3,.20,.38,TRIM)

with frame('ClockTower',-11,-22):
    for yy,w in [(.15,5.0),(.45,4.7),(.75,4.35)]:
        block('Clock_foundation',(0,yy,0),(w,.3,w),TRIM,.045)
    shaft=block('Clock_front_openings',(0,6.4,1.72),(3.45,11.3,.45),STONE,0)
    for y in [2.2,6.6]:
        window(shaft,0,y,1.72,1.05,3.1,WARM)
    for side in [-1,1]:
        block('Clock_side',(side*1.7,6.4,0),(.46,11.3,3.0),STONE,.04)
        buttress(side*2.0,1.55,10.6)
    block('Clock_back',(0,6.4,-1.62),(3.45,11.3,.45),STONE,.04)
    cornice(0,0,3.6,3.6,[(1,.9,.26),(5.8,.3,.17),(11.9,.75,.25),(12.2,1,.22)])
    clock_box=block('Clock_belfry',(0,14.3,0),(4.05,4.1,4.05),STONE,.06)
    for y in [12.5,16.25,16.5]:
        block('Belfry_cornice',(0,y,0),(4.5,.22,4.5),TRIM,.04)
    # Four actual round dials, concentric bevelled rims, geometric Roman marks.
    for side in range(4):
        angle=side*math.pi/2
        def turn(p):
            x,y,z=p
            return (x*math.cos(angle)+z*math.sin(angle),y,-x*math.sin(angle)+z*math.cos(angle))
        points=[turn((math.cos(j/64*math.tau)*1.36,14.35+math.sin(j/64*math.tau)*1.36,2.08)) for j in range(65)]
        tube('Clock_beaded_frame',points,.11,COPPER,8)
        face=[]
        for j in range(64):
            a=j/64*math.tau
            face.append(turn((math.cos(a)*1.25,14.35+math.sin(a)*1.25,2.075)))
        mesh('Candle_clock_dial',face,[tuple(range(64))],WARM)
        for tick in range(12):
            a=tick/12*math.tau
            for d in [-.035,.035] if tick%3==0 else [0]:
                beam('Clock_roman_marks',turn((math.sin(a)*1.05+d,14.35+math.cos(a)*1.05,2.105)),turn((math.sin(a)*.88+d,14.35+math.cos(a)*.88,2.105)),.018,IRON)
        beam('Clock_hour_hand',turn((0,14.35,2.13)),turn((-.55,14.8,2.13)),.045,IRON)
        beam('Clock_minute_hand',turn((0,14.35,2.15)),turn((.25,15.3,2.15)),.027,IRON)
    mansard('Clock_steep_crown',(0,16.65,0),5.0,5.0,4.7)
    for x in [-1.9,1.9]:
        for z in [-1.9,1.9]:
            finial(x,16.6,z,.85)


def shop(name,x,z,yaw,variant):
    with frame(name,x,z,yaw):
        width=5.45 if variant%2==0 else 4.65
        depth=4.35
        block('Shop_stone_raft',(0,.14,0),(width+.4,.28,depth+.45),TRIM,.055)
        wall=block('Shop_windowed_front',(0,2.0,depth/2),(width,3.6,.36),PLASTER if variant%2 else STONE,0)
        block('Shop_rear',(0,2.0,-depth/2),(width,3.6,.35),STONE,.035)
        for side in [-1,1]:
            block('Shop_timber_side',(side*(width/2-.12),2.,0),(.28,3.6,depth),WOOD,.035)
            for yy in [.6,3.6]:
                block('Shop_cross_beam',(side*width/2,yy,0),(.25,.23,depth+.2),WOOD,.025)
        door(wall,-width*.29,.32,depth/2,1.12,2.95)
        window(wall,width*.16,.90,depth/2,1.75,2.1,WARM)
        for side in [-1,1]:
            for zz in [-depth/2,depth/2]:
                block('Corner_post',(side*width/2,2.0,zz),(.24,3.8,.24),WOOD,.035)
                block('Stone_post_base',(side*width/2,.4,zz),(.40,.55,.40),TRIM,.03)
        mansard('Shop_crooked_bonnet',(0,3.85,-.1),width+.7,depth+.9,2.6 if variant%2==0 else 3.6)
        if variant%2==0:
            dorm=block('Shop_dormer_face',(.1,4.65,1.6),(1.6,1.4,.3),STONE,0)
            window(dorm,.1,4.0,1.6,.75,1.2,WARM)
            mansard('Dormer_tiny_cap',(.1,5.4,1.2),2.,1.7,1.35)
        else:
            block('Tall_shop_chimney',(-width*.27,5.6,-.8),(.65,3.4,.7),STONE,.035)
            block('Chimney_hat',(-width*.27,7.35,-.8),(.85,.2,.9),TRIM,.035)
        # Thin display canopy uses a real curved surface with thickness.
        verts=[]
        for t in range(9):
            u=t/8
            for xx in [width*.16-1.27,width*.16+1.27]:
                verts.append((xx,3.15-.38*u*u,depth/2+.1+u*1.1))
        faces=[(i*2,i*2+1,i*2+3,i*2+2) for i in range(8)]
        canopy=mesh('Curved_copper_shop_canopy',verts,faces,COPPER)
        mod=canopy.modifiers.new('Sheet_metal_thickness','SOLIDIFY');mod.thickness=.055
        for dx in [-1.13,1.13]:
            tube('Curved_canopy_bracket',[(width*.16+dx,2.35,depth/2),(width*.16+dx,2.55,depth/2+.75),(width*.16+dx,2.8,depth/2+1.1)],.035,IRON)
        block('Display_sill',(width*.16,.86,depth/2+.3),(2.2,.14,.8),WOOD,.04)
        for i in range(4):
            lathe('Display_potion',(width*.16+(i-1.5)*.42,1.02,depth/2+.3),[(0,0),(.13,0),(.16,.1),(.14,.35),(.065,.42),(.06,.53)],JADE if i%2 else AMBER,12)
        lantern(-width/2+.32,2.85,depth/2+.35,.65)
        # A shaped hanging heraldic plaque; no giant flat text banner.
        beam('Sign_bracket',(width*.42,3.6,depth/2),(width*.42,3.6,depth/2+1),.04,IRON)
        plaque=prism('Shield_shop_sign',(width*.42,2.85,depth/2+.92),[(-.38,.4),(.38,.4),(.38,-.12),(0,-.55),(-.38,-.12)],.12,WOOD,.045)
        ball('Shop_heraldic_medallion',(width*.42,2.86,depth/2+1.0),(.20,.24,.06),COPPER)


shop('West_CandleShop',-11.7,43.5,math.pi/2,0)
shop('East_CuriosityShop',11.7,43.5,-math.pi/2,1)
shop('West_TicketLodge',-11.7,51.1,math.pi/2,1)
shop('East_Confectioner',11.7,51.1,-math.pi/2,0)

# Preserve individual, adjustable construction pieces outside the append/export set.
source_collection=bpy.data.collections.new('SOURCE_ARCHITECTURE_EDITABLE')
SCENE.collection.children.link(source_collection)
source_collection.hide_render=True
source_collection.hide_viewport=True
for obj in OBJECTS:
    source=obj.copy();source.data=obj.data.copy();source.name='SOURCE__'+obj.name
    source_collection.objects.link(source)
    if source.type=='MESH':
        uv=source.data.uv_layers.active or source.data.uv_layers.new(name='UV_Architecture')
        for face in source.data.polygons:
            normal=source.matrix_world.to_3x3()@face.normal
            dominant=max(range(3),key=lambda c:abs(normal[c]))
            axes=(0,1) if dominant==2 else (0,2) if dominant==1 else (1,2)
            for loop_index in face.loop_indices:
                co=source.matrix_world@source.data.vertices[source.data.loops[loop_index].vertex_index].co
                uv.data[loop_index].uv=(co[axes[0]]/4,co[axes[1]]/4)

# Apply modelling modifiers, create stable UVs, then batch by named building/material.
for index,obj in enumerate(list(OBJECTS)):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active=obj
    if obj.type!='MESH':
        bpy.ops.object.convert(target='MESH')
        obj=bpy.context.object
        OBJECTS[index]=obj
    for mod in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    uv=obj.data.uv_layers.active or obj.data.uv_layers.new(name='UV_Architecture')
    for face in obj.data.polygons:
        dominant=max(range(3),key=lambda c:abs(face.normal[c]))
        for loop_index in face.loop_indices:
            co=obj.data.vertices[obj.data.loops[loop_index].vertex_index].co
            axes=(0,1) if dominant==2 else (0,2) if dominant==1 else (1,2)
            uv.data[loop_index].uv=(co[axes[0]]/4,co[axes[1]]/4)
    if index%150==0:
        print('ARCH_MODIFIERS',index,len(OBJECTS),flush=True)

merged=[]
buckets={}
for obj in OBJECTS:
    buckets.setdefault((obj['architecture_part'],obj.data.materials[0].name),[]).append(obj)
for (part,mat_name),objects in sorted(buckets.items()):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active=objects[0]
    if len(objects)>1:
        bpy.ops.object.join()
    obj=bpy.context.object
    obj.name=part+'__'+mat_name
    merged.append(obj)
    # The joins retain real UVs and discrete construction topology.

for image in bpy.data.images:
    if image.source=='FILE':
        image.pack()

triangles=0
for obj in merged:
    obj.data.calc_loop_triangles()
    triangles+=len(obj.data.loop_triangles)
bpy.ops.object.select_all(action='DESELECT')
for obj in merged:
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(OUT/'architecture-v1.glb'),export_format='GLB',use_selection=True,export_apply=True,export_texcoords=True,export_normals=True,export_materials='EXPORT',export_cameras=False,export_lights=False)

# Independent visual-check rig only; it is not exported or part of ASSET_ARCHITECTURE.
bpy.ops.mesh.primitive_plane_add(size=180,location=(0,-10,-.10))
ground=bpy.context.object
ground.name='PREVIEW_neutral_ground'
move_collection(ground,PREVIEW)
ground_mat=bpy.data.materials.new('PREVIEW_ground');ground_mat.diffuse_color=(.035,.045,.047,1)
ground.data.materials.append(ground_mat)
def camera(name,p,target,lens):
    global FRAME
    FRAME=(0,0,0)
    bpy.ops.object.camera_add(location=coord(p))
    obj=bpy.context.object;obj.name=name;obj.data.lens=lens
    obj.rotation_euler=(coord(target)-obj.location).to_track_quat('-Z','Y').to_euler()
    move_collection(obj,PREVIEW)
    return obj
overview=camera('PREVIEW_ArchitectureOverview',(70,75,95),(0,5,8),40)
overview.data.type='ORTHO';overview.data.ortho_scale=111
manor_camera=camera('PREVIEW_ManorClose',(32,19,-9),(0,10.2,-39),40)
entrance_camera=camera('PREVIEW_EntranceClose',(25,13,105),(0,7,56),46)
def area(name,p,target,power,size,color):
    data=bpy.data.lights.new(name,'AREA');data.energy=power;data.shape='DISK';data.size=size;data.color=color
    obj=bpy.data.objects.new(name,data);PREVIEW.objects.link(obj);obj.location=coord(p)
    obj.rotation_euler=(coord(target)-obj.location).to_track_quat('-Z','Y').to_euler()
    return obj
key=area('PREVIEW_Key',(-36,65,50),(0,0,0),8500,70,(.77,.85,1))
fill=area('PREVIEW_Fill',(45,35,5),(0,5,-30),5500,60,(.38,.52,.72))
sun_data=bpy.data.lights.new('PREVIEW_Sun','SUN');sun_data.energy=2.2;sun_data.angle=.12
sun=bpy.data.objects.new('PREVIEW_Sun',sun_data);PREVIEW.objects.link(sun);sun.rotation_euler=(.55,-.4,-.7)
world_data=bpy.data.worlds.new('ArchitecturePreviewWorld');world_data.use_nodes=True
world_data.node_tree.nodes.get('Background').inputs['Color'].default_value=(.15,.20,.28,1)
world_data.node_tree.nodes.get('Background').inputs['Strength'].default_value=.45
SCENE.world=world_data
SCENE.render.engine='BLENDER_EEVEE'
SCENE.render.resolution_x=1440;SCENE.render.resolution_y=1050;SCENE.render.resolution_percentage=100
SCENE.render.image_settings.file_format='PNG'
SCENE.render.film_transparent=False
SCENE.render.image_settings.color_mode='RGB'
SCENE.render.engine='BLENDER_EEVEE'
SCENE.eevee.taa_render_samples=48
SCENE.view_settings.view_transform='AgX'
SCENE.camera=overview
SCENE.render.filepath=str(OUT/'architecture-overview-day.png')
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'architecture-v1.blend'))
bpy.ops.render.render(write_still=True)
SCENE.camera=manor_camera
SCENE.render.filepath=str(OUT/'manor-detail-day.png')
bpy.ops.render.render(write_still=True)
SCENE.camera=entrance_camera
SCENE.render.filepath=str(OUT/'entrance-detail-day.png')
bpy.ops.render.render(write_still=True)

world_data.node_tree.nodes.get('Background').inputs['Color'].default_value=(.008,.012,.033,1)
world_data.node_tree.nodes.get('Background').inputs['Strength'].default_value=.25
sun_data.energy=.48;sun_data.color=(.36,.47,1)
key.data.energy=2400;key.data.color=(.25,.35,.8)
fill.data.energy=1400;fill.data.color=(.16,.37,.49)
for mat in [WARM,AMBER]:
    mat.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=3.0
JADE.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=.75
# Preview-only pools of candle light; root will author the total scene lighting.
for x,z,h in [(-11,54.5,5),(11,54.5,5),(-11,43.5,3),(11,43.5,3),(0,-32,4),(-11,-19,5)]:
    light=bpy.data.lights.new('PREVIEW_CandlePool','POINT');light.energy=150;light.color=(1,.45,.14);light.shadow_soft_size=1.2
    obj=bpy.data.objects.new('PREVIEW_CandlePool',light);PREVIEW.objects.link(obj);obj.location=coord((x,h,z))
SCENE.camera=overview
SCENE.render.filepath=str(OUT/'architecture-overview-night.png')
bpy.ops.render.render(write_still=True)
SCENE.camera=manor_camera
SCENE.render.filepath=str(OUT/'manor-detail-night.png')
bpy.ops.render.render(write_still=True)
SCENE.camera=entrance_camera
SCENE.render.filepath=str(OUT/'entrance-detail-night.png')
bpy.ops.render.render(write_still=True)

report={'collection':'ASSET_ARCHITECTURE','blend':'architecture-v1.blend','glb':'architecture-v1.glb','coordinate_system':'Blender Z-up; park(x,y,z)->(x,-z,y)','world_coordinates':True,'blender':bpy.app.version_string,'triangles':triangles,'mesh_objects':len(merged),'materials':len(MATERIALS),'packed_texture_images':18,'glb_bytes':(OUT/'architecture-v1.glb').stat().st_size,'uv':'Real UV_Architecture face-projection layers, 4m repeat; UVs and PBR images exported in GLB.','source':'Original local Blender construction; refined original crafted-entrance.blend; no external downloads.','editable_construction_collection':'SOURCE_ARCHITECTURE_EDITABLE (hidden, not appended/exported)','editable_construction_objects':len(OBJECTS),'locations':{'entrance':[0,0,56],'manor':[0,0,-40],'clock':[-11,0,-22],'shops':[[-11.7,0,43.5],[11.7,0,43.5],[-11.7,0,51.1],[11.7,0,51.1]]},'excluded_from_asset_collection':'PREVIEW_ONLY ground, cameras and lights; SOURCE_ARCHITECTURE_EDITABLE hidden construction parts; not exported','status':'Built; preview images require visual review, not a final artistic approval.'}
(OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
(OUT/'README.md').write_text('# Architecture production v1\n\nAppend only `ASSET_ARCHITECTURE` from `architecture-v1.blend`. All meshes use world coordinates. The other collection is a preview rig and is not an asset.\n\nEditable original Blender geometry and original UV PBR textures generated locally by `tools/build-production-architecture.py`. The entrance refines this project’s existing original crafted entrance. No external downloads, fonts or paid services. Retain Blender tool metadata and project authorship.\n\nMaterials carry packed albedo, roughness and tangent normal maps; GLB contains the texture images. UVs are world-scale face projection, not a non-exportable procedural material. Night emission changes and preview-only light rigs are separate from model design.\n',encoding='utf-8')
print('ARCHITECTURE_BUILD',json.dumps(report,ensure_ascii=False),flush=True)
