"""Build the original, editable main-park entrance with the installed Blender."""
import bpy
import bmesh
import math
import json
import random
from pathlib import Path
from mathutils import Vector

BASE = Path(__file__).resolve().parents[1]
OUT = BASE / 'assets' / 'park'
OUT.mkdir(parents=True, exist_ok=True)
random.seed(507)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
ASSET = []
MATS = {}


def coord(p):
    return Vector((p[0], -p[2], p[1]))


def material(name, color, roughness=.7, metal=0, emission=None):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    node = mat.node_tree.nodes.get('Principled BSDF')
    node.inputs['Base Color'].default_value = (*color, 1)
    node.inputs['Roughness'].default_value = roughness
    node.inputs['Metallic'].default_value = metal
    if emission:
        node.inputs['Emission Color'].default_value = (*emission, 1)
        node.inputs['Emission Strength'].default_value = .15
    MATS[name] = mat
    return mat


stone = material('Gate_Limestone', (.39, .35, .29), .82)
light_stone = material('Gate_Carved_Limestone', (.56, .48, .35), .73)
dark_stone = material('Gate_Shadow_Stone', (.20, .25, .28), .85)
roof = material('Gate_Slate_Indigo', (.075, .105, .19), .64)
roof_violet = material('Gate_Slate_Violet', (.13, .10, .19), .68)
iron = material('Gate_Wrought_Iron', (.035, .045, .06), .4, .73)
bronze = material('Gate_Aged_Bronze', (.43, .27, .095), .4, .68)
wood = material('Gate_Dark_Walnut', (.19, .09, .045), .74)
warm = material('Gate_Glow_Warm', (.36, .16, .035), .25, .05, (1, .49, .13))
mint = material('Gate_Glow_Mint', (.025, .16, .14), .25, .05, (.15, .82, .58))
pumpkin_mat = material('Gate_Pumpkin_Orange', (.78, .245, .035), .65)
stem_mat = material('Gate_Pumpkin_Stem', (.18, .22, .065), .8)


def register(obj, mat, name, smooth=False):
    obj.name = name
    obj.data.materials.append(mat)
    if smooth and obj.type == 'MESH':
        for poly in obj.data.polygons:
            poly.use_smooth = True
    ASSET.append(obj)
    return obj


def bevel(obj, width=.035, segments=2):
    mod = obj.modifiers.new('Crafted edge rounding', 'BEVEL')
    mod.width = width
    mod.segments = segments
    return obj


def mesh(name, vertices, faces, mat, edge=0, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata([coord(p) for p in vertices], [], faces)
    data.update()
    bm = bmesh.new(); bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(data); bm.free()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    register(obj, mat, name, smooth)
    if edge:
        bevel(obj, edge)
    return obj


def block(name, p, size, mat, edge=.035):
    bpy.ops.mesh.primitive_cube_add(size=1, location=coord(p))
    obj = bpy.context.object
    obj.scale = (size[0], size[2], size[1])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    register(obj, mat, name)
    if edge:
        bevel(obj, edge)
    return obj


def ball(name, p, scale, mat, segments=16, rings=10):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=1, location=coord(p))
    obj = bpy.context.object
    obj.scale = (scale[0], scale[2], scale[1])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return register(obj, mat, name, True)


def tube(name, points, radius, mat, smooth=True):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.resolution_u = 3
    curve.bevel_depth = radius
    curve.bevel_resolution = 1
    spline = curve.splines.new('BEZIER' if smooth else 'POLY')
    if smooth:
        spline.bezier_points.add(len(points) - 1)
        for point, p in zip(spline.bezier_points, points):
            point.co = coord(p)
            point.handle_left_type = point.handle_right_type = 'AUTO'
    else:
        spline.points.add(len(points) - 1)
        for point, p in zip(spline.points, points):
            point.co = (*coord(p), 1)
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    return register(obj, mat, name)


def octagon(a, cut=.3):
    return [(-a+cut,-a),(a-cut,-a),(a,-a+cut),(a,a-cut),(a-cut,a),(-a+cut,a),(-a,a-cut),(-a,-a+cut)]


