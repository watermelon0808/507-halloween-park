"""Build the Lunar Court and both park pickups in a separate Blender process."""
import json
import math
import random
import sys
from collections import defaultdict
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
EDIT = ROOT / 'assets/production/main-park-boss-court'
GAME = ROOT / 'assets/world-v1/main-park-boss'
TAU = math.tau
SCENE = bpy.context.scene
COURT_ORIGIN = (0, 4, -197)
SIGN_DEPTH = 10.0
SIGN_POSTS = (-3.16, 3.16)


def make_collection(name):
    collection = bpy.data.collections.new(name)
    SCENE.collection.children.link(collection)
    return collection


def material(name, color, roughness, metal=0, glow=0, alpha=1):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, alpha)
    shader = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Alpha'].default_value = alpha
    if glow:
        shader.inputs['Emission Color'].default_value = (*color, 1)
        shader.inputs['Emission Strength'].default_value = glow
    if alpha < 1:
        mat.surface_render_method = 'BLENDED'
    return mat


def mesh_object(collection, name, verts, faces, mat, smooth=False):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    mesh.materials.append(mat)
    if smooth:
        for face in mesh.polygons:
            face.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    return obj


def loft(collection, name, rings, mat, smooth=False, closed=False):
    count = len(rings[0])
    verts = [vertex for ring in rings for vertex in ring]
    faces = []
    for row in range(len(rings) if closed else len(rings) - 1):
        a, b = row * count, ((row + 1) % len(rings)) * count
        for i in range(count):
            j = (i + 1) % count
            faces.append((a + i, a + j, b + j, b + i))
    if not closed:
        faces += [tuple(range(count)), tuple(range(len(verts) - count, len(verts)))]
    return mesh_object(collection, name, verts, faces, mat, smooth)


def prism(collection, name, polygon, z0, z1, mat, transform=lambda v: v, bevel=0):
    cx = sum(x for x, _ in polygon) / len(polygon)
    cy = sum(y for _, y in polygon) / len(polygon)
    profile = [(z0, .992), (z0 + bevel, 1), (z1 - bevel, 1), (z1, .977)] if bevel else [(z0, 1), (z1, 1)]
    rings = [[transform((cx + (x-cx)*scale, cy + (y-cy)*scale, z)) for x,y in polygon] for z,scale in profile]
    return loft(collection, name, rings, mat)


def box(collection, name, xy, size, heights, mat, angle=0, bevel=.012):
    x, y = xy
    w, d = (v / 2 for v in size)
    s, c = math.sin(angle), math.cos(angle)
    corners = [(x + a*c-b*s,y + a*s+b*c) for a,b in [(-w,-d),(w,-d),(w,d),(-w,d)]]
    return prism(collection, name, corners, *heights, mat, bevel=bevel)


def ring_vertices(radius, z=0, count=64, offset=0):
    return [(radius*math.cos(offset+i*TAU/count), radius*math.sin(offset+i*TAU/count), z) for i in range(count)]


def turn(collection, name, profile, mat, count=48, xy=(0,0), transform=None, closed=False, smooth=False):
    if transform is None:
        transform = lambda v: (v[0]+xy[0], v[1]+xy[1], v[2])
    return loft(collection, name, [[transform(v) for v in ring_vertices(radius,z,count)] for radius,z in profile], mat, smooth, closed)


def solid_band(collection, name, inner, outer, z0, z1, mat, count=64):
    return turn(collection,name,[(inner,z0),(outer,z0),(outer,z1),(inner,z1)],mat,count,closed=True)


def tube(collection, name, samples, mat, sides=8):
    rings = []
    for i, (point, radius) in enumerate(samples):
        before = Vector(samples[max(0,i-1)][0])
        after = Vector(samples[min(len(samples)-1,i+1)][0])
        direction = (after-before).normalized()
        up = Vector((0,0,1)) if abs(direction.z)<.88 else Vector((0,1,0))
        across = direction.cross(up).normalized()
        around = direction.cross(across)
        rings.append([Vector(point) + radius*(math.cos(j*TAU/sides)*across + math.sin(j*TAU/sides)*around) for j in range(sides)])
    return loft(collection,name,rings,mat,smooth=True)


