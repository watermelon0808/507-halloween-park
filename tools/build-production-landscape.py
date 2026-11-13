"""Original editable Blender planting/street-furniture pack; no game-source edits.

All asset objects are in park world coordinates mapped (x,y,z)->(x,-z,y).
Repeated plants and furniture share meshes. Preview equipment is kept outside
ASSET_LANDSCAPE. Run with Blender --background --python this_file -- --samples 24.
"""
import argparse
import bpy
import bmesh
import hashlib
import json
import math
import random
import struct
import sys
from pathlib import Path
from mathutils import Vector
import numpy as np

OUT = Path(__file__).resolve().parents[1] / 'assets' / 'production' / 'landscape-v1'
OUT.mkdir(parents=True, exist_ok=True)
parser = argparse.ArgumentParser()
parser.add_argument('--samples', type=int, default=24)
parser.add_argument('--skip-render', action='store_true')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
R = random.Random(5071124)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1
assets = bpy.data.collections.new('ASSET_LANDSCAPE')
scene.collection.children.link(assets)
preview = bpy.data.collections.new('PREVIEW_ONLY_NOT_FOR_APPEND')
scene.collection.children.link(preview)


def park(x, y, z):
    return (x, -z, y)


# Shared original image atlas, eight padded tiles, six PBR materials.
SIZE = 1024
yy, xx = np.mgrid[0:SIZE, 0:SIZE]
u = (xx * 4 / SIZE) % 1
v = (yy * 2 / SIZE) % 1
tile = xx * 4 // SIZE + (yy * 2 // SIZE) * 4
noise = np.random.default_rng(5071124).normal(0, 1, (SIZE, SIZE))
base = np.ones((SIZE, SIZE, 4), np.float32)
orm = np.ones_like(base)
height = np.zeros((SIZE, SIZE), np.float32)
palette = [(.20, .127, .075), (.115, .205, .097), (.53, .29, .073),
           (.050, .064, .060), (.28, .164, .083), (.42, .43, .373),
           (.70, .258, .048), (.36, .145, .095)]
for i, color in enumerate(palette):
    mask = tile == i
    if i in [0, 4]:
        grain = np.sin(u * 150 + np.sin(v * 18) * 2.0 + np.sin(u * 29))
        fissure = np.maximum(0, grain - .5) ** 2
        field = .93 + grain * .10 - fissure * .27 + noise * .026
        h = grain * .045 - fissure * .25 + noise * .005
    elif i in [1, 2, 7]:
        midrib = np.exp(-np.abs(u - .5) * 120)
        veins = np.maximum(0, np.cos((v + np.abs(u - .5) * .6) * 70)) ** 18
        field = .84 + .23 * np.sin(u * math.pi) - midrib * .10 + veins * .065 + noise * .02
        h = midrib * .025 + veins * .012
    elif i == 5:
        field = .96 + np.sin(u * 28 + np.cos(v * 16)) * .047 + noise * .038
        h = noise * .027 + np.sin(u * 32) * np.cos(v * 26) * .016
    elif i == 6:
        field = .96 + np.cos(u * 80 + np.sin(v * 7)) * .04 + noise * .015
        h = np.cos(u * 75) * .013 + noise * .003
    else:
        field = .96 + noise * .025 + np.sin(u * 90) * .016
        h = noise * .006
    for c in range(3):
        base[:, :, c][mask] = np.clip(color[c] * field[mask], 0, 1)
    height[mask] = h[mask]
    orm[:, :, 1][mask] = (.48 if i == 3 else .8) + noise[mask] * .008
    orm[:, :, 2][mask] = .82 if i == 3 else 0
dy, dx = np.gradient(height)
n = np.stack([-dx * 7, -dy * 7, np.ones_like(height)], axis=-1)
n /= np.linalg.norm(n, axis=-1, keepdims=True)
normal = np.ones_like(base)
normal[:, :, :3] = n * .5 + .5


def make_image(name, array, space):
    image = bpy.data.images.new(name, width=SIZE, height=SIZE, alpha=True)
    image.colorspace_settings.name = space
    image.pixels.foreach_set(np.clip(array, 0, 1).astype(np.float32).ravel())
    image.filepath_raw = str(OUT / (name + '.png'))
    image.file_format = 'PNG'
    image.save()
    image.pack()
    image.filepath = '//' + name + '.png'
    return image


images = [make_image('landscape_basecolor', base, 'sRGB'),
          make_image('landscape_orm', orm, 'Non-Color'),
          make_image('landscape_normal', normal, 'Non-Color')]