def loft(name, x, z, levels, mat, cut=.3, edge=.025):
    vertices = []
    for level in levels:
        y, radius, *shift = level
        sx, sz = (shift + [0, 0])[:2]
        for px, pz in octagon(radius, min(cut, radius * .35)):
            vertices.append((x + px + sx, y, z + pz + sz))
    faces = [tuple(range(7, -1, -1))]
    for row in range(len(levels) - 1):
        for j in range(8):
            k = (j + 1) % 8
            faces.append((row*8+j, row*8+k, (row+1)*8+k, (row+1)*8+j))
    faces.append(tuple((len(levels)-1)*8+j for j in range(8)))
    return mesh(name, vertices, faces, mat, edge)


def arch_points(w, h):
    points = [(-w/2, 0), (w/2, 0), (w/2, h*.61)]
    for i in range(1, 9):
        t = i/8
        points.append(((1-t)**2*w/2 + 2*(1-t)*t*w/2, (1-t)**2*h*.61 + 2*(1-t)*t*h*.83 + t*t*h))
    for i in range(1, 9):
        t = i/8
        points.append((2*(1-t)*t*(-w/2)+t*t*(-w/2), (1-t)**2*h+2*(1-t)*t*h*.83+t*t*h*.61))
    return points


def front_point(x, y, z, px, py, depth, angle):
    return (x + px*math.cos(angle) + depth*math.sin(angle), y+py, z-px*math.sin(angle)+depth*math.cos(angle))