def wheel_arc(inner,outer,a,b,steps=5):
    def vertices(radius,start,end):
        return [(radius*math.cos(start+(end-start)*i/steps),radius*math.sin(start+(end-start)*i/steps)) for i in range(steps+1)]
    return vertices(outer,a,b)+vertices(inner,b,a)


def crescent(radius,cut_radius,offset,steps=23):
    x=(radius*radius+offset*offset-cut_radius*cut_radius)/(2*offset)
    angle=math.acos(x/radius)
    y=math.sqrt(radius*radius-x*x)
    cut=math.atan2(y,x-offset)
    outer=[(radius*math.cos(a),radius*math.sin(a)) for a in [angle+(TAU-2*angle)*i/steps for i in range(steps+1)]]
    inner=[(offset+cut_radius*math.cos(a),cut_radius*math.sin(a)) for a in [-cut-(TAU-2*cut)*i/steps for i in range(1,steps)]]
    return outer+inner


def star(radius,inner,count=4):
    return [(r*math.sin(i*math.pi/count),r*math.cos(i*math.pi/count)) for i in range(count*2) for r in [radius if i%2==0 else inner]]


def oval(collection,name,center,radii,mat):
    rx,ry,rz=radii
    vals=[]
    for i in range(11):
        latitude=-math.pi/2+.03+(math.pi-.06)*i/10
        r,z=math.cos(latitude),rz*math.sin(latitude)
        vals.append([(center[0]+rx*r*math.cos(j*TAU/16),center[1]+ry*r*math.sin(j*TAU/16),center[2]+z) for j in range(16)])
    return loft(collection,name,vals,mat,smooth=True)


def arrival_path(collection,rng,mortar,stone,carved,patina,brass,ember):
    # Distance from the court center, X offset and half width.
    profile=[
        (8.40,0,2.52),(9.18,0,2.53),(9.98,0,2.56),(10.80,-.01,2.58),
        (11.66,-.04,2.57),(12.54,-.10,2.54),(13.40,-.18,2.41),
        (14.19,-.31,2.17),(14.95,-.44,1.94),(15.54,-.55,1.63),
    ]
    tones=[stone]
    for i,tone in enumerate([.144,.156,.171]):
        tones.append(material(f'Scalloped approach limestone {i+1}',(tone,tone*.94,tone*.85),.75+.035*i))

    def edge(profile_point,u):
        distance,x,width=profile_point
        return (x+u*width,-distance)

    outline=[edge(p,-1) for p in profile]+[edge(p,1) for p in reversed(profile)]
    prism(collection,'Arrival walk setting bed',outline,-.235,.047,mortar,bevel=.008)
    for row,(near,far) in enumerate(zip(profile,profile[1:])):
        cuts=[-1,-.67,-.34,0,.34,.67,1] if row%2==0 else [-1,-.84,-.50,-.17,.17,.5,.84,1]
        for a,b in zip(cuts,cuts[1:]):
            # Mirrored cuts taper with the paving outline. Interrupt each seam
            # with a narrow recessed joint physically separating the setts.
            polygon=[edge(near,a+.006),edge(near,b-.006),edge(far,b-.006),edge(far,a+.006)]
            polygon=[(x,y+(-.011 if i<2 else .011)) for i,(x,y) in enumerate(polygon)]
            prism(collection,'Staggered arrival sett',polygon,.039,.063+rng.choice([-.002,0,.002]),rng.choice(tones),bevel=.007)
        if row>=7:
            continue
        for side in [-1,1]:
            a=edge(near,side)
            b=edge(far,side)
            curb=[(a[0]+side*.007,a[1]-.014),(a[0]+side*.197,a[1]-.014),
                  (b[0]+side*.197,b[1]+.014),(b[0]+side*.007,b[1]+.014)]
            prism(collection,'Low chamfered approach curb',curb,-.013,.127,carved,bevel=.019)
            if row in [1,3,5]:
                x,y=(a[0]+b[0])/2,(a[1]+b[1])/2
                marker=[(x+side*.11+u,y+v) for u,v in star(.067,.024)]
                prism(collection,'Approach waymarker inlay',marker,.122,.138,brass,bevel=.003)

    bollards=[]
    for side in [-1,1]:
        x,y=side*2.95,-11.85
        box(collection,'Approach lantern masonry socket',(x,y),(.54,.54),(-.01,.17),carved,angle=math.pi/4,bevel=.024)
        turn(collection,'Fluted approach lantern foot',[(.22,.122),(.23,.19),(.162,.24),(.123,.38),(.093,.63),(.17,.70)],patina,count=12,xy=(x,y))
        turn(collection,'Dusk marker frosted lens',[(.125,.717),(.16,.766),(.15,.90),(.116,.97)],ember,count=8,xy=(x,y))
        turn(collection,'Lantern drip ledge',[(.080,.661),(.171,.701),(.176,.733),(.137,.751)],carved,count=8,xy=(x,y))
        turn(collection,'Patinated lantern cap',[(.166,.933),(.175,.974),(.085,1.061),(.051,1.070)],patina,count=8,xy=(x,y))
        turn(collection,'Lantern finial',[(.047,1.059),(.062,1.075),(.044,1.134),(.015,1.161)],brass,count=10,xy=(x,y))
        for k in range(8):
            c=k*TAU/8
            tube(collection,'Forged approach lantern stave',[((x+r*math.cos(c),y+r*math.sin(c),z),.012)
                 for z,r in [(.727,.150),(.768,.161),(.933,.148),(.969,.139)]],brass)
        bollards.append((x,y,.844))
    return outline,bollards