materials = []
for name in ['Bark_directional_fissures', 'Curved_foliage_and_petals',
             'Oak_slatted_furniture', 'Painted_wrought_iron',
             'Maintained_limestone', 'Ribbed_pumpkin_skin']:
    mat = bpy.data.materials.new('Landscape_' + name)
    mat.use_nodes = True
    mat.use_backface_culling = name != 'Curved_foliage_and_petals'
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bs = nodes.get('Principled BSDF')
    tex = nodes.new('ShaderNodeTexImage'); tex.image = images[0]
    links.new(tex.outputs['Color'], bs.inputs['Base Color'])
    packed = nodes.new('ShaderNodeTexImage'); packed.image = images[1]
    split = nodes.new('ShaderNodeSeparateColor')
    links.new(packed.outputs['Color'], split.inputs['Color'])
    links.new(split.outputs['Green'], bs.inputs['Roughness'])
    links.new(split.outputs['Blue'], bs.inputs['Metallic'])
    nt = nodes.new('ShaderNodeTexImage'); nt.image = images[2]
    nm = nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = .5
    links.new(nt.outputs['Color'], nm.inputs['Color'])
    links.new(nm.outputs['Normal'], bs.inputs['Normal'])
    materials.append(mat)


def atlas_uv(index, a, b):
    return ((index % 4 + .04 + .92 * a) / 4,
            (index // 4 + .04 + .92 * b) / 2)


class Mesh:
    def __init__(self, name):
        self.name, self.vertices, self.faces, self.uvs, self.mats = name, [], [], [], []

    def face(self, points, material, tile_index, uv=None):
        start = len(self.vertices)
        self.vertices.extend(tuple(p) for p in points)
        self.faces.append(tuple(range(start, start + len(points))))
        self.mats.append(material)
        coords = uv or [(0, 0), (1, 0), (1, 1), (0, 1)][:len(points)]
        self.uvs.append([atlas_uv(tile_index, a, b) for a, b in coords])

    def tube(self, points, radii, material=0, tile_index=0, sides=7):
        pts = [Vector(p) for p in points]
        rings = []
        for i, p in enumerate(pts):
            direction = (pts[min(i + 1, len(pts) - 1)] - pts[max(0, i - 1)]).normalized()
            axis = direction.cross(Vector((0, 0, 1)))
            if axis.length < .01: axis = direction.cross(Vector((0, 1, 0)))
            axis.normalize(); other = direction.cross(axis).normalized()
            rings.append([p + (axis * math.cos(j / sides * math.tau) + other * math.sin(j / sides * math.tau)) * radii[i] for j in range(sides)])
        for i in range(len(pts) - 1):
            for j in range(sides):
                k = (j + 1) % sides
                self.face([rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j]], material, tile_index,
                          [(j / sides, i / (len(pts) - 1)), ((j + 1) / sides, i / (len(pts) - 1)), ((j + 1) / sides, (i + 1) / (len(pts) - 1)), (j / sides, (i + 1) / (len(pts) - 1))])
        self.face(list(reversed(rings[0])), material, tile_index, [(j / sides, .02) for j in range(sides)])
        self.face(rings[-1], material, tile_index, [(j / sides, .98) for j in range(sides)])

    def box(self, center, size, material, tile_index, bevel=.015):
        # Real bevel geometry: clipped rectangle footprint, closed top/bottom.
        x, y, z = center; a, b, h = (k / 2 for k in size); e = min(bevel, a * .25, b * .25)
        ring = [(-a + e, -b), (a - e, -b), (a, -b + e), (a, b - e),
                (a - e, b), (-a + e, b), (-a, b - e), (-a, -b + e)]
        low = [(x + px, y + py, z - h) for px, py in ring]
        high = [(x + px, y + py, z + h) for px, py in ring]
        for j in range(8):
            self.face([low[j], low[(j + 1) % 8], high[(j + 1) % 8], high[j]], material, tile_index)
        self.face(list(reversed(low)), material, tile_index, [(px / (2*a) + .5, py / (2*b) + .5) for px, py in reversed(ring)])
        self.face(high, material, tile_index, [(px / (2*a) + .5, py / (2*b) + .5) for px, py in ring])

    def lathe(self, profile, material, tile_index, sides=24, flutes=0):
        for i in range(len(profile) - 1):
            for j in range(sides):
                points = []
                for k, t in [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]:
                    a = t / sides * math.tau; radius, z = profile[k]
                    radius *= 1 + flutes * math.cos(a * 10)
                    points.append((math.cos(a) * radius, math.sin(a) * radius, z))
                self.face(points, material, tile_index, [(j/sides, i/len(profile)), ((j+1)/sides, i/len(profile)), ((j+1)/sides, (i+1)/len(profile)), (j/sides, (i+1)/len(profile))])

    def leaf(self, start, direction, length, width, tile_index=1, turn=0):
        start, d = Vector(start), Vector(direction).normalized()
        side = d.cross(Vector((math.cos(turn), math.sin(turn), .24)))
        if side.length < .01: side = d.cross(Vector((0, 1, 0)))
        side.normalize(); up = side.cross(d).normalized()
        strips = []
        for i in range(4):
            t = i / 3
            mid = start + d * (length * t) + up * (length * .18 * math.sin(t * math.pi))
            w = width * math.sin(t * math.pi) ** .8
            strips.append([mid - side*w, mid + up*(w*.22), mid + side*w])
        for i in range(3):
            for j in range(2):
                self.face([strips[i][j], strips[i+1][j], strips[i+1][j+1], strips[i][j+1]], 1, tile_index,
                          [(j/2, i/3), (j/2, (i+1)/3), ((j+1)/2, (i+1)/3), ((j+1)/2, i/3)])

    def done(self):
        data = bpy.data.meshes.new(self.name)
        data.from_pydata(self.vertices, [], self.faces); data.update()
        for mat in materials: data.materials.append(mat)
        layer = data.uv_layers.new(name='UVMap')
        for poly, coords, mi in zip(data.polygons, self.uvs, self.mats):
            poly.material_index = mi
            poly.use_smooth = mi in [0, 1, 5]
            for li, uv in zip(poly.loop_indices, coords): layer.data[li].uv = uv
        # Preserve per-loop atlas UV seams while sharing geometric vertices for
        # true interpolated bark/pumpkin/leaf normals, rather than faceted strips.
        bm=bmesh.new();bm.from_mesh(data)
        bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=1e-7)
        bm.to_mesh(data);bm.free();data.update()
        data.calc_loop_triangles()
        return data