def arch_solid(name, x, y, z, w, h, depth, mat, angle=0, edge=.015):
    points = arch_points(w, h)
    vertices = [front_point(x,y,z,px,py,d,angle) for d in [-depth/2,depth/2] for px,py in points]
    n=len(points)
    faces=[tuple(range(n-1,-1,-1)),tuple(range(n,n*2))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return mesh(name,vertices,faces,mat,edge)


def window_frame(x, y, z, w, h, angle=0, glow=warm):
    outer=arch_points(w*1.16,h*1.08)
    inner=[(px,py+.1) for px,py in arch_points(w*.83,h*.88)]
    n=len(outer)
    vertices=[]
    for depth in [-.10,.13]:
        vertices += [front_point(x,y,z,px,py,depth,angle) for px,py in outer+inner]
    faces=[]
    for i in range(n):
        j=(i+1)%n
        faces += [(i,j,n+j,n+i),(2*n+i,3*n+i,3*n+j,2*n+j),(i,2*n+i,2*n+j,j),(n+i,n+j,3*n+j,3*n+i)]
    mesh('Carved pointed window surround',vertices,faces,light_stone,.02)
    arch_solid('Recessed window glass',x,y+.1,z,w*.83,h*.88,.035,glow,angle,0)
    # The glass and tracery sit 18cm behind the projecting stone ring.
    for obj in ASSET[-2:]:
        if obj.name.startswith('Recessed'):
            obj.location += coord((-.18*math.sin(angle),0,-.18*math.cos(angle)))
    def p(px,py,d=.025): return front_point(x,y,z,px,py,d,angle)
    tube('Window mullion',[p(0,.15),p(0,h*.85)],.022,iron,False)
    tube('Window transom',[p(-w*.38,h*.41),p(w*.38,h*.41)],.021,iron,False)
    for side in [-1,1]:
        tube('Gothic tracery',[p(0,h*.56),p(side*w*.22,h*.71),p(side*w*.29,h*.8)],.018,bronze)


def boolean_cut(obj, cutter):
    bpy.context.view_layer.objects.active=obj
    mod=obj.modifiers.new('True recessed opening','BOOLEAN')
    mod.operation='DIFFERENCE'
    mod.solver='EXACT'
    mod.object=cutter
    bpy.ops.object.modifier_apply(modifier=mod.name)
    ASSET.remove(cutter)
    bpy.data.objects.remove(cutter,do_unlink=True)


def lantern(x,y,z,size=.65):
    levels=[(y-size*.5,.12*size),(y-size*.35,.35*size),(y+size*.3,.30*size),(y+size*.5,.1*size)]
    loft('Lantern amber glass',x,z,levels,warm,cut=.05,edge=.015)
    loft('Lantern copper cap',x,z,[(y+size*.27,.36*size),(y+size*.42,.38*size),(y+size*.62,.09*size)],bronze,cut=.07)
    loft('Lantern iron foot',x,z,[(y-size*.55,.15*size),(y-size*.38,.38*size)],iron,cut=.06)
    for angle in [i*math.pi/2+math.pi/4 for i in range(4)]:
        tube('Lantern cage',[(x+math.cos(angle)*size*.27,y-size*.4,z+math.sin(angle)*size*.27),(x+math.cos(angle)*size*.24,y+size*.35,z+math.sin(angle)*size*.24)],.018,iron,False)
    tube('Curled lantern bracket',[(x,y+size*.65,z),(x,y+size*.95,z-.1),(x,y+size*1.1,z-.32),(x,y+size*.9,z-.51)],.035,iron)


def pumpkin(x,y,z,radius,face=False):
    vertices=[]
    segments,rings=32,14
    for j in range(rings+1):
        phi=math.pi*j/rings
        for i in range(segments):
            theta=2*math.pi*i/segments
            ring=radius*math.sin(phi)*(1-.12*math.cos(theta*9))
            py=y+radius*.78*math.cos(phi)
            vertices.append((x+ring*math.cos(theta),py,z+ring*math.sin(theta)))
    faces=[]
    for j in range(rings):
        for i in range(segments):
            k=(i+1)%segments
            faces.append((j*segments+i,j*segments+k,(j+1)*segments+k,(j+1)*segments+i))
    mesh('Nine lobed pumpkin',vertices,faces,pumpkin_mat,0,True)
    tube('Crooked pumpkin stem',[(x,y+radius*.65,z),(x+.04,y+radius*.93,z),(x+.10,y+radius*1.10,z-.04)],radius*.12,stem_mat)
    if face:
        for side in [-1,1]:
            pts=[(x+side*radius*.28-radius*.12,y+radius*.15,z+radius*.84),(x+side*radius*.28+radius*.12,y+radius*.15,z+radius*.84),(x+side*radius*.28,y+radius*.40,z+radius*.78)]
            mesh('Jack lantern eye',pts,[(0,1,2)],iron)
        pts=[(x-radius*.38,y-radius*.13,z+radius*.87),(x,y-radius*.26,z+radius*.91),(x+radius*.38,y-radius*.13,z+radius*.87),(x+radius*.22,y-radius*.39,z+radius*.82),(x-radius*.23,y-radius*.39,z+radius*.82)]
        mesh('Jack lantern smile',pts,[tuple(range(5))],iron)


def roof_tower(x,z,side):
    levels=[(9.13,1.90),(9.4,1.78),(10.05,1.36),(10.85,1.08),(11.7,.88),(12.55,.68),(13.35,.39),(14.13 if side<0 else 13.95,.10,side*.13,.08)]
    loft('Curved bell slate roof',x,z,levels,roof,cut=.42,edge=.025)
    for y,a in [(9.2,1.95),(9.47,1.72),(10.1,1.34)]:
        loft('Roof folded copper eave',x,z,[(y-.035,a),(y+.035,a-.015)],bronze,cut=.43,edge=.012)
    # Separate slate courses follow the curved faces rather than a flat grid texture.
    for row in range(7):
        y0,a0,*_=levels[row]
        y1,a1,*_=levels[row+1]
        count=max(2,int(a0*2/.39))
        for face in range(4):
            angle=face*math.pi/2
            for col in range(count):
                u0=-.83+(col/count)*1.66+.015
                u1=-.83+((col+1)/count)*1.66-.015
                yy0=y0+.03; yy1=y1-.04
                pts=[front_point(x,0,z,u0*a0,yy0,a0+.025,angle),front_point(x,0,z,u1*a0,yy0,a0+.025,angle),front_point(x,0,z,u1*a1,yy1,a1+.025,angle),front_point(x,0,z,u0*a1,yy1,a1+.025,angle)]
                tile=mesh('Individual curved slate',pts,[(0,1,2,3)],roof_violet if (row+col+face)%5==0 else roof)
                solid=tile.modifiers.new('Slate thickness','SOLIDIFY');solid.thickness=.045
                bevel(tile,.018,1)
    # A small projecting roof window and its curved hood break the silhouette.
    arch_solid('Dormer walnut shell',x,10.2,z+1.2,1.00,1.35,.45,wood,0)
    window_frame(x,10.2,z+1.47,.72,1.1,0,mint if side<0 else warm)
    hood=[]
    for depth in [z+.97,z+1.75]:
        for i in range(9):
            px=-.69+i/8*1.38
            hood.append((x+px,11.45+.38*(1-(abs(px)/.69)**1.6),depth))
    faces=[(i,i+1,10+i,9+i) for i in range(8)]
    patch=mesh('Curved dormer hood',hood,faces,roof,.015)
    mod=patch.modifiers.new('Hood thickness','SOLIDIFY');mod.thickness=.08
    top=levels[-1][0]
    tube('Roof copper needle',[(x+side*.13,top-.02,z+.08),(x+side*.17,top+.22,z+.08)],.035,bronze)
    ball('Roof finial pearl',(x+side*.17,top+.25,z+.08),(.075,.10,.075),bronze,12,8)


def tower(x,z,side):
    loft('Cut corner tower footing',x,z,[(0,1.55),(.20,1.55),(.32,1.47),(.56,1.47),(.69,1.35)],dark_stone,cut=.33,edge=.045)
    body=loft('Tapered carved gate tower',x,z,[(.64,1.35),(3.3,1.35),(3.65,1.29),(6.0,1.29),(8.55,1.25),(8.85,1.48),(9.2,1.48)],stone,cut=.38,edge=0)
    for angle in [0,math.pi,math.pi/2,-math.pi/2]:
        for y,h,w in [(2.0,2.85,.88),(5.75,2.4,.83)]:
            if side>0 and angle==0 and y==2.0:
                continue
            face_radius=1.35 if y<4 else 1.29
            cx=x+math.sin(angle)*face_radius
            cz=z+math.cos(angle)*face_radius
            cut=arch_solid('Window cutter',cx,y,cz,w,h,1.05,stone,angle,0)
            boolean_cut(body,cut)
            window_frame(cx,y,cz,w,h,angle,mint if side<0 and y>4 else warm)
    # The east gate contains an attached, open-front porter's lodge.
    if side>0:
        cut=arch_solid('Porter lodge cutter',x,.82,z+1.31,1.65,2.65,1.1,stone,0,0)
        boolean_cut(body,cut)
        arch_solid('Porter lodge recess',x,.82,z+1.03,1.55,2.5,.045,wood,0,0)
        block('Porter oak counter',(x,1.3,z+1.39),(1.9,.17,.35),wood,.06)
        block('Porter counter bronze lip',(x,1.4,z+1.53),(1.9,.035,.10),bronze,.014)
        for i in range(5):
            ball('Tiny potion stock',(x+(i-2)*.24,1.61,z+1.23),(.07,.15,.07),mint if i%2 else warm,10,6)
        hood=[]
        for depth in [z+.72,z+1.58]:
            for i in range(13):
                px=-1.2+i/12*2.4
                hood.append((x+px,3.45+.72*(1-(abs(px)/1.2)**1.7),depth))
        patch=mesh('Porter lodge curved slate awning',hood,[(i,i+1,14+i,13+i) for i in range(12)],roof,.025)
        mod=patch.modifiers.new('Porter awning thickness','SOLIDIFY');mod.thickness=.10
        for sx in [-.9,.9]:
            tube('Porter awning scroll',[(x+sx,2.75,z+1.25),(x+sx,3.25,z+1.56),(x+sx,3.4,z+1.48),(x+sx,3.25,z+1.35)],.035,bronze)
    niche=arch_solid('Lantern niche cutter',x+side*.78,5.07,z+1.27,.64,1.35,.70,stone,0,0)
    boolean_cut(body,niche)
    bevel(body,.045,2)
    # Shallow carved stone courses and rounded capitals provide scale without a printed grid.
    for row in range(12):
        y=.95+row*.62
        for angle in [math.pi/4+i*math.pi/2 for i in range(4)]:
            a=1.18
            px=x+math.sin(angle)*a*1.17
            pz=z+math.cos(angle)*a*1.17
            block('Corner dressed stone',(px,y,pz),(.30,.23,.30),light_stone if row%3==0 else dark_stone,.035)
    for y,a in [(3.55,1.42),(5.15,1.36),(8.63,1.46),(8.88,1.55),(9.1,1.55)]:
        loft('Layered tower cornice',x,z,[(y-.06,a),(y+.06,a)],light_stone if y>8 else dark_stone,cut=.38,edge=.025)
    roof_tower(x,z,side)
    lantern(x+side*.78,5.65,z+1.34,.60)
    pumpkin(x+side*1.27,.30,z+1.26,.29,True)
    pumpkin(x-side*1.30,.23,z+1.31,.22)


tower(-11,56,-1)
tower(11,56,1)

# A structural stone arch: thirty-one distinct, bevelled voussoirs with mortar joints.
count=31
for i in range(count):
    a0=i/count*math.pi+.005
    a1=(i+1)/count*math.pi-.005
    vertices=[]
    for depth in [55.45,56.6]:
        for radius_x,radius_y in [(10.48,3.85),(11.35,4.75)]:
            for j in range(4):
                a=a0+(a1-a0)*j/3
                vertices.append((math.cos(a)*radius_x,6.25+math.sin(a)*radius_y,depth))
    faces=[]
    for j in range(3):
        faces += [(j,j+1,j+5,j+4),(j+8,j+12,j+13,j+9),(j,j+8,j+9,j+1),(j+4,j+5,j+13,j+12)]
    faces += [(0,4,12,8),(3,11,15,7)]
    mesh('Carved arch voussoir',vertices,faces,light_stone if i%4 else stone,.035)

# Recessed inner copper moulding and sparse forged scrolls leave the opening legible.
archline=[(math.cos(i/40*math.pi)*10.42,6.25+math.sin(i/40*math.pi)*3.78,56.68) for i in range(41)]
tube('Curved inner arch bronze moulding',archline,.055,bronze,False)
for side in [-1,1]:
    for offset in [2.5,5.7,8.4]:
        cx=side*offset
        cy=6.3+3.2*math.sqrt(max(0,1-(offset/10.5)**2))
        points=[]
        for j in range(27):
            a=j/26*math.pi*2.0
            radius=.65*(1-j/34)
            points.append((cx+side*math.cos(a)*radius,cy+math.sin(a)*radius*.68,56.78))
        tube('Forged iron spiral',points,.038,iron)
        tube('Forged leaf stem',[(cx,cy+.25,56.78),(cx+side*.5,cy+.7,56.78),(cx+side*.8,cy+.6,56.78)],.026,bronze)

# A sculpted moon-and-bat crest replaces the large rectangular title board.
for side in [-1,1]:
    pts=[(0,11.3,56.83),(side*.65,11.95,56.83),(side*1.65,11.9,56.83),(side*2.15,11.5,56.83),(side*1.4,11.65,56.83),(side*1.1,11.15,56.83),(side*.7,11.48,56.83),(side*.35,11.15,56.83)]
    bat=mesh('Forged bat crest wing',pts,[tuple(range(len(pts)))],iron,.015)
    mod=bat.modifiers.new('Forged crest thickness','SOLIDIFY');mod.thickness=.10
ball('Crest gilded moon',(0,11.35,56.9),(.39,.48,.08),bronze,24,16)
ball('Crest moon shadow',(.16,11.48,56.99),(.29,.35,.055),iron,20,12)
for side in [-1,1]:
    ball('Crest amber eye',(side*.09,11.3,57.0),(.035,.05,.025),warm,10,6)

garland=[]
for i in range(33):
    x=-10.1+i/32*20.2
    y=7.15-.63*math.sin(i/32*math.pi)
    garland.append((x,y,56.95))
tube('Warm lantern garland cable',garland,.019,iron,False)
for i in range(21):
    x=-9.7+i/20*19.4
    y=7.15-.63*math.sin((x+10.1)/20.2*math.pi)
    tube('Hanging bulb cord',[(x,y,56.95),(x,y-.12,56.95)],.012,iron,False)
    ball('Garland amber bulb',(x,y-.20,56.95),(.065,.10,.065),warm,12,8)

# Preserve editable construction pieces separately from the merged game meshes.
source_collection=bpy.data.collections.new('SOURCE_EDITABLE_unhide_to_edit')
bpy.context.scene.collection.children.link(source_collection)
source_collection.hide_render=True
source_collection.hide_viewport=True
for obj in ASSET:
    copy=obj.copy();copy.data=obj.data.copy();copy.name='SOURCE__'+obj.name
    source_collection.objects.link(copy)

# Apply construction modifiers and merge by material, producing twelve draw primitives.
for obj in list(ASSET):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active=obj
    if obj.type=='CURVE':
        bpy.ops.object.convert(target='MESH')
    for mod in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)