def entry_sign(collection, stone, carved, brass):
    field = material('Entrance plaque midnight enamel', (.034,.048,.068), .52)
    letter = material('Entrance plaque enamel gold lettering', (.84,.63,.30), .49, glow=.38)
    depth = -SIGN_DEPTH
    for x in SIGN_POSTS:
        box(collection,'Entrance sign grounded pier',(x,depth),(.76,.69),(-.25,.29),carved,bevel=.05)
        box(collection,'Entrance sign stone pilaster',(x,depth),(.45,.49),(.25,3.79),stone,bevel=.036)
        box(collection,'Entrance sign brass footing',(x,depth),(.51,.55),(.28,.36),brass,bevel=.022)
        box(collection,'Entrance sign pier cap',(x,depth),(.64,.62),(3.71,3.91),carved,bevel=.045)
    box(collection,'Entrance sign basalt surround',(0,depth),(6.48,.37),(2.65,3.77),carved,bevel=.07)
    box(collection,'Entrance sign brass lip',(0,depth-.193),(6.05,.05),(2.75,3.67),brass,bevel=.02)
    box(collection,'Entrance sign enamel plate',(0,depth-.231),(5.90,.051),(2.81,3.61),field,bevel=.023)
    for x in [-2.73,2.73]:
        def face(v):
            return (x + v[0], depth-.256-v[2], 3.21 + v[1])
        prism(collection,'Entrance sign compass relief',star(.103,.036),.005,.026,brass,transform=face)

    font_path = Path('C:/Windows/Fonts/msyh.ttc')
    if not font_path.is_file():
        raise FileNotFoundError(f'The sign requires its original Chinese font: {font_path}')
    text = bpy.data.curves.new('Cast entrance title lettering','FONT')
    text.font = bpy.data.fonts.load(str(font_path))
    text.body = '中央 BOSS 擂台'
    text.align_x = 'CENTER'
    text.align_y = 'CENTER'
    text.size = .56
    text.extrude = .012
    text.bevel_depth = .003
    text.bevel_resolution = 1
    text.materials.append(letter)
    source = bpy.data.objects.new('Entrance title type',text)
    collection.objects.link(source)
    source.location = (0,depth-.265,3.21)
    source.rotation_euler.x = math.pi/2
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(source.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.00003)
    bmesh.ops.dissolve_degenerate(bm, edges=list(bm.edges), dist=.00001)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    geometry = bpy.data.objects.new('Entrance sign raised Chinese lettering',mesh)
    geometry.matrix_world = source.matrix_world.copy()
    collection.objects.link(geometry)
    bpy.data.objects.remove(source,do_unlink=True)