templates = {}


def tree(kind, seed):
    rr = random.Random(seed); m = Mesh('TREE_' + kind)
    h = {'bare_oak':8.4, 'copper_beech':7.2, 'silver_birch':8.6, 'drooping_cedar':8.1}[kind]
    trunk = [(0, 0, 0), (.10, -.04, h*.23), (-.12, .10, h*.48), (.06, .1, h*.72), (.16, .07, h*.96)]
    m.tube(trunk, [.40, .29, .19, .10, .018], sides=10)
    for j in range(7):
        a = j/7*math.tau; m.tube([(math.cos(a)*.78, math.sin(a)*.78, .03), (math.cos(a)*.42, math.sin(a)*.42, .17), (0,0,.75)], [.045,.14,.20], sides=6)
    tips = []
    levels = 8 if kind != 'drooping_cedar' else 9
    for j in range(levels):
        a = j*2.399 + rr.uniform(-.22,.22); z = h*(.29 + .055*j)
        reach = (2.7 if kind != 'silver_birch' else 2.0)*(1-(z/h)*.46)
        if kind == 'drooping_cedar': reach = 3.15*(1-z/h)+.65
        root = Vector((0,0,z)); end = Vector((math.cos(a)*reach, math.sin(a)*reach, z+h*.19))
        mid = root.lerp(end,.5) + Vector((0,0,-.15))
        m.tube([root, mid, end], [.14*(1-z/h)+.04,.065,.014], sides=5)
        for k in range(4):
            aa = a + (k-1.5)*.72
            stem = root.lerp(end,.48+.14*k)
            tip = stem + Vector((math.cos(aa)*rr.uniform(.65,1.15), math.sin(aa)*rr.uniform(.65,1.15), rr.uniform(.1,.8)))
            if kind == 'drooping_cedar': tip.z -= .55
            m.tube([stem, stem.lerp(tip,.55)+Vector((0,0,.12)), tip], [.045,.028,.006], sides=4)
            tips.append((tip,aa))
            if kind == 'bare_oak':
                for q in [-1,1]:
                    p = tip + Vector((math.cos(aa+q*.6)*.48,math.sin(aa+q*.6)*.48,.45))
                    m.tube([stem.lerp(tip,.72),tip,p],[.017,.009,.0025],sides=4)
    if kind != 'bare_oak':
        for tip,a in tips:
            count = 6
            for j in range(count):
                aa = a + j*2.399
                start = tip + Vector((math.cos(aa)*rr.uniform(.08,.35), math.sin(aa)*rr.uniform(.08,.35), rr.uniform(-.17,.18)))
                d = (math.cos(aa), math.sin(aa), rr.uniform(-.5,.7))
                length = rr.uniform(.42,.85) if kind != 'drooping_cedar' else rr.uniform(.65,.92)
                width = length*(.26 if kind != 'drooping_cedar' else .12)
                m.leaf(start,d,length,width,2 if kind=='copper_beech' else 1,aa)
    templates[kind] = m.done()