merged=[]
for mat in MATS.values():
    objects=[obj for obj in list(bpy.context.scene.objects) if not obj.name.startswith('SOURCE__') and obj.type=='MESH' and obj.data.materials and obj.data.materials[0]==mat]
    if not objects:
        continue
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active=objects[0]
    bpy.ops.object.join()
    obj=bpy.context.object
    obj.name='Crafted_Entrance__'+mat.name
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    # Preserve the rounded silhouette while removing redundant micro-bevel vertices.
    reduction=obj.modifiers.new('Web delivery simplification','DECIMATE')
    reduction.ratio=.55;reduction.use_collapse_triangulate=True
    bpy.ops.object.modifier_apply(modifier=reduction.name)
    for polygon in obj.data.polygons:
        polygon.use_smooth=True
    weighted=obj.modifiers.new('Weighted bevel normals','WEIGHTED_NORMAL')
    weighted.keep_sharp=True;weighted.weight=50
    bpy.ops.object.modifier_apply(modifier=weighted.name)
    merged.append(obj)
ASSET=merged

for obj in ASSET:
    obj.data.calc_loop_triangles()
triangles=sum(len(obj.data.loop_triangles) for obj in ASSET)

bpy.ops.object.select_all(action='DESELECT')
for obj in ASSET:
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(OUT/'crafted-entrance.glb'),export_format='GLB',use_selection=True,export_apply=True,export_materials='EXPORT',export_texcoords=False,export_normals=True,export_cameras=False,export_lights=False)