def court_meshes(collection):
    rng=random.Random(507)
    mortar=material('Slate joints',(.027,.032,.045),.91)
    stone=material('Grey limestone cut face',(.128,.123,.122),.81)
    carved=material('Carved basalt',(.058,.072,.084),.78)
    patina=material('Bronze patina',(.042,.078,.072),.67)
    brass=material('Hammered brass',(.910,.72,.39),.43,metal=1)
    ember=material('Amber lantern glass',(.97,.28,.043),.44,glow=2.15)
    pavers=[material(f'Blasted basalt tone {i+1}',(v*.89,v,v*1.12),.73+i*.06) for i,v in enumerate([.105,.119,.132,.146])]
    turn(collection,'Continuous stone foundation',[(7.52,-.245),(7.59,-.15),(7.60,.038),(7.60,.13),(7.57,.15)],mortar,96)
    turn(collection,'Paver setting bed',[(7.555,.145),(7.555,.27)],mortar,96)
    solid_band(collection,'Machined rim',7.43,7.615,.14,.236,patina,96)
    solid_band(collection,'Bronze edge gleam',7.557,7.620,.226,.237,brass,96)
    for band,(inner,outer,count) in enumerate([(2.31,4.02,18),(4.04,5.77,24),(5.792,7.58,32)]):
        for i in range(count):
            angle=(i+(band%2)*.5)*TAU/count
            polygon=wheel_arc(inner,outer,angle+.002,angle+TAU/count-.002)
            prism(collection,f'Radial setts {band+1}.{i+1:02}',polygon,.264,.33,rng.choice(pavers),bevel=.013)
    box(collection,'Front first stone tread',(0,-7.76),(5.05,1.38),(-.235,.16),stone)
    box(collection,'Front upper stair tread',(0,-7.48),(4.82,.79),(.156,.321),stone)
    box(collection,'First tread bronze nosing',(0,-8.39),(4.57,.046),(.152,.169),brass,bevel=.004)
    for x in [-1.95,-.975,0,.975,1.95]:
        prism(collection,'Stair marker',[(x+a,-8.35+b) for a,b in star(.107,.037)],.165,.174,patina)
    turn(collection,'Carved boss plinth',[(2.11,.06),(2.15,.36),(2.15,.43),(2.01,.49),(1.85,.56),(1.82,1.39),(2.03,1.45),(2.08,1.55),(2.08,1.625),(2.015,1.64)],carved,64)
    solid_band(collection,'Lower plinth metal casting',1.80,1.901,.56,.617,patina)
    solid_band(collection,'Inlaid neck',1.79,1.878,1.355,1.385,brass)
    solid_band(collection,'Crown reveal',1.98,2.045,1.467,1.489,brass)
    solid_band(collection,'Reserved statue socket lattice',1.66,1.741,1.636,1.658,brass)
    for i in range(12):
        a=i*TAU/12
        ca,sa=math.cos(a),math.sin(a)
        box(collection,f'Boss panel {i+1:02}',(1.818*ca,1.818*sa),(.09,.60),(.66,1.27),stone,angle=a)
        def medallion(v):
            u,z,d=v
            return ((1.856+d)*ca-u*sa,(1.856+d)*sa+u*ca,z+1.0)
        prism(collection,f'Embossed eclipse {i+1:02}',crescent(.179,.145,.086),.004,.022,brass,transform=medallion)
        for rz in [.73,1.20]:
            box(collection,'Panel rivet',(1.87*ca,1.87*sa),(.055,.067),(rz-.022,rz+.022),brass,angle=a,bevel=.005)
    for i in range(8):
        a=(i+.5)*TAU/8
        pos=(math.cos(a)*3.68,math.sin(a)*3.68)
        def inlay(v):
            x,y,z=v
            return (pos[0]+x*math.cos(a)-y*math.sin(a),pos[1]+x*math.sin(a)+y*math.cos(a),z)
        prism(collection,'Paving compass insert',star(.255,.06),.324,.343,brass,transform=inlay)
    piers=[]
    lamp_points=[]
    for angle in (22,62,118,158):
        a=math.radians(angle)
        x,y=(6.38*math.cos(a),6.38*math.sin(a))
        piers.append((x,y))
        for size,z0,z1,mat in [
            ((1.16,1.10),.27,.46,stone), ((.96,.91),.466,.65,carved), ((.76,.73),.65,1.06,stone),
            ((.62,.60),1.06,2.38,carved), ((.83,.79),2.39,2.55,stone), ((.96,.91),2.56,2.67,carved),
        ]:
            box(collection,'Masonry pier plane',(x,y),size,(z0,z1),mat,angle=a)
        for lateral in [-.225,.225]:
            box(collection,'Pilaster nose',(x+.245*math.cos(a)+lateral*math.sin(a),y+.245*math.sin(a)-lateral*math.cos(a)),(.15,.105),(.995,2.41),stone,angle=a)
        box(collection,'Embedded pier belt',(x,y),(.795,.76),(1.00,1.065),patina,angle=a)
        box(collection,'Capital metal cheek',(x,y),(.972,.918),(2.548,2.569),brass,angle=a,bevel=.004)
        lx,ly=x-.66*math.cos(a),y-.66*math.sin(a)
        box(collection,'Sconce bracket',((x+lx)/2,(y+ly)/2),(.62,.145),(2.37,2.46),patina,angle=a)
        tube(collection,'Sconce chain',[((lx,ly,z),.034) for z in (2.455,2.31,2.25)],brass)
        turn(collection,'Closed lantern lens',[(.10,1.46),(.17,1.62),(.154,2.03),(.086,2.17)],ember,count=8,xy=(lx,ly))
        turn(collection,'Lantern crown',[(.18,2.032),(.165,2.098),(.10,2.235),(.032,2.27)],patina,count=8,xy=(lx,ly))
        turn(collection,'Lantern sill',[(.043,1.395),(.17,1.493),(.18,1.55)],patina,count=8,xy=(lx,ly))
        for k in range(8):
            c=k*TAU/8
            tube(collection,'Tapered cage stave',[((lx+r*math.cos(c),ly+r*math.sin(c),z),.014) for z,r in [(1.515,.166),(1.69,.17),(2.082,.153)]],brass)
        lamp_points.append((lx,ly,1.82))
    for span,(p1,p2) in enumerate(zip(piers,piers[1:])):
        x0,y0=p1
        x1,y1=p2
        length=math.hypot(x1-x0,y1-y0)
        dx,dy=(x1-x0)/length,(y1-y0)/length
        mid=(x0+x1)/2,(y0+y1)/2
        def arch_space(v):
            u,z,d=v
            return (mid[0]+u*dx-d*dy,mid[1]+u*dy+d*dx,z+2.655)
        radius=length/2-.34
        rise=1.13 if span==1 else .83
        pairs=11 if span==1 else 9
        for i in range(pairs):
            start,end=i*math.pi/pairs+.004,(i+1)*math.pi/pairs-.004
            vertices=[]
            for add in [.27,0]:
                seq=[start+(end-start)*j/3 for j in range(4)]
                if add==0:
                    seq.reverse()
                vertices.extend(((radius+add)*math.cos(t),(rise+add)*math.sin(t)) for t in seq)
            prism(collection,'Recessed stone voussoir',vertices,-.275,.275,stone if i%3 else carved,transform=arch_space,bevel=.035)
        for d in [-.287,.287]:
            underline=[(arch_space((radius*math.cos(t),rise*math.sin(t),d)),.025) for t in [math.pi*j/22 for j in range(23)]]
            tube(collection,'Continuous forged arch seam',underline,brass)
    approach,bollards=arrival_path(collection,rng,mortar,stone,carved,patina,brass,ember)
    entry_sign(collection,stone,carved,brass)
    return piers,lamp_points,approach,bollards