for i, kind in enumerate(['bare_oak','copper_beech','silver_birch','drooping_cedar']):
    tree(kind, 5100+i)

# Low shrubs have branching stems and distinct bowed leaves, not spherical crowns.
for variant in ['shrub','fern','autumn_flowers','leaf_litter']:
    m = Mesh('PLANT_' + variant); rr = random.Random(6000+len(variant))
    if variant == 'shrub':
        for j in range(10):
            a=j*2.399; p=Vector((math.cos(a)*.16,math.sin(a)*.16,0)); end=Vector((math.cos(a)*.52,math.sin(a)*.52,rr.uniform(.45,.9)))
            m.tube([p,end], [.016,.004],sides=5)
            for k in range(5): m.leaf(p.lerp(end,.3+k*.13),(math.cos(a+k*1.8),math.sin(a+k*1.8),.3),rr.uniform(.24,.4),.10,1,a)
    elif variant == 'fern':
        for j in range(7):
            a=j/7*math.tau
            pts=[(math.cos(a)*t*.9,math.sin(a)*t*.9,.05+.85*math.sin(t*math.pi*.72)) for t in [0,.25,.5,.75,1]]
            m.tube(pts,[.014,.012,.008,.005,.001],sides=4)
            for k in range(1,7):
                t=k/9; p=Vector((math.cos(a)*t*.9,math.sin(a)*t*.9,.05+.85*math.sin(t*math.pi*.72)))
                for side in [-1,1]:m.leaf(p,(math.cos(a+side*.95),math.sin(a+side*.95),.1),.32*(1-t)+.07,.045,1,a)
    elif variant == 'autumn_flowers':
        for j in range(9):
            a=j*2.399; p=Vector((math.cos(a)*.23,math.sin(a)*.23,rr.uniform(.28,.52)))
            m.tube([(p.x*.6,p.y*.6,0),p],[.007,.003],sides=4)
            for k in range(6):m.leaf(p,(math.cos(k*math.tau/6),math.sin(k*math.tau/6),.12),.10,.043,2 if j%3 else 7,k)
            m.leaf(p,(0,0,1),.043,.03,2)
    else:
        for j in range(24):
            a=rr.random()*math.tau;p=(rr.uniform(-.75,.75),rr.uniform(-.36,.36),.015)
            m.leaf(p,(math.cos(a),math.sin(a),.015),rr.uniform(.09,.20),rr.uniform(.035,.07),2 if j%3 else 7,a)
    templates[variant]=m.done()

# Furniture uses shared local meshes and genuine gaps/curved iron members.
m=Mesh('FURNITURE_oak_bench')
for x in [-.85,.85]:
    for side in [-1,1]:
        m.tube([(x,side*.31,.06),(x,side*.24,.16),(x,side*.17,.35),(x,side*.22,.46)], [.034]*4,3,3,8)
    m.tube([(x,-.34,.49),(x,-.27,.69),(x,.04,.72),(x,.26,.64),(x,.28,.48)], [.027]*5,3,3,8)
    m.tube([(x,.23,.44),(x,.32,.70),(x,.38,1.02)], [.036,.03,.025],3,3,8)
    m.box((x,0,.43),(.09,.70,.075),3,3)
for j in range(5):m.box((0,-.28+j*.14,.49),(2.0,.115,.065),2,4,.013)
for j in range(3):m.box((0,.29+j*.032,.72+j*.13),(2.0,.055,.105),2,4,.014)
m.tube([(-.88,.12,.26),(.88,.12,.26)],[.023,.023],3,3,8)
templates['bench']=m.done()

m=Mesh('FURNITURE_fluted_stone_urn')
m.lathe([(0,0),(.35,0),(.38,.08),(.32,.16),(.23,.19),(.20,.35),(.39,.50),(.46,.84),(.43,.94),(.48,.96),(.48,1.02),(.36,1.02),(.34,.92),(.34,.70),(.12,.53),(0,.53)],4,5,32,.045)
templates['urn']=m.done()