# A neutral, editable studio setup is saved with the blend, but is not exported.
bpy.ops.mesh.primitive_plane_add(size=200,location=coord((0,-.04,56)))
ground=bpy.context.object;ground.name='PREVIEW_ground'
ground_mat=bpy.data.materials.new('PREVIEW_ground_material');ground_mat.diffuse_color=(.025,.04,.05,1);ground.data.materials.append(ground_mat)
bpy.ops.object.camera_add(location=coord((27,9.5,86)))
camera=bpy.context.object;camera.name='PREVIEW_camera';camera.data.lens=46
camera.rotation_euler=(coord((0,6.8,56))-camera.location).to_track_quat('-Z','Y').to_euler()
scene=bpy.context.scene;scene.camera=camera
for name,pos,power,size,color in [('Key',(3,19,73),3400,14,(1,.78,.52)),('Fill',(-23,14,57),2400,13,(.26,.45,1)),('Rim',(1,17,37),3900,11,(.28,.67,1))]:
    data=bpy.data.lights.new('PREVIEW_'+name,'AREA');data.energy=power;data.shape='DISK';data.size=size;data.color=color
    obj=bpy.data.objects.new('PREVIEW_'+name,data);scene.collection.objects.link(obj);obj.location=coord(pos);obj.rotation_euler=(coord((0,6,56))-obj.location).to_track_quat('-Z','Y').to_euler()