def pickup_meshes(coin, ghost):
    gold=material('Minted token brass',(.91,.778,.423),.27,metal=1,glow=.16)
    inset=material('Dark die field',(.068,.058,.027),.76)
    shine=material('Edge warm return',(.95,.66,.28),.32,metal=1,glow=.18)
    profile=[(.221,-.042),(.246,-.036),(.26,-.027),(.26,.027),(.246,.036),(.221,.042)]
    rings=[]
    for radius,axial in profile:
        ring=[]
        for i in range(96):
            a=i*TAU/96
            r=radius-(.007 if i%3==1 else 0) if radius>.25 else radius
            ring.append((r*math.cos(a),axial,.285+r*math.sin(a)))
        rings.append(ring)
    loft(coin,'Struck and reeded token',rings,gold)
    for side in [-1,1]:
        def coin_space(v):
            return (v[0],side*v[2],.285+v[1])
        turn(coin,'Recessed die field',[(.207,.041),(.207,.045)],inset,80,transform=coin_space)
        turn(coin,'Raised bead edge',[(.214,.040),(.23,.04),(.23,.054),(.214,.054)],shine,80,transform=coin_space,closed=True)
        prism(coin,'Minted moon',[(x-.026,y+.002) for x,y in crescent(.132,.105,.085)],.0438,.065,gold,transform=coin_space)
        prism(coin,'Minted star',[(x+.091,y+.04) for x,y in star(.045,.017)],.0438,.064,gold,transform=coin_space)
    vapor=material('Moonglass translucent skin',(.234,.67,.78),.43,glow=.48,alpha=.88)
    face=material('Moon shadow',(.013,.026,.057),.55)
    glint=material('Coral spark',(.97,.435,.24),.42,glow=1)
    profiles=[(.045,.34,.09,.014),(.09,.29,.11,.035),(.17,.17,.14,.084),(.27,.065,.085,.141),(.43,-.015,.04,.241),(.58,-.01,.02,.293),(.78,-.014,0,.326),(.96,-.035,0,.28),(1.09,-.04,0,.20),(1.16,-.044,0,.071),(1.18,-.044,0,.012)]
    rings=[[(x+r*math.cos(i*TAU/32),y+r*.72*math.sin(i*TAU/32),z+.019*r*math.cos(2*i*TAU/32)) for i in range(32)] for z,x,y,r in profiles]
    loft(ghost,'Continuous curled spectral body',rings,vapor,smooth=True)
    for side in [-1,1]:
        tube(ghost,'Spectral mantle digit',[
            ((side*.18,-.008,.654),.068),((side*.33,-.017,.645),.083),
            ((side*.433,-.043,.704),.075),((side*.481,-.04,.787),.038),
            ((side*.483,-.039,.805),.014)],vapor,sides=12)
        eye_x=side*.11-.034
        oval(ghost,'Shaped mask eye',(eye_x,-.212,.86),(.062,.033,.089),face)
        oval(ghost,'Warm eye light',(eye_x-.012,-.24,.877),(.019,.012,.028),glint)
    oval(ghost,'Small oval spirit mouth',(-.036,-.237,.739),(.049,.022,.055),face)