m=Mesh('FURNITURE_oak_barrel')
for j in range(16):
    a0=(j+.035)/16*math.tau; a1=(j+.965)/16*math.tau
    for k in range(5):
        t0=k/5;t1=(k+1)/5;r0=.32+.055*math.sin(t0*math.pi);r1=.32+.055*math.sin(t1*math.pi)
        m.face([(math.cos(a0)*r0,math.sin(a0)*r0,t0*.92),(math.cos(a1)*r0,math.sin(a1)*r0,t0*.92),(math.cos(a1)*r1,math.sin(a1)*r1,t1*.92),(math.cos(a0)*r1,math.sin(a0)*r1,t1*.92)],2,4)
for h,r in [(.12,.343),(.48,.382),(.81,.351)]:m.lathe([(r,h-.028),(r+.008,h-.02),(r+.008,h+.02),(r,h+.028)],3,3,32)
for j in range(5):m.box(((j-2)*.12,0,.916),(.108,.58*math.sqrt(max(.03,1-((j-2)*.36)**2)),.028),2,4,.007)
templates['barrel']=m.done()

m=Mesh('FURNITURE_decorative_sign_easel')
for x in [-.38,.38]:
    for y in [-.28,.28]:m.tube([(x,y,.03),(x,y*.1,1.34)],[.031,.027],2,4,8)
    m.box((x,0,.9),(.07,.13,.79),2,4)
m.box((0,-.06,.95),(.84,.07,.65),3,3)
for z in [.66,1.25]:m.box((0,-.105,z),(.90,.06,.055),2,4)
# Raised simple botanical crest; no unreadable placeholder lettering.
for side in [-1,1]:
    for k in range(4):m.leaf((0,-.11,.78+k*.08),(side*.7,-.1,.6),.12,.035,2,k)
templates['sign']=m.done()


def rail_mesh(name,length=1.85,end=False):
    m=Mesh(name)
    for x in [-length/2,length/2]:
        start=len(m.vertices)
        m.lathe([(0,0),(.10,0),(.10,.06),(.06,.08),(.04,1.05),(.075,1.07),(.055,1.13),(.018,1.18),(0,1.18)],3,3,10)
        # Translate each lathed upright into position before adding the next.
        for i in range(start,len(m.vertices)):
            p=m.vertices[i];m.vertices[i]=(p[0]+x,p[1],p[2])
    for z in [.2,.96,1.04]:m.tube([(-length/2,0,z),(length/2,0,z)],[.025,.025],3,3,7)
    for j in range(1,7):
        x=-length/2+j*length/7
        m.tube([(x,0,.22),(x,0,.94)],[.012,.012],3,3,5)
        # Each bay has a genuine curved scroll.
        pts=[]
        for k in range(12):
            t=k/11; a=t*math.pi*1.4;radius=.13*(1-t*.6)
            pts.append((x+math.cos(a)*radius,0,.64+math.sin(a)*radius))
        m.tube(pts,[.010]*len(pts),3,3,5)
    return m.done()


templates['rail']=rail_mesh('FURNITURE_lake_scroll_rail')


def pumpkin(carved):
    m=Mesh('PUMPKIN_' + ('carved' if carved else 'harvest'))
    rings, sectors = 18, 60
    def point(i,j,inner=False):
        t=i/rings*math.pi; a=j/sectors*math.tau
        radius=.43*math.sin(t)**.78*(1+.115*math.cos(a*10))
        if inner:radius=max(0,radius-.043)
        return (radius*math.cos(a),radius*math.sin(a),.40+.35*math.cos(t))
    keep={}
    for i in range(rings):
        for j in range(sectors):
            pts=[point(i,j),point(i,j+1),point(i+1,j+1),point(i+1,j)]
            x,y,z=(sum(p[k] for p in pts)/4 for k in range(3)); cut=False
            if carved and y<-.20:
                # Open triangular eyes and a toothed grin, through a real shell.
                eyes=(abs(abs(x)-.16)<max(0,(z-.44)*.75) and .45<z<.61)
                mouth=(abs(x)<.28 and .24<z<.335+.027*math.cos(x*48))
                cut=eyes or mouth
            keep[i,j]=not cut
    for i in range(rings):
        for j in range(sectors):
            if not keep[i,j]:continue
            coords=[(i,j),(i,j+1),(i+1,j+1),(i+1,j)]
            pts=[point(a,b) for a,b in coords]
            uv=[(b/sectors,a/rings) for a,b in coords]
            # Latitude descends from the north pole; reverse for outward normals.
            m.face(list(reversed(pts)),5,6,list(reversed(uv)))
            if carved:
                m.face([point(a,b,True) for a,b in coords],5,7,uv)
                for edge,(ni,nj) in enumerate([(i-1,j),(i,(j+1)%sectors),(i+1,j),(i,(j-1)%sectors)]):
                    if 0<=ni<rings and not keep.get((ni,nj),True):
                        a,b=coords[edge],coords[(edge+1)%4]
                        m.face([point(*a),point(*b),point(*b,True),point(*a,True)],5,6)
    m.tube([(0,0,.73),(.005,.015,.85),(.075,.055,.94),(.12,.05,.94)], [.05,.044,.032,.019],0,0,9)
    m.leaf((.025,.015,.80),(.8,.5,.2),.27,.11,1)
    return m.done()