try:
    scene.render.engine='BLENDER_EEVEE'
except TypeError:
    scene.render.engine='BLENDER_EEVEE_NEXT'
scene.render.resolution_x=1440;scene.render.resolution_y=960;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.world.color=(.045,.055,.095)
scene.view_settings.view_transform='AgX'
scene.render.filepath=str(OUT/'entrance-preview-day.png')
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'crafted-entrance.blend'))
bpy.ops.render.render(write_still=True)
for mat in [warm,mint]:
    mat.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=3
scene.world.color=(.006,.009,.025)
for obj in scene.objects:
    if obj.type=='LIGHT':obj.data.energy*=.30
scene.render.filepath=str(OUT/'entrance-preview-night.png')
bpy.ops.render.render(write_still=True)

report={'asset':'crafted-entrance.glb','triangles':triangles,'materials':len(ASSET),'mesh_draws':len(ASSET),'glb_bytes':(OUT/'crafted-entrance.glb').stat().st_size,'blender':bpy.app.version_string,'world_coordinates':True,'textures':'None; original geometry and glTF PBR factors','central_walkway':'x -9..9 open below 6m','tower_body':'center +/-11,z56; within +/-1.6 below9.3m','tower_roof':'within +/-2.02; height9.1..14.55m'}
(OUT/'build-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print('PARK_ART_BUILD',json.dumps(report,ensure_ascii=False))