def make_batch(parent, source, collection, name):
    by_mat=defaultdict(list)
    for obj in source:
        by_mat[obj.data.materials[0]].append(obj)
    created=[]
    for mat,objects in by_mat.items():
        verts, faces, smooth = [], [], []
        for obj in objects:
            start=len(verts)
            verts.extend(tuple(obj.matrix_world@v.co) for v in obj.data.vertices)
            faces.extend(tuple(start+i for i in p.vertices) for p in obj.data.polygons)
            smooth.extend(p.use_smooth for p in obj.data.polygons)
        mesh=bpy.data.meshes.new(f'{name} · {mat.name}')
        mesh.from_pydata(verts,[],faces)
        mesh.update()
        mesh.materials.append(mat)
        for poly,shaded in zip(mesh.polygons,smooth):
            poly.use_smooth=shaded
        obj=bpy.data.objects.new(mesh.name,mesh)
        collection.objects.link(obj)
        obj.parent=parent
        created.append(obj)
    return created


def export(asset, groups):
    batch=make_collection('Temporary export batch')
    objects=[]
    for name, source in groups:
        parent=bpy.data.objects.new(name,None)
        batch.objects.link(parent)
        objects.append(parent)
        objects.extend(make_batch(parent,source.objects,batch,name))
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active=objects[0]
    bpy.ops.export_scene.gltf(filepath=str(asset),export_format='GLB',use_selection=True,export_yup=True,
                              export_normals=True,export_cameras=False,export_lights=False,export_extras=True)
    for obj in objects:
        bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.collections.remove(batch)