templates['pumpkin']=pumpkin(False)
templates['carved_pumpkin']=pumpkin(True)
placements=[]
objects=[]


def place(kind,x,z,scale=1,angle=0,height=.04,role=None):
    obj=bpy.data.objects.new(kind+'_%03d'%len(objects),templates[kind])
    assets.objects.link(obj);obj.location=park(x,height,z);obj.rotation_euler.z=angle
    obj.scale=(scale,scale,scale)
    obj['asset_kind']=kind;obj['source']='Original authored Blender landscape pack'
    obj['park_position']=[x,height,z]
    if kind in ['bare_oak','copper_beech','silver_birch','drooping_cedar']:
        obj['collision_proxy']='trunk cylinder, radius %.3f m, height %.3f m'%(.4*scale,2.7*scale)
    if kind=='bench':obj['seat_anchors_local_xyz']=[[-.5,-.08,.55],[.5,-.08,.55]]
    objects.append(obj);placements.append({'object':obj.name,'kind':kind,'park':[x,height,z],'scale':scale,'rotation_blender_z':angle,'role':role or kind})
    return obj


def tree_allowed(x,z,r=2.6):
    if abs(x)<5.2+r and z>25-r:return False
    if (x/(13+r))**2+((z-7)/(16+r))**2<1:return False
    for cx,cz,cr in [(-25,-10,11.6),(-27,25,10),(23,22,8),(0,-40,12),(-11,-22,6)]:
        if math.hypot(x-cx,z-cz)<cr+r:return False
    if 8-r<x<50+r and -37-r<z<-3+r:return False
    if 7-r<abs(x)<16+r and 42-r<z<57+r:return False
    return True


tree_kinds=['copper_beech','silver_birch','drooping_cedar','bare_oak']
tree_points=[]
for side in [-1,1]:
    for row in [0,1]:
        for j,z in enumerate([-43,-27,-11,5,21,37,53,69,81]):
            if row and j%2:continue
            tree_points.append((side*(47+row*8)+R.uniform(-1,1),z+row*5+R.uniform(-2,2),'perimeter layered woodland'))
for row in [0,1]:
    for x in range(-45,46,12):tree_points.append((x+R.uniform(-1.2,1.2),-52-row*9+R.uniform(-1,1),'north backdrop woodland'))
for x,z in [(-9,32),(9,32),(-9,65),(9,65),(-19,39),(20,37),(-22,62),(22,64),(-31,49),(31,48),(-34,-34),(-30,-38),(-17,-37),(17,-45),(27,-45),(-34,7),(34,7),(-39,66),(39,65)]:
    tree_points.append((x,z,'foreground/midground specimen'))
for j,(x,z,role) in enumerate(tree_points):
    if not tree_allowed(x,z):continue
    kind=tree_kinds[j%4]
    if abs(x)<11:kind='silver_birch'
    place(kind,x,z,R.uniform(.83,1.18) if 'woodland' in role else R.uniform(.76,.92),R.random()*math.tau,role=role)

for side in [-1,1]:
    for z in [32,42,65,76]:
        place('bench',side*7.65,z,angle=side*-math.pi/2,role='promenade resting place')
        urn_x=7.1 if z==42 else 8.05
        place('urn',side*urn_x,z+1.65,.9)
        place('autumn_flowers',side*urn_x,z+1.65,.76,height=.97)
        place('fern',side*9.0,z-1.5,.92,angle=R.random()*6)
        if z!=42:place('shrub',side*9.6,z+2.2,1.13,angle=R.random()*6)
        place('leaf_litter',side*7.9,z-.8,.7,angle=R.random()*6)
    for z in [34,38,59,61,69,73]:
        place('shrub',side*(9.9+R.random()),z,R.uniform(.75,1.2),R.random()*6)
        if z%2:place('fern',side*11.7,z+.8,.85,R.random()*6)
    for x,z in [(18,35),(22,43),(30,40),(33,54),(37,68),(39,19),(37,-42)]:
        if not tree_allowed(side*x,z,0):continue
        place('shrub',side*x,z,1.1,R.random()*6)
        place('fern',side*(x+1),z+.7,1.1,R.random()*6)
    for z in [35,64]:
        place('barrel',side*8.8,z,.82)
        place('pumpkin',side*8.5,z+.8,.92,R.random()*6)
        place('carved_pumpkin',side*7.7,z+1.0,.72,R.random()*.3)
    place('sign',side*6.8,30.5,.9,angle=side*-.18)