def publish_layout(piers,lamp_points,approach,bollards):
    origin=COURT_ORIGIN
    def point(x,y,z):
        return [round(origin[0]+x,6),round(origin[1]+y,6),round(origin[2]+z,6)]
    outlines=[
        ('main-boss-deck',[point(x,z,-y) for x,y,z in ring_vertices(7.535,.33,32)]),
        ('main-boss-tread-low',[point(x,.16,z) for x,z in [(-2.5,7.08),(2.5,7.08),(2.5,8.43),(-2.5,8.43)]]),
        ('main-boss-tread-high',[point(x,.321,z) for x,z in [(-2.38,7.1),(2.38,7.1),(2.38,7.865),(-2.38,7.865)]]),
    ]
    # The physics fan triangulator expects convex polygons. Pair the authored
    # cross-sections into individual paver bands instead of one concave path.
    sections=len(approach)//2
    for i in range(sections-1):
        row=[approach[i],approach[i+1],approach[-i-2],approach[-i-1]]
        outlines.append((f'main-boss-approach-{i+1}',[point(x,.064,-y) for x,y in row]))
    blocks=[]
    def collider(name,x,z,rx,rz,y0,y1):
        lo=point(x-rx,y0,z-rz)
        hi=point(x+rx,y1,z+rz)
        return dict(id=name,minX=lo[0],maxX=hi[0],minY=lo[1],maxY=hi[1],minZ=lo[2],maxZ=hi[2])
    for i,(z,rx,rz) in enumerate([(-1.65,1.15,.37),(-.94,1.72,.36),(0,2.025,.59),(.94,1.72,.36),(1.65,1.15,.37)]):
        blocks.append(collider(f'main-boss-plinth-{i+1}',0,z,rx,rz,.332,1.64))
    for i,(x,y) in enumerate(piers):
        blocks.append(collider(f'main-boss-pier-{i+1}',x,-y,.50,.50,.323,2.67))
    for i,(x,y,_) in enumerate(bollards):
        blocks.append(collider(f'main-boss-approach-lantern-{i+1}',x,-y,.36,.36,-.01,1.161))
    for i,x in enumerate(SIGN_POSTS,1):
        blocks.append(collider(f'main-boss-sign-post-{i}',x,SIGN_DEPTH,.38,.345,-.25,3.91))
    blocks.append(collider('main-boss-sign-panel',0,SIGN_DEPTH,3.24,.27,2.65,3.77))
    lights=[{'id':f'main-boss-{label}-light-{i+1}','position':point(x,z-.25,-y),'mode':'night',
             'candela':14,'range':7,'color':'#ffb55f'}
            for label,markers in [('court',lamp_points),('approach',bollards)]
            for i,(x,y,z) in enumerate(markers)]
    layout={'units':'metres','coordinates':'game X/Y-up/Z','origin':point(0,0,0),'statueSocket':point(0,1.658,0),
            'statueHeight':8,'statueAsset':'hero-court-8m.glb',
            'steward':point(0,.064,9.5),'arrival':point(0,.064,12.6),'reservedDeckRadius':7.62,
            'lights':lights,
            'walkSurfaces':[{'id':name,'gameVertices':vertices} for name,vertices in outlines],'colliders':blocks}
    (GAME/'layout.json').write_text(json.dumps(layout,indent=2)+'\n',encoding='utf-8')


def add_light(collection,name,kind,position,energy,color,size=4,target=(0,0,0)):
    light=bpy.data.lights.new(name,kind)
    light.energy,light.color=energy,color
    obj=bpy.data.objects.new(name,light)
    collection.objects.link(obj)
    obj.location=position
    if kind=='AREA':
        light.shape='DISK'
        light.size=size
        obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
    else:
        light.shadow_soft_size=size
    return light