# Follow the ellipse with tangent rails, real end posts and deliberate dock gaps.
rail_count=50
rail_gaps=[]
for j in range(rail_count):
    a=j/rail_count*math.tau
    x=13.65*math.cos(a);z=7+16.65*math.sin(a)
    # South bridge opening plus two southeast/southwest mooring openings.
    gap=(z>17 and (abs(x)<4.0 or 5.0<abs(x)<9.4))
    if gap:rail_gaps.append([x,z]);continue
    dx=-13.65*math.sin(a);dz=16.65*math.cos(a)
    angle=math.atan2(-dz,dx)
    place('rail',x,z,angle=angle,height=.14,role='lake tangent railing; terminal posts included')

# Sparse maintained planting beds on land outside the stone lakeshore promenade.
for j in range(26):
    a=j/26*math.tau;x=20.0*math.cos(a);z=7+23.2*math.sin(a)
    if not tree_allowed(x,z,.5):continue
    place('fern' if j%3 else 'shrub',x,z,.8+R.random()*.3,R.random()*6)

bpy.context.view_layer.update()
for obj in objects:
    assert obj.parent is None
    assert obj.data.uv_layers.active
    if obj['asset_kind']!='rail':
        x,_,z=obj['park_position']
        assert not(abs(x)<5.2 and 25<z<90),obj.name
        assert not((x/13)**2+((z-7)/16)**2<1),obj.name
triangles=sum(len(o.data.loop_triangles) for o in objects)
unique_triangles=sum(len(m.loop_triangles) for m in templates.values())
print('LANDSCAPE_GEOMETRY_READY',len(objects),triangles,'triangles',flush=True)
print('LANDSCAPE_COUNTS',json.dumps({k:{'instances':sum(o.data==m for o in objects),'triangles_each':len(m.loop_triangles)}for k,m in templates.items()}),flush=True)
assert 120000<=triangles<=400000,triangles

# Export only authored asset collection, reusing repeated meshes in GLB.
bpy.ops.object.select_all(action='DESELECT')
for obj in objects:obj.select_set(True)
bpy.context.view_layer.objects.active=objects[0]
glb_path=OUT/'landscape-v1.glb'
bpy.ops.export_scene.gltf(filepath=str(glb_path),export_format='GLB',use_selection=True,
    export_apply=False,export_texcoords=True,export_normals=True,export_materials='EXPORT',
    export_cameras=False,export_lights=False,export_yup=True,export_extras=True)

# Preview-only equipment: neither floor nor lights belong to ASSET_LANDSCAPE.
def preview_link(obj):
    for col in list(obj.users_collection):col.objects.unlink(obj)
    preview.objects.link(obj)