def create_review(collection,lamp_points):
    ground=material('Review ground only',(.078,.084,.093),.91)
    box(collection,'Photography lower ground',(0,0),(200,200),(-.14,-.015),ground,bevel=0)
    camera_data=bpy.data.cameras.new('Entrance three-quarter')
    camera_data.lens=42
    camera=bpy.data.objects.new('Entrance three-quarter',camera_data)
    collection.objects.link(camera)
    camera.location=(13.4,-24.7,13.0)
    camera.rotation_euler=(Vector((-.3,-4.0,.95))-camera.location).to_track_quat('-Z','Y').to_euler()
    SCENE.camera=camera
    key=add_light(collection,'Large key','AREA',(-8,-6,13),1850,(1,.85,.70),7)
    fill=add_light(collection,'Cool skyline','AREA',(7,8,8),900,(.52,.67,1),7)
    warm=[add_light(collection,'Visible hanging amber','POINT',p,75,(1,.33,.12),.22) for p in lamp_points]
    SCENE.world.node_tree.nodes.get('Background').inputs[0].default_value=(.26,.31,.38,1)
    SCENE.render.engine='CYCLES'
    SCENE.cycles.samples=10
    SCENE.cycles.use_denoising=True
    SCENE.render.resolution_x=760
    SCENE.render.resolution_y=532
    SCENE.render.resolution_percentage=100
    return key,fill,warm


def review_renders(key,fill,warm):
    background=SCENE.world.node_tree.nodes.get('Background')
    for phase in ['day','night']:
        night=phase=='night'
        background.inputs[1].default_value=.10 if night else .57
        key.energy=410 if night else 1850
        key.color=(.61,.71,1) if night else (1,.85,.70)
        fill.energy=850 if night else 900
        for lamp in warm:
            is_bollard=lamp.shadow_soft_size<.17
            lamp.energy=(92 if night else 18) if is_bollard else (135 if night else 36)
        SCENE.render.filepath=str(EDIT/f'court-main-02-{phase}.png')
        bpy.ops.render.render(write_still=True)


def review_pickups(court,coin,ghost,key,fill,warm):
    court.hide_render=True
    for collection,x in ((coin,-.58),(ghost,.53)):
        collection.hide_render=False
        collection.hide_viewport=False
        for obj in collection.objects:
            obj.location.x=x
    camera=SCENE.camera
    camera.location=(-.58,-3.35,1.58)
    camera.rotation_euler=(Vector((0,0,.60))-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.lens=56
    for lamp in warm:
        lamp.energy=0
    key.energy=900
    fill.energy=1100
    SCENE.world.node_tree.nodes.get('Background').inputs[1].default_value=.4
    SCENE.render.filepath=str(EDIT/'pickups-review.png')
    bpy.ops.render.render(write_still=True)


def main():
    EDIT.mkdir(parents=True,exist_ok=True)
    GAME.mkdir(parents=True,exist_ok=True)
    # This script is run with --factory-startup in a separate process.
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()
    court=make_collection('01 · Lunar Court architecture')
    coin=make_collection('02 · Forged park token')
    ghost=make_collection('03 · Catchable spirit')
    photo=make_collection('04 · Off-game lighting and camera')
    SCENE.unit_settings.system='METRIC'
    piers,lamps,approach,bollards=court_meshes(court)
    pickup_meshes(coin,ghost)
    bpy.context.view_layer.update()
    export(GAME/'court.glb',[('LUNAR_BOSS_COURT',court)])
    if '--update-pickups' in sys.argv or not (GAME/'pickups.glb').is_file():
        export(GAME/'pickups.glb',[('COLLECTIBLE_COIN',coin),('COLLECTIBLE_GHOST',ghost)])
    publish_layout(piers,lamps,approach,bollards)
    key,fill,warm=create_review(photo,lamps)
    warm.extend(add_light(photo,'Arrival lantern pool','POINT',p,45,(1,.42,.19),.14) for p in bollards)
    coin.hide_render=ghost.hide_render=True
    coin.hide_viewport=ghost.hide_viewport=True
    SCENE.world.node_tree.nodes.get('Background').inputs[1].default_value=.57
    SCENE.render.image_settings.file_format='PNG'
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(EDIT/'lunar-court-main-02.blend'),compress=True)
    if '--render' in sys.argv:
        review_renders(key,fill,warm)
        if '--update-pickups' in sys.argv:
            review_pickups(court,coin,ghost,key,fill,warm)


if __name__=='__main__':
    main()