bpy.ops.mesh.primitive_plane_add(size=250,location=(0,0,-.035))
floor=bpy.context.object;floor.name='PREVIEW_floor_not_asset';preview_link(floor)
floor_mat=bpy.data.materials.new('PREVIEW_neutral_ground');floor_mat.diffuse_color=(.14,.16,.12,1);floor_mat.use_nodes=True
floor_mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.14,.16,.12,1)
floor.data.materials.append(floor_mat)
# A simple preview lake/path indicates deliberately reserved space, not exported terrain.
bpy.ops.mesh.primitive_circle_add(vertices=96,radius=1,fill_type='NGON',location=park(0,-.025,7))
lake=bpy.context.object;lake.name='PREVIEW_reserved_lake_footprint';lake.scale=(13,16,1);preview_link(lake)
lm=bpy.data.materials.new('PREVIEW_reserved_water');lm.diffuse_color=(.04,.11,.13,1);lake.data.materials.append(lm)
bpy.ops.object.camera_add(location=(112,-159,126));camera=bpy.context.object;camera.name='PREVIEW_complete_pack';preview_link(camera)
camera.data.type='ORTHO';camera.data.ortho_scale=190
camera.rotation_euler=(Vector((0,-7,2))-camera.location).to_track_quat('-Z','Y').to_euler();scene.camera=camera
data=bpy.data.lights.new('PREVIEW_day_sun','SUN');data.energy=2.1;data.angle=math.radians(18)
sun=bpy.data.objects.new(data.name,data);preview.objects.link(sun);sun.rotation_euler=(math.radians(28),math.radians(-22),math.radians(-35))
scene.world.use_nodes=True;bg=scene.world.node_tree.nodes.get('Background');bg.inputs['Color'].default_value=(.22,.29,.38,1);bg.inputs['Strength'].default_value=.55
scene.render.engine='CYCLES';scene.cycles.samples=args.samples;scene.cycles.use_denoising=True
scene.cycles.max_bounces=4;scene.render.resolution_x=1800;scene.render.resolution_y=1500;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG';scene.render.use_stamp=False;scene.view_settings.view_transform='AgX'
scene.render.filepath=str(OUT/'complete-preview.png')
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'landscape-v1.blend'))
raw=glb_path.read_bytes();length=struct.unpack_from('<I',raw,12)[0];gltf=json.loads(raw[20:20+length])
assert all('TEXCOORD_0' in p['attributes'] and 'NORMAL' in p['attributes'] for m in gltf['meshes'] for p in m['primitives'])
assert len(gltf.get('materials',[]))<=6
corners=[o.matrix_world@Vector(c) for o in objects for c in o.bound_box]
report={'asset':'landscape-v1','stage':'Blender style-review pack; not integrated or runtime-tested',
    'source':'landscape-v1.blend','append_collection':'ASSET_LANDSCAPE','glb':'landscape-v1.glb',
    'coordinates':'park (x,y,z) -> Blender (x,-z,y); world transforms, no asset parents',
    'blender_version':bpy.app.version_string,'objects':len(objects),'templates':list(templates),
    'triangles_instanced_scene':triangles,'triangles_unique_templates':unique_triangles,
    'glb_meshes':len(gltf['meshes']),'glb_nodes':len(gltf['nodes']),'glb_materials':len(gltf.get('materials',[])),
    'glb_images':len(gltf.get('images',[])),'glb_bytes':len(raw),'glb_sha256':hashlib.sha256(raw).hexdigest(),
    'linked_mesh_instances':len(objects)-len(set(o.data.name for o in objects)),
    'maps':['landscape_basecolor.png','landscape_normal.png','landscape_orm.png'],'atlas_resolution':[SIZE,SIZE],
    'pbr':[{'name':m['name'],'base':'baseColorTexture' in m.get('pbrMetallicRoughness',{}),'normal':'normalTexture'in m,'metal_rough':'metallicRoughnessTexture'in m.get('pbrMetallicRoughness',{}),'double_sided':m.get('doubleSided',False)}for m in gltf.get('materials',[])],
    'bounds_blender':{'min':[min(v[i] for v in corners)for i in range(3)],'max':[max(v[i]for v in corners)for i in range(3)]},
    'planting':'Four real branching tree templates; individually curved leaf strips and branch-root flares, no spherical tree canopies. Foreground/midground specimens and two-depth perimeter/backdrop woodland.',
    'street_furniture':'Curved iron bench legs/arms, separated oak slats, fluted open stone urns, separate barrel staves/hoops, botanical sign easels, scrollwork tangent lake rails with posts and gaps.',
    'pumpkins':'Ten-lobed swept skin, bent stem and leaf. Carved version has actual eye/mouth openings, inner shell and cut-edge thickness.',
    'collision_seat_notes':'Tree trunk cylinder dimensions in object extras; benches have two local seat anchors. These are authoring annotations, not tested game collision/ride seating.',
    'rail_opening_sample_centers':rail_gaps,'placements':placements,
    'preview_only':'PREVIEW_ONLY_NOT_FOR_APPEND contains equipment/floor/lake footprint; append ASSET_LANDSCAPE only.',
    'license':'Original authored project geometry and deterministic image textures. No external models, fonts, texture downloads or paid services.',
    'limitations':'No runtime LOD/collision mesh build; performance and integrated day/night composition require parent scene review.'}
(OUT/'report.json').write_text(json.dumps(report,ensure_ascii=True,indent=2),encoding='utf-8')
print('LANDSCAPE_APPEND_READY',str(OUT/'landscape-v1.blend'),flush=True)
if not args.skip_render:
    bpy.ops.render.render(write_still=True)
    camera.data.type='PERSP';camera.data.lens=48
    camera.location=park(4.6,3.8,39.4)
    camera.rotation_euler=(Vector(park(8.15,1.05,32.8))-camera.location).to_track_quat('-Z','Y').to_euler()
    scene.render.resolution_x=1500;scene.render.resolution_y=1100
    scene.render.filepath=str(OUT/'foreground-detail.png')
    bpy.ops.render.render(write_still=True)
print('LANDSCAPE_DONE',triangles,'triangles',flush=True)
