"""New native-Z-up E2 ride assemblies. Build/save only; no rendering or live export.

The old ride scripts were read for construction mathematics, but no old mesh,
cabinet, texture or source blend is imported. All four silhouettes are rebuilt.
"""
import bpy
import bmesh
import sys
import json
import math
import hashlib
import numpy as np
from pathlib import Path
from mathutils import Vector, Matrix

BASE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASE / 'tools'))
OUT = BASE / 'assets/production/entrance-lake-v2/packs'
COLLECTION = 'ASSET_E2_RIDES'
PARTS, MARKERS, RIGS = [], [], {}
CACHE = {}
VERTEX_CACHE = {}
TAU = math.tau


def link(obj):
    for old in list(obj.users_collection):
        old.objects.unlink(obj)
    collection.objects.link(obj)
    return obj


def group(name, p=(0, 0, 0), parent=None, role=None):
    obj = bpy.data.objects.new(name, None)
    collection.objects.link(obj)
    obj.parent = parent
    obj.location = p
    obj.empty_display_type = 'PLAIN_AXES'
    obj.empty_display_size = .3 if role else 1
    if role:
        obj['role'] = role
        obj['validation'] = 'modeling-placeholder-awaiting-runtime-seat-and-transfer-check'
        MARKERS.append(obj)
    return obj


def metric_uv(data, tile=2):
    uv = data.uv_layers.new(name='UVMap') if not data.uv_layers else data.uv_layers[0]
    for poly in data.polygons:
        axis = max(range(3), key=lambda i: abs(poly.normal[i]))
        axes = [(1, 2), (0, 2), (0, 1)][axis]
        for li in poly.loop_indices:
            co = data.vertices[data.loops[li].vertex_index].co
            uv.data[li].uv = (co[axes[0]] / tile, co[axes[1]] / tile)


def mesh(name, verts, faces, material, parent=None, edge=0, smooth=True):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    bm=bmesh.new();bm.from_mesh(data)
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.000001)
    bmesh.ops.dissolve_degenerate(bm,edges=list(bm.edges),dist=.000001)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(data);bm.free();data.update()
    metric_uv(data)
    data.materials.append(material)
    obj = bpy.data.objects.new(name, data)
    collection.objects.link(obj)
    obj.parent = parent
    for f in data.polygons:
        f.use_smooth = smooth
    if edge:
        mod = obj.modifiers.new('Physical_edge_roundover', 'BEVEL')
        mod.width, mod.segments = edge, 2
    PARTS.append(obj)
    return obj


def box(name, p, size, material, parent=None, edge=.025):
    key = ('box', tuple(size), material.name, edge)
    if key in CACHE:
        src = CACHE[key]
        obj = src.copy()
        obj.data = src.data
        obj.name = name
        collection.objects.link(obj)
        obj.parent, obj.location = parent, p
        PARTS.append(obj)
        return obj
    x, y, z = [v / 2 for v in size]
    verts = [(i * x, j * y, k * z) for i, j, k in [(-1,-1,-1),(-1,-1,1),(-1,1,-1),(-1,1,1),(1,-1,-1),(1,-1,1),(1,1,-1),(1,1,1)]]
    faces = [(0,4,6,2),(1,3,7,5),(0,1,5,4),(2,6,7,3),(0,2,3,1),(4,5,7,6)]
    obj = mesh(name, verts, faces, material, parent, edge, False)
    obj.location = p
    CACHE[key] = obj
    return obj


def tube(name, points, radius, material, parent=None, sides=8, closed=False, radii=None):
    points = [Vector(p) for p in points]
    n = len(points)
    verts, faces = [], []
    distance = [0]
    for i in range(1, n):
        distance.append(distance[-1] + (points[i] - points[i-1]).length)
    previous = None
    for i, point in enumerate(points):
        a = points[(i-1) % n] if closed or i else points[0]
        b = points[(i+1) % n] if closed or i < n-1 else points[-1]
        tangent = (b-a).normalized()
        ref = Vector((0,0,1)) if abs(tangent.z) < .96 else Vector((0,1,0))
        right = tangent.cross(ref).normalized()
        if previous is not None and right.dot(previous) < 0:
            right.negate()
        up = tangent.cross(right).normalized()
        previous = right
        r = radii[i] if radii else radius
        for j in range(sides):
            a = j / sides * TAU
            verts.append(tuple(point + (right*math.cos(a)+up*math.sin(a))*r))
    rows = n if closed else n-1
    for i in range(rows):
        for j in range(sides):
            a=i*sides+j; b=i*sides+(j+1)%sides
            c=((i+1)%n)*sides+(j+1)%sides; d=((i+1)%n)*sides+j
            faces.append((a,b,c,d))
    if not closed:
        faces.extend([tuple(range(sides-1,-1,-1)),tuple((n-1)*sides+j for j in range(sides))])
    obj = mesh(name, verts, faces, material, parent)
    # A real cylindrical UV, measured along the sweep rather than a generated node.
    layer = obj.data.uv_layers[0]
    for poly in obj.data.polygons:
        for li in poly.loop_indices:
            vi = obj.data.loops[li].vertex_index
            row, column = divmod(vi, sides)
            layer.data[li].uv = (distance[row]/2, column/sides)
    return obj


def beam(name, a, b, radius, material, parent=None, end=None, sides=8):
    return tube(name,[a,b],radius,material,parent,sides,radii=[radius,end if end is not None else radius])


def ring(name, center, radii, material, parent=None, thickness=.04, plane='XY', n=64):
    cx,cy,cz=center; rx,ry=radii
    points=[]
    for j in range(n):
        a=j/n*TAU; u,v=math.cos(a)*rx,math.sin(a)*ry
        points.append((cx+u,cy+v,cz) if plane=='XY' else (cx+u,cy,cz+v) if plane=='XZ' else (cx,cy+u,cz+v))
    return tube(name,points,thickness,material,parent,8,True)


def lathe(name, profile, material, parent=None, sides=48):
    verts=[(math.cos(j/sides*TAU)*r,math.sin(j/sides*TAU)*r,z) for z,r in profile for j in range(sides)]
    faces=[]
    for row in range(len(profile)-1):
        for j in range(sides):
            a=row*sides+j; b=row*sides+(j+1)%sides
            faces.append((a,b,b+sides,a+sides))
    return mesh(name,verts,faces,material,parent)


def surface(name, fn, nu, nv, material, parent=None, thickness=0):
    verts=[fn(i/nu,j/nv) for i in range(nu+1) for j in range(nv+1)]
    faces=[]
    for i in range(nu):
        for j in range(nv):
            a=i*(nv+1)+j;faces.append((a,a+nv+1,a+nv+2,a+1))
    obj=mesh(name,verts,faces,material,parent)
    if thickness:
        mod=obj.modifiers.new('Real_shell_thickness','SOLIDIFY');mod.thickness=thickness
    return obj


def catmull(points,t,closed=False):
    count=len(points);v=(t%1)*count if closed else min(.999999,max(0,t))*(count-1);i=int(v);f=v-i
    def p(k):return Vector(points[k%count] if closed else points[min(count-1,max(0,k))])
    a,b,c,d=p(i-1),p(i),p(i+1),p(i+2)
    return .5*((2*b)+(-a+c)*f+(2*a-5*b+4*c-d)*f*f+(-a+3*b-3*c+d)*f*f*f)


def curve(name,points,radius,material,parent=None,samples=32,closed=False):
    return tube(name,[catmull(points,i/(samples if closed else samples-1),closed) for i in range(samples)],radius,material,parent,8,closed)


def loft(name,sections,material,parent=None,sides=16):
    """Contiguous varying elliptical sections, long axis in the native Y/Z plane."""
    verts,faces=[],[]
    for i,(center,rx,rz) in enumerate(sections):
        center=Vector(center)
        a=Vector(sections[max(0,i-1)][0]);b=Vector(sections[min(len(sections)-1,i+1)][0])
        tangent=(b-a).normalized();right=Vector((1,0,0));up=right.cross(tangent).normalized()
        for j in range(sides):
            angle=j/sides*TAU;verts.append(tuple(center+right*rx*math.cos(angle)+up*rz*math.sin(angle)))
    for i in range(len(sections)-1):
        for j in range(sides):
            a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
    faces.extend([tuple(range(sides-1,-1,-1)),tuple((len(sections)-1)*sides+j for j in range(sides))])
    return mesh(name,verts,faces,material,parent)


def clone_tree(src,parent,name):
    dst=src.copy();dst.name=name;dst.parent=parent;collection.objects.link(dst)
    if src.type=='MESH':PARTS.append(dst)
    if src.get('role'):MARKERS.append(dst)
    for child in src.children:clone_tree(child,dst,child.name+'_'+name)
    return dst


def fence(name,a,b,z,parent,opening=False):
    a,b=Vector(a),Vector(b);length=(b-a).length;n=max(1,math.ceil(length/1.25))
    for i in range(n+1):
        p=a.lerp(b,i/n)
        base=lathe(name+'_cast_foot',[(0,0),(0,.105),(.07,.105),(.13,.07),(.13,0)],iron,parent,12);base.location=(p.x,p.y,z)
        beam(name+'_picket',(p.x,p.y,z+.1),(p.x,p.y,z+1.07),.028,iron,parent)
        # Spear tips and copper collars have thickness rather than alpha cards.
        finial=loft(name+'_spear_tip',[((0,0,0),.06,.06),((0,0,.13),.004,.004)],copper,parent,8);finial.location=(p.x,p.y,z+1.07)
    for h in [.3,.9]:beam(name+'_rail',(a.x,a.y,z+h),(b.x,b.y,z+h),.026,iron,parent)
    for i in range(n):
        p=a.lerp(b,(i+.5)/n);ring(name+'_oval_scroll',(p.x,p.y,z+.61),(.16,.23),iron,parent,.014,'XZ',16)


def steps(name,center,width,rise,run,count,parent):
    x,y=center
    for i in range(count):box(name,(x,y+i*run,(i+1)*rise/2),(width,run+.03,(i+1)*rise),stone,parent,.025)


def seat_pair(name,x,y,z,parent,forward='Y'):
    seat=group(name,(x,y,z),parent,'seat_hip_anchor');seat['forward']='+Y' if forward=='Y' else '+X'
    if forward=='X':seat.rotation_euler.z=-math.pi/2
    eye=group(name.replace('seat','eye'),(0,0,.67),seat,'eye_anchor');eye['eye_height_above_hip']=.67
    return seat


def exact_vertex_bounds(objects):
    """Transform vertices, not rotated local boxes which exaggerate circular rims."""
    lows=[];highs=[]
    for obj in objects:
        key=obj.data.as_pointer()
        if key not in VERTEX_CACHE:
            values=np.empty(len(obj.data.vertices)*3,dtype=np.float64)
            obj.data.vertices.foreach_get('co',values)
            VERTEX_CACHE[key]=values.reshape((-1,3))
        matrix=np.asarray(obj.matrix_world,dtype=np.float64)
        world=VERTEX_CACHE[key]@matrix[:3,:3].T+matrix[:3,3]
        lows.append(world.min(axis=0));highs.append(world.max(axis=0))
    return np.min(lows,axis=0).tolist(),np.max(highs,axis=0).tolist()


def wheel_cabin(parent):
    # Bearing is beside the cabin's upper-middle region; the heavy bottom remains below it.
    body=group('Ferris_cabin_body',(0,0,0),parent)
    floor=lathe('Cabin_rolled_oval_floor',[(-1.38,0),(-1.38,1.13),(-1.25,1.2),(-1.13,1.15),(-1.13,0)],wood,body,48);floor.scale.y=.76
    ring('Cabin_lower_copper_heel',(0,0,-1.19),(1.18,.90),copper,body,.045)
    for i in range(6):
        a=i/6*TAU; x,y=math.cos(a)*1.11,math.sin(a)*.83
        beam('Cabin_structural_mullion',(x,y,-1.2),(x*.95,y*.95,1.32),.043,iron,body,end=.032)
        ring('Cabin_column_collar',(x,y,-.5),(.065,.065),copper,body,.018,n=12)
    # Lower skirt consists of rolled timber panels with copper borders, not a cube shell.
    for i in range(6):
        a=(i+.035)/6*TAU;b=(i+.965)/6*TAU
        surface('Cabin_curved_lower_panel',lambda u,v,a=a,b=b:(math.cos(a+(b-a)*u)*(1.12+.04*math.sin(v*math.pi)),math.sin(a+(b-a)*u)*.85,-1.14+v*.65),8,4,wine,body,.045)
        if i!=4:
            surface('Cabin_recessed_glass_panel',lambda u,v,a=a,b=b:(math.cos(a+(b-a)*u)*1.075,math.sin(a+(b-a)*u)*.80,-.46+v*1.72),8,2,glass,body,.012)
    for z in [-.51,1.29]:ring('Cabin_window_sill_and_head',(0,0,z),(1.12,.85),copper,body,.038)
    # Door is an independent hinged leaf on the approach (-Y) face.
    door=group('door',(0,-.82,-.45),body,'door_hinge');door['hinge_axis']='Z'
    for x in [-.34,.34]:beam('Cabin_door_stile',(x,0,0),(x,0,1.72),.035,copper,door)
    for z in [.0,.40,1.72]:beam('Cabin_door_rail',(-.34,0,z),(.34,0,z),.028,copper,door)
    box('Cabin_door_lower_moulded_panel',(0,0,.12),(.65,.065,.24),wine,door,.035)
    box('Cabin_door_glass',(0,.01,1.05),(.60,.014,1.20),glass,door,.004)
    curve('Cabin_cast_door_handle',[(.20,-.04,.75),(.25,-.12,.82),(.28,-.12,.98),(.23,-.04,1.02)],.022,copper,door,16)
    roof_profile=[(0,2.13),(.25,2.11),(.65,1.95),(1.02,1.62),(1.27,1.38)]
    for petal in range(6):
        def roof(u,v,petal=petal):
            q=v*(len(roof_profile)-1);j=min(len(roof_profile)-2,int(q));f=q-j
            r=roof_profile[j][0]*(1-f)+roof_profile[j+1][0]*f;z=roof_profile[j][1]*(1-f)+roof_profile[j+1][1]*f
            a=(petal+u)/6*TAU
            return (math.cos(a)*r,math.sin(a)*r*.79,z-math.sin(u*math.pi)*.07*v)
        surface('Cabin_six_lobed_copper_roof',roof,8,8,copper,body,.045)
        a=petal/6*TAU;curve('Cabin_roof_raised_seam',[(math.cos(a)*r,math.sin(a)*r*.79,z+.025) for r,z in roof_profile],.025,iron,body,24)
    crown=lathe('Cabin_pierced_crown_finial',[(2.08,0),(2.08,.13),(2.19,.16),(2.28,.09),(2.40,0)],copper,body,20)
    for y,sign in [(.47,1),(-.47,-1)]:
        cushion=box('Cabin_curved_bench_cushion',(0,y,-.69),(1.45,.47,.19),wine,body,.09)
        box('Cabin_bench_back',(0,y+sign*.18,-.32),(1.45,.12,.50),wood,body,.05)
        for x in [-.65,.65]:curve('Cabin_bench_arm_scroll',[(x,y-sign*.2,-.63),(x,y-sign*.22,-.27),(x,y+sign*.05,-.20)],.028,copper,body,16)
    seat=seat_pair('seat-ferris-00',0,.22,-.59,body);seat.rotation_euler.z=math.pi;seat['forward']='-Y'
    for x in [-.50,.50]:beam('Cabin_inside_safety_bar',(x,-.46,-.64),(x,-.46,-.23),.025,iron,body)
    beam('Cabin_inside_cross_bar',(-.5,-.46,-.23),(.5,-.46,-.23),.03,copper,body)
    beam('Cabin_rear_external_gimbal_bearing',(0,.92,0),(0,1.10,0),.12,copper,body,sides=16)
    return body


def build_ferris():
    ride=group('ride-ferris',(-31,82,0));RIGS['ferris']=ride
    ride['ride_id']='ferris';ride['wheel_radius']=12.5;ride['axle_height']=17
    for y in [-2.65,2.65]:
        for x in [-6.5,6.5]:
            box('Ferris_tiered_limestone_foot',(x,y,.22),(1.65,1.5,.44),stone,ride,.08)
            box('Ferris_cast_anchor_shoe',(x,y,.52),(.95,.9,.18),iron,ride,.035)
            beam('Ferris_tapered_primary_leg',(x,y,.60),(0,y*.25,17),.30,iron,ride,.18,12)
            for dx in [-.29,.29]:
                for dy in [-.24,.24]:beam('Ferris_visible_foundation_bolt',(x+dx,y+dy,.54),(x+dx,y+dy,.73),.045,copper,ride,sides=8)
        for h in [3,7,11]:
            f=h/17;xx=6.5*(1-f);yy=y*(1-f*.75)
            beam('Ferris_A_frame_cross_member',(-xx,yy,h),(xx,yy,h),.10,iron,ride)
        for sign in [-1,1]:
            beam('Ferris_lower_X_brace',(sign*5.3,y*.86,3),(sign*2.3,y*.52,11),.065,copper,ride)
    beam('Ferris_axle_thick_housing',(0,-1.22,17),(0,1.22,17),.46,iron,ride,sides=24)
    for y in [-1.05,1.05]:ring('Ferris_bearing_bronze_cap',(0,y,17),(.67,.67),copper,ride,.09,'XZ',48)
    rotor=group('rotor',(0,0,17),ride,'rotation_pivot');rotor['axis']='Y'
    for y in [-.47,.47]:
        ring('Ferris_segmented_outer_rolled_rail',(0,y,0),(12.5,12.5),iron,rotor,.16,'XZ',192)
        ring('Ferris_bronze_inset_trace',(0,y,0),(11.94,11.94),copper,rotor,.040,'XZ',192)
        ring('Ferris_inner_cast_hub',(0,y,0),(1.05,1.05),copper,rotor,.12,'XZ',48)
        for i in range(32):
            a=i/32*TAU;beam('Ferris_tensioned_spoke',(math.cos(a)*.75,y,math.sin(a)*.75),(math.cos(a)*12.42,y,math.sin(a)*12.42),.048 if i%4 else .075,iron,rotor)
    for i in range(48):
        a=i/48*TAU;b=(i+1)/48*TAU
        beam('Ferris_rim_lateral_truss',(math.cos(a)*12.5,-.47,math.sin(a)*12.5),(math.cos(b)*12.5,.47,math.sin(b)*12.5),.04,iron,rotor)
        beam('Ferris_rim_joint_sleeve',(math.cos(a)*12.5,-.56,math.sin(a)*12.5),(math.cos(a)*12.5,.56,math.sin(a)*12.5),.085,copper,rotor,sides=10)
    for i in range(96):
        a=i/96*TAU;lamp=lathe('Ferris_restrained_amber_bulb',[(0,0),(0,.045),(.08,.055),(.14,0)],glow,rotor,10);lamp.location=(math.cos(a)*12.20,-.60,math.sin(a)*12.20)
    prototype=None
    for i in range(8):
        a=-math.pi/2+i/8*TAU;pivot=group('cabin_pivot-ferris-%02d'%i,(math.cos(a)*12.5,-1.3,math.sin(a)*12.5),rotor,'counter_rotation_pivot');pivot['keep_level']=True;pivot['axis']='Y'
        beam('Ferris_real_lateral_cabin_axle',(math.cos(a)*12.5,-.50,math.sin(a)*12.5),(math.cos(a)*12.5,-.20,math.sin(a)*12.5),.11,copper,rotor,sides=12)
        if prototype is None:prototype=wheel_cabin(pivot)
        else:clone_tree(prototype,pivot,'Ferris_cabin_body_%02d'%i)
        for frame,angle in [(1,0),(1009,TAU)]:pivot.rotation_euler.y=-angle;pivot.keyframe_insert('rotation_euler',index=1,frame=frame)
    for frame,angle in [(1,0),(1009,TAU)]:rotor.rotation_euler.y=angle;rotor.keyframe_insert('rotation_euler',index=1,frame=frame)
    # Floor of bottom cabin is z3.12; generous perpendicular boarding landing and real stairs.
    box('Ferris_loading_platform',(0,-4.2,2.96),(5.8,4.0,.32),wood,ride,.06)
    steps('Ferris_thirteen_boarding_steps',(0,-10.72),2.8,.24,.36,13,ride)
    for x in [-2.9,2.9]:fence('Ferris_loading_guard',(x,-6.2),(x,-2.2),3.12,ride)
    for a,b in [(-2.9,-1.35),(1.35,2.9)]:fence('Ferris_loading_rear_guard',(a,-2.2),(b,-2.2),3.12,ride)
    group('entrance-ferris',(-1.0,-11.4,0),ride,'entrance');group('exit-ferris',(3.5,-7.0,0),ride,'exit')
    return ride


def horse(parent):
    # Continuous carved barrel, rising neck and muzzle: no sphere body/head placeholders.
    loft('Horse_continuous_barrel',[( (0,y,z),rx,rz) for y,z,rx,rz in [(-.83,1.15,.15,.23),(-.65,1.20,.34,.37),(-.28,1.23,.40,.40),(.15,1.25,.38,.42),(.48,1.30,.32,.39),(.62,1.40,.20,.28)]],ivory,parent,20)
    loft('Horse_swept_muscular_neck',[( (0,y,z),rx,rz) for y,z,rx,rz in [(.35,1.30,.29,.31),(.57,1.58,.27,.30),(.63,1.87,.20,.25),(.71,2.10,.17,.22),(.90,2.14,.18,.20)]],ivory,parent,20)
    loft('Horse_sculpted_head_and_lower_jaw',[( (0,y,z),rx,rz) for y,z,rx,rz in [(.76,2.13,.18,.22),(.93,2.13,.21,.26),(1.10,2.03,.17,.19),(1.36,1.97,.14,.13),(1.48,1.96,.13,.10)]],ivory,parent,20)
    for sign in [-1,1]:
        verts=[(sign*.09,.77,2.22),(sign*.22,.76,2.27),(sign*.20,.72,2.57),(sign*.10,.71,2.48),(sign*.11,.82,2.22)]
        mesh('Horse_pointed_carved_ear',verts,[(0,1,2,3),(0,4,1),(1,4,2),(2,4,3),(3,4,0)],ivory,parent,.018)
        box('Horse_inset_eye',(sign*.198,.97,2.16),(.035,.09,.065),iron,parent,.025)
        ring('Horse_bridle_eye_trim',(sign*.204,.97,2.16),(.068,.052),copper,parent,.012,'YZ',16)
        box('Horse_recessed_nostril',(sign*.131,1.36,2.00),(.018,.075,.055),iron,parent,.023)
        curve('Horse_mouth_incision',[(sign*.13,1.43,1.92),(sign*.15,1.28,1.91),(sign*.15,1.17,1.95)],.009,wood,parent,14)
        curve('Horse_tooled_bridle',[(sign*.19,.82,2.32),(sign*.23,.93,2.14),(sign*.16,1.30,1.99),(sign*.13,1.39,1.98)],.024,wine,parent,24)
        curve('Horse_leather_rein',[(sign*.16,1.31,2.01),(sign*.27,.85,1.75),(sign*.24,.30,1.84)],.019,wood,parent,24)
    # Layered carved mane ribbons have irregular swept edges and thickness.
    for strand in range(7):
        shift=(strand-3)*.038
        curve('Horse_carved_mane_strand',[(shift,.72,2.28),(shift,.50,2.12),(shift,.43,1.82),(shift,.20,1.52)],.035,wood,parent,22)
    leg_paths=[((-.26,.43,1.20),(-.28,.66,.63),(-.28,.90,.28),(-.28,.91,.08)),((.26,.43,1.20),(.28,.67,.72),(.28,.35,.55),(.28,.23,.42)),((-.27,-.52,1.13),(-.30,-.76,.66),(-.30,-.65,.23),(-.30,-.60,.08)),((.27,-.52,1.13),(.29,-.73,.69),(.29,-1.01,.40),(.29,-1.04,.23))]
    for index,path in enumerate(leg_paths):
        loft('Horse_tapered_curved_leg',[ (p,r,r*.95) for p,r in zip(path,[.105,.087,.065,.06])],ivory,parent,12)
        foot=path[-1];boot=box('Horse_carved_flat_hoof',(foot[0],foot[1]+.035,foot[2]-.025),(.18,.28,.16),iron,parent,.04)
    for i in range(5):
        shift=(i-2)*.035;curve('Horse_flowing_carved_tail',[(shift,-.73,1.40),(shift,-1.02,1.38),(shift+.08,-1.20,1.00),(shift+.02,-1.15,.62)],.055,wood,parent,26)
    def saddle(u,v):
        x=(u*2-1)*.37;y=(v*2-1)*.47-.08
        return(x,y,1.69-.22*(abs(x)/.37)**2+.13*abs(v*2-1)**5)
    surface('Horse_thick_sculpted_leather_saddle',saddle,14,18,wine,parent,.08)
    for side in [-1,1]:
        curve('Horse_saddle_rolled_piping',[(side*.37,-.55,1.59),(side*.37,-.08,1.46),(side*.37,.39,1.59)],.021,copper,parent,24)
        curve('Horse_stirrup_leather_strap',[(side*.33,-.12,1.55),(side*.43,-.12,1.1),(side*.44,-.12,.95)],.018,wood,parent,14)
        ring('Horse_open_metal_stirrup',(side*.44,-.12,.86),(.11,.12),copper,parent,.023,'YZ',20)
    beam('Horse_physical_grip_bar',(-.28,.30,1.84),(.28,.30,1.84),.035,copper,parent)
    beam('Horse_side_pole_cast_connector',(.30,.05,1.35),(.42,.05,1.35),.065,copper,parent)
    seat_pair('seat-carousel-00',0,-.07,1.78,parent)
    for i in range(8):
        y=-.42+i*.10;curve('Horse_saddle_quilt_stitch',[(-.24,y,1.60), (0,y,1.69),(.24,y,1.60)],.006,copper,parent,10)


def build_carousel():
    ride=group('ride-carousel',(31,27,0));RIGS['carousel']=ride;ride['ride_id']='carousel'
    lathe('Carousel_octagonal_cut_limestone_plinth',[(0,0),(0,7.1),(.12,7.3),(.3,7.3),(.45,7.05),(.45,0)],stone,ride,64)
    rotor=group('rotor-carousel',(0,0,.45),ride,'rotation_pivot');rotor['axis']='Z'
    lathe('Carousel_moulded_walnut_turntable',[(0,0),(0,6.75),(.14,6.9),(.42,6.9),(.58,6.72),(.58,0)],wood,rotor,96)
    for z,r in [(.15,6.88),(.49,6.80)]:ring('Carousel_deck_copper_moulding',(0,0,z),(r,r),copper,rotor,.035,n=128)
    lathe('Carousel_fluted_mirrored_central_mast',[(.55,0),(.55,1.16),(.75,1.25),(.90,1.1),(4.75,.83),(5.2,1.2),(5.45,1.2),(5.45,0)],iron,rotor,48)
    for i in range(8):
        a=i/8*TAU
        column=beam('Carousel_reeded_mast_column',(math.cos(a)*1.0,math.sin(a)*1.0,.92),(math.cos(a)*.84,math.sin(a)*.84,4.80),.055,copper,rotor)
        panel=box('Carousel_recessed_mirror_panel',(math.cos(a+.39)*.93,math.sin(a+.39)*.93,2.95),(.54,.055,2.35),glass,rotor,.045);panel.rotation_euler.z=a+.39+math.pi/2
    roof_profile=[(.0,8.25),(.4,8.18),(1.7,7.75),(3.4,6.85),(5.3,5.90),(7.0,5.62)]
    for petal in range(8):
        def roof(u,v,p=petal):
            q=v*5;j=min(4,int(q));f=q-j;r=roof_profile[j][0]*(1-f)+roof_profile[j+1][0]*f;z=roof_profile[j][1]*(1-f)+roof_profile[j+1][1]*f;a=(p+u)/8*TAU
            return(math.cos(a)*r,math.sin(a)*r,z-.11*math.sin(u*math.pi)*v)
        surface('Carousel_eight_curved_canopy_panels',roof,12,14,wine if petal%2 else iron,rotor,.07)
        a=petal/8*TAU;curve('Carousel_copper_canopy_rib',[(math.cos(a)*r,math.sin(a)*r,z+.04) for r,z in roof_profile],.045,copper,rotor,40)
        # Scalloped valance is a folded band with a shaped lower edge.
        surface('Carousel_cloth_scalloped_valance',lambda u,v,p=petal:(math.cos((p+u)/8*TAU)*6.97,math.sin((p+u)/8*TAU)*6.97,5.61-v*(.36+.16*math.sin(u*math.pi*3)**2)),24,3,wine,rotor,.027)
        a0=(petal+.06)/8*TAU;a1=(petal+.94)/8*TAU
        curve('Carousel_fretwork_swept_crown',[(math.cos(a0)*6.73,math.sin(a0)*6.73,5.32),(math.cos((a0+a1)/2)*6.75,math.sin((a0+a1)/2)*6.75,4.97),(math.cos(a1)*6.73,math.sin(a1)*6.73,5.32)],.034,copper,rotor,30)
    lathe('Carousel_spun_copper_roof_finial',[(8.22,0),(8.22,.18),(8.50,.23),(8.72,.10),(9.05,0)],copper,rotor,24)
    prototype=None
    for i in range(8):
        a=i/8*TAU;hp=group('horse_pivot-carousel-%02d'%i,(math.cos(a)*4.65,math.sin(a)*4.65,.82),rotor,'vertical_bob_pivot');hp.rotation_euler.z=a
        if prototype is None:horse(hp);prototype=hp
        else:
            for child in prototype.children:clone_tree(child,hp,child.name+'_%02d'%i)
        x,y=math.cos(a)*4.65+math.cos(a)*.42-math.sin(a)*.05,math.sin(a)*4.65+math.sin(a)*.42+math.cos(a)*.05
        beam('Carousel_burnished_horse_pole',(x,y,.55),(x,y,5.55),.045,copper,rotor,sides=12)
        for frame in range(1,1010,42):
            hp.location.z=.82+.20*math.sin((frame-1)/252*TAU+i*math.pi);hp.keyframe_insert('location',index=2,frame=frame)
    for frame,angle in [(1,0),(1009,TAU*2)]:rotor.rotation_euler.z=angle;rotor.keyframe_insert('rotation_euler',index=2,frame=frame)
    for a0,a1 in [(math.pi*.0,math.pi*1.39),(math.pi*1.76,math.pi*2.0)]:
        for i in range(12):
            a=a0+(a1-a0)*i/12;b=a0+(a1-a0)*(i+1)/12;fence('Carousel_outer_waiting_fence',(math.cos(a)*7.5,math.sin(a)*7.5),(math.cos(b)*7.5,math.sin(b)*7.5),0,ride)
    steps('Carousel_four_entry_steps',(0,-8.15),2.0,1.03/4,.37,4,ride)
    group('entrance-carousel',(0,-8.6,0),ride,'entrance');group('exit-carousel',(3.5,-7.5,0),ride,'exit')
    return ride


def ship_point(u,v,inset=0):
    x=(u*2-1)*4.0;q=abs(x/4);width=.055+1.30*max(0,1-q*q)**.38
    keel=.27+.90*q**2.5;rim=1.88+.31*q**3;a=v*math.pi
    return(x,(width-inset)*math.cos(a),keel+(rim-keel)*(1-math.sin(a)**.74)+inset*math.sin(a))


def build_pirate():
    ride=group('ride-pirate',(-32,28,0));RIGS['pirate']=ride;ride['ride_id']='pirate'
    for y in [-2.1,2.1]:
        for x in [-4.9,4.9]:
            box('Pirate_cut_stone_anchor',(x,y,.24),(1.35,1.2,.48),stone,ride,.07)
            beam('Pirate_primary_tapered_trestle',(x,y,.5),(0,y,10.85),.25,iron,ride,.17,12)
        beam('Pirate_A_frame_cross_tie',(-3.4,y,3.6),(3.4,y,3.6),.12,wood,ride,sides=10)
        beam('Pirate_bronze_splay_brace',(-3.4,y,3.6),(1.7,y,7.4),.07,copper,ride)
    beam('Pirate_main_housed_axle',(0,-2.5,10.85),(0,2.5,10.85),.27,iron,ride,sides=24)
    for y in [-2.32,2.32]:ring('Pirate_bearing_engraved_ring',(0,y,10.85),(.45,.45),copper,ride,.07,'XZ',40)
    swing=group('swing-pirate',(0,0,10.85),ride,'rotation_pivot');swing['axis']='Y'
    hull=group('hull-pirate',(0,0,-9.35),swing,'hull_model_origin')
    for x in [-3.0,3.0]:
        for y in [-1.1,1.1]:beam('Pirate_hull_suspension_lug',(0,y,0),(x,y,-8.2),.085,iron,swing,sides=10)
    for plank in range(12):surface('Pirate_curved_clinker_timber_strake',lambda u,v,p=plank:ship_point(u,p/12+.002+v*(1/12-.004)),60,3,wood,hull,.055)
    surface('Pirate_inner_hull_skin',lambda u,v:ship_point(u,v,.11),48,18,wood,hull,.025)
    surface('Pirate_cambered_plank_deck',lambda u,v:((u*2-1)*3.85,(v*2-1)*(.055+1.30*max(0,1-(((u*2-1)*3.85)/4)**2)**.38-.16),1.28+.21*abs(u*2-1)**5),48,14,wood,hull,.09)
    for side in [0,1]:tube('Pirate_swept_bronze_gunwale',[ship_point(i/80,side) for i in range(81)],.064,copper,hull)
    for i in range(13):tube('Pirate_iron_hull_rib',[ship_point(.045+i/12*.91,j/28,-.035) for j in range(29)],.043,iron,hull)
    tube('Pirate_deep_curved_keel',[(x,0,.23+.90*abs(x/4)**2.5) for x in [-4+i/10 for i in range(81)]],.075,iron,hull)
    for side in [-1,1]:
        for x in [-2.8,-1.4,0,1.4,2.8]:
            p=ship_point((x/4+1)/2,.10 if side>0 else .90,-.04);ring('Pirate_recessed_bronze_porthole',p,(.14,.14),copper,hull,.027,'XZ',24)
            disk=lathe('Pirate_dark_porthole_inset',[(0,0),(0,.12),(.025,.12),(.025,0)],iron,hull,24);disk.location=p;disk.rotation_euler.x=math.pi/2
    # Four rows of two seats face +X. Front detail remains below modeled eye line.
    for row in range(4):
        x=-2.25+row*1.48
        box('Pirate_oxblood_padded_bench',(x,0,1.64),(1.06,2.03,.22),wine,hull,.10)
        surface('Pirate_curved_timber_seat_back',lambda u,v,x=x:(x-.47-.05*math.sin(v*math.pi),(u*2-1)*1.02,1.57+v*.71),14,7,wood,hull,.10)
        tube('Pirate_seat_back_rolled_copper_edge',[(x-.48,-1.02,2.26),(x-.52,0,2.28),(x-.48,1.02,2.26)],.026,copper,hull)
        grip=group('lap_bar-pirate-%02d'%row,(x+.52,0,1.45),hull,'safety_bar_hinge');grip['axis']='Y'
        for side in [-1,1]:beam('Pirate_lap_bar_riser',(0,side*.86,0),(0,side*.86,.55),.035,iron,grip)
        beam('Pirate_real_handrail',(0,-.86,.55),(0,.86,.55),.045,copper,grip)
        for column,y in enumerate([-.52,.52]):seat_pair('seat-pirate-%02d'%(row*2+column),x,y,1.79,hull,'X')
    # Sculpted curled prow grows from the bow, without a flat slab silhouette.
    curve('Pirate_curled_copper_prow',[(3.5,0,1.6),(4.1,0,1.8),(4.4,0,2.0),(4.18,0,2.17),(3.98,0,2.05)],.095,copper,hull,36)
    for y in [-.21,.21]:curve('Pirate_prow_bone_volute',[(3.35,y,1.77),(3.68,y,1.99),(3.92,y,2.00),(3.89,y,1.86)],.024,ivory,hull,20)
    beam('Pirate_mast',(0,0,1.2),(0,0,6.55),.085,wood,hull,sides=14)
    beam('Pirate_upper_sail_yard',(0,-1.54,6.28),(0,1.54,6.28),.064,wood,hull,sides=12)
    def sail(u,v):return(.12+math.sin(u*math.pi)*math.sin(v*math.pi)*.37,(u*2-1)*1.40,3.72+v*2.48+.055*math.cos(u*TAU*4)*(1-v))
    surface('Pirate_billowing_thick_canvas_sail',sail,30,24,wine,hull,.017)
    for v in [0,.25,.5,.75,1]:tube('Pirate_visible_canvas_seam',[sail(i/30,v) for i in range(31)],.009,wood,hull,sides=6)
    # A raised bone crest follows the curved sail; no generated flat skull decal.
    ring('Pirate_open_skull_crest',( .49,0,5.17),(.38,.42),ivory,hull,.055,'YZ',36)
    for y in [-.14,.14]:ring('Pirate_crest_real_eye_hole',(.52,y,5.23),(.07,.09),ivory,hull,.025,'YZ',16)
    for y in [-.14,0,.14]:beam('Pirate_crest_teeth',(.49,y,4.82),(.49,y,4.67),.032,ivory,hull)
    for sign in [-1,1]:beam('Pirate_crossed_bones',(.46,-.55,4.34 if sign>0 else 4.66),(.46,.55,4.66 if sign>0 else 4.34),.045,ivory,hull)
    for y in [-1.3,1.3]:curve('Pirate_mast_tension_rope',[(0,y*.08,6.4),(1.7,y*.7,3.8),(3.3,y,1.8)],.015,wood,hull,32)
    box('Pirate_boarding_landing',(0,-2.35,2.68),(5.5,2.4,.3),wood,ride,.05)
    steps('Pirate_twelve_entry_steps',(-1.4,-7.48),2.0,.235,.34,12,ride)
    for x in [-2.75,2.75]:fence('Pirate_loading_platform_guard',(x,-3.55),(x,-1.25),2.83,ride)
    group('entrance-pirate',(-1.4,-8.3,0),ride,'entrance');group('exit-pirate',(3.4,-3.0,0),ride,'exit')
    for frame in range(1,1010,6):
        p=(frame-1)/1008;swing.rotation_euler.y=math.sin(p*TAU*3)*math.sin(p*math.pi)**.8*.87;swing.keyframe_insert('rotation_euler',index=1,frame=frame)
    return ride


def coaster_cart(parent):
    contour=[(-.73,.12),(-.88,.34),(-.84,.83),(-.70,.94),(.70,.94),(.84,.83),(.88,.34),(.73,.12)]
    verts=[(x*f,y,z) for y,f in [(-1.25,.78),(-.83,1),(.65,1),(1.20,.78)] for x,z in contour]
    faces=[]
    for row in range(3):
        for j in range(8):faces.append((row*8+j,row*8+(j+1)%8,(row+1)*8+(j+1)%8,(row+1)*8+j))
    shell=mesh('Coaster_sculpted_cast_car_shell',verts,faces,iron,parent,.045);mod=shell.modifiers.new('Car_wall_real_thickness','SOLIDIFY');mod.thickness=.07
    box('Coaster_two_person_padded_bench',(0,-.10,.62),(1.32,1.25,.20),wine,parent,.11)
    surface('Coaster_curved_backrest',lambda u,v:((u*2-1)*.65,-.63-.08*math.sin(u*math.pi),.63+v*.70),16,7,wine,parent,.14)
    lap=group('lap_bar',(0,.47,.55),parent,'safety_bar_hinge');lap['axis']='X'
    for sign in [-1,1]:curve('Coaster_padded_lap_bar_arm',[(sign*.64,0,0),(sign*.64,0,.52),(sign*.55,-.15,.57)],.035,iron,lap,20)
    beam('Coaster_actual_hand_grip',(-.55,-.15,.57),(.55,-.15,.57),.048,copper,lap)
    curve('Coaster_swept_nose_copper_trim',[(-.68,1.03,.52),(0,1.24,.69),(.68,1.03,.52)],.027,copper,parent,30)
    for y in [-1.28,1.28]:box('Coaster_articulated_coupler_socket',(0,y,.38),(.28,.26,.14),iron,parent,.035)
    for x in [-.78,.78]:
        for y in [-.85,.78]:
            wheel=lathe('Coaster_running_wheel',[(0,0),(0,.20),(.10,.20),(.13,.16),(.13,0)],iron,parent,20);wheel.rotation_euler.y=math.pi/2;wheel.location=(x,y,.11)
            hub=lathe('Coaster_copper_wheel_hub',[(0,0),(0,.085),(.04,.085),(.04,0)],copper,parent,16);hub.rotation_euler.y=math.pi/2;hub.location=(x+.14,y,.11)
            beam('Coaster_anti_lift_wheel_fork',(x,y,.30),(x,y,-.18),.035,iron,parent)
    for i,x in enumerate([-.33,.33]):seat_pair('seat-coaster-%02d'%i,x,-.10,.78,parent)


def build_coaster():
    ride=group('ride-coaster');RIGS['coaster']=ride;ride['ride_id']='coaster'
    control=[(-20.7,96,3.2),(-36,95.0,5.0),(-53,98,7.0),(-55,109,15.0),(-47,118,19.0),(-31,118,5.6),(-19,111,8.5),(-20.0,102,4.7)]
    samples=600;track=[catmull(control,i/samples,True) for i in range(samples)]
    frames=[]
    for i,p in enumerate(track):
        tangent=(track[(i+1)%samples]-track[(i-1)%samples]).normalized();right=Vector((tangent.y,-tangent.x,0)).normalized();up=right.cross(tangent).normalized();frames.append((p,tangent,right,up))
    for sign in [-1,1]:tube('Coaster_continuous_bronze_running_rail',[p+side*sign*.57 for p,_,side,_ in frames],.075,copper,ride,10,True)
    tube('Coaster_deep_box_spine',[p-up*.47 for p,_,_,up in frames],.115,iron,ride,10,True)
    for i in range(0,samples,6):
        p,t,right,up=frames[i];beam('Coaster_real_track_cross_tie',p-right*.75-up*.10,p+right*.75-up*.10,.052,iron,ride,sides=8)
        end=frames[(i+6)%samples][0]
        for sign in [-1,1]:beam('Coaster_triangular_lattice_web',p+right*sign*.50,end-up*.47,.033,iron,ride,sides=6)
    for i in range(0,samples,22):
        p,t,right,up=frames[i]
        for sign in [-1,1]:
            foot=p+right*sign*.95;foot.z=.18;box('Coaster_cast_concrete_footing',foot,(.82,.82,.36),stone,ride,.06)
            beam('Coaster_tapered_column',foot,p+right*sign*.22-up*.54,.145,iron,ride,.095,10)
        if p.z>8:
            a=p+right*.65;b=p-right*.65;a.z=p.z*.48;b.z=p.z*.48;beam('Coaster_column_lateral_brace',a,b,.063,copper,ride)
    # A real two-sided covered platform and station roof, leaving track and eye clearance open.
    station=group('Coaster_boarding_station',(-20.7,96,0),ride)
    for x in [-1.90,1.90]:box('Coaster_station_split_side_platform',(x,0,3.38),(1.65,7.8,.34),stone,station,.06)
    for x in [-2.55,2.55]:
        for y in [-3.45,3.45]:
            box('Coaster_station_moulded_foot',(x,y,3.72),(.48,.48,.34),stone,station,.035);beam('Coaster_station_iron_column',(x,y,3.88),(x,y,7.40),.07,iron,station)
    for side in [-1,1]:surface('Coaster_station_curved_roof',lambda u,v,side=side:(side*(.0+u*3.0),(v*2-1)*4.20,8.35-.70*u+.12*u*u),16,16,wood,station,.10)
    beam('Coaster_station_ridge_copper_cap',(0,-4.3,8.4),(0,4.3,8.4),.075,copper,station)
    for y in [-3.45,3.45]:
        for side in [-1,1]:beam('Coaster_station_open_roof_truss',(0,y,8.25),(side*2.7,y,7.45),.05,copper,station)
    fence('Coaster_station_left_waiting_guard',(-2.7,-3.9),(-2.7,3.9),3.55,station)
    fence('Coaster_station_right_front_guard',(1.1,-3.9),(2.7,-3.9),3.55,station)
    steps('Coaster_fourteen_station_steps',(-1.9,-8.5),1.6,3.55/14,.35,14,station)
    group('entrance-coaster',(-22.6,86.9,0),ride,'entrance');group('exit-coaster',(-17.4,92.5,0),ride,'exit')
    # Native demonstrator traverses a distance/time table: lift is slow, drops accelerate.
    distances=[0];costs=[0]
    for i in range(1,samples+1):
        a=track[i-1];b=track[i%samples];d=(b-a).length;distances.append(distances[-1]+d)
        speed=3.7 if i<samples*.56 and b.z>a.z else math.sqrt(max(18,2*9.81*(21-b.z)))
        costs.append(costs[-1]+d/speed)
    def pose(progress):
        value=(progress%1)*costs[-1];i=next((i for i in range(samples) if costs[i+1]>=value),samples-1);f=(value-costs[i])/max(1e-8,costs[i+1]-costs[i]);p=track[i].lerp(track[(i+1)%samples],f);t=frames[i][1];right=frames[i][2];up=frames[i][3]
        rotation=Matrix(((right.x,t.x,up.x),(right.y,t.y,up.y),(right.z,t.z,up.z))).to_quaternion();return p+up*.25,rotation
    prototype=None
    for train_index in range(2):
        train=group('train-coaster-%02d'%train_index,(0,0,0),ride,'train_container')
        for car_index in range(2):
            car=group('car-coaster-%02d-%02d'%(train_index,car_index),(0,0,0),train,'track_pose_pivot');car.rotation_mode='QUATERNION'
            if prototype is None:coaster_cart(car);prototype=car
            else:
                for child in prototype.children:clone_tree(child,car,child.name+'_%02d%02d'%(train_index,car_index))
            for frame in range(1,1010,6):
                progress=(frame-1)/1008+train_index*.5-car_index*2.65/distances[-1];p,q=pose(progress);car.location=p;car.rotation_quaternion=q;car.keyframe_insert('location',frame=frame);car.keyframe_insert('rotation_quaternion',frame=frame)
    ride['native_demo_duration_seconds']=42;ride['native_demo_path_length_m']=distances[-1]
    ride['native_demo_only']='Nonuniform loop preset; not server gameplay or seated-view verification.'
    return ride


def build():
    global collection,iron,copper,wood,wine,stone,ivory,glass,glow
    import entrance_v2_common as common
    protected_paths=[BASE/'tools/build-production-rides.py',BASE/'assets/production/rides-v1/rides-v1.blend']
    protected_before={str(p.relative_to(BASE)):hashlib.sha256(p.read_bytes()).hexdigest()for p in protected_paths if p.exists()}
    collection=common.reset(COLLECTION)
    mats=common.make_materials()
    iron,copper,wood,wine,stone,ivory,glass,glow=[mats[k]for k in ['iron','copper','wood','wine','stone','ivory','glass','glow']]
    scene=bpy.context.scene;scene.render.fps=24;scene.frame_start=1;scene.frame_end=1009
    for name,fn in [('ferris',build_ferris),('carousel',build_carousel),('pirate',build_pirate),('coaster',build_coaster)]:
        print('E2_RIDE_BUILD',name,flush=True);fn()
    for ride_id,root in RIGS.items():
        seats=[m for m in MARKERS if m.get('role')=='seat_hip_anchor'and root in ancestry(m)]
        for index,seat in enumerate(seats):
            seat.name='seat-%s-%02d'%(ride_id,index);seat['ride_id']=ride_id;seat['seat_index']=index
            for eye in seat.children:
                if eye.get('role')=='eye_anchor':eye.name='eye-%s-%02d'%(ride_id,index);eye['ride_id']=ride_id;eye['seat_index']=index
    scene.frame_set(1);bpy.context.view_layer.update()
    # Repeat axes and pivot names are per-ride semantic labels, never a flattened assembly.
    for ride_id,obj in RIGS.items():obj['e2_ride_id']=ride_id;obj['authoring_stage']='new-authored-draft-awaiting-offline-review'
    for obj in collection.all_objects:
        if obj.animation_data and obj.animation_data.action:
            action=obj.animation_data.action
            try:
                curves=action.fcurves if hasattr(action,'fcurves')else[fc for layer in action.layers for strip in layer.strips for bag in strip.channelbags for fc in bag.fcurves]
                for fc in curves:
                    for k in fc.keyframe_points:k.interpolation='LINEAR'
            except AttributeError:pass
    deps=bpy.context.evaluated_depsgraph_get();bounds={};checks={}
    for key,root in RIGS.items():
        objects=[o for o in collection.all_objects if o.type=='MESH'and any(p==root for p in ancestry(o))]
        lo,hi=exact_vertex_bounds(objects)
        bounds[key]={'min':lo,'max':hi,'size':[hi[i]-lo[i]for i in range(3)]}
        checks[key]={'meshObjects':len(objects),'seatAnchors':sum(m.get('role')=='seat_hip_anchor'and root in ancestry(m)for m in MARKERS),'eyeAnchors':sum(m.get('role')=='eye_anchor'and root in ancestry(m)for m in MARKERS)}
    invalid=[]
    for o in collection.all_objects:
        if not all(math.isfinite(v)for row in o.matrix_world for v in row):invalid.append(o.name)
        if o.type=='MESH'and not o.data.uv_layers:invalid.append(o.name+':missingUV')
    assert not invalid,invalid
    assert all(v['seatAnchors']==8 and v['eyeAnchors']==8 for v in checks.values()),checks
    motion_validation=validate_native_cycle()
    source_protection={str(p.relative_to(BASE)):hashlib.sha256(p.read_bytes()).hexdigest()for p in protected_paths if p.exists()}
    assert protected_before==source_protection,'Legacy source was modified.'
    extra={'assetDirection':'A entrance-to-lake approved concept; new assets unapproved','rides':checks,'boundsFrame1':bounds,'rigContract':{'axisSystem':'native Blender Z-up; X across, Y into park','ferris':'Y-axis rotor; eight counter-rotation pivots keep cabins level','carousel':'Z-axis rotor plus eight separate Z bob pivots','pirate':'Y-axis overhead swing pivot, hull child and four safety-bar hinges','coaster':'two independent train containers, each two track-pose cars; local +Y forward'},'nativeTimeline':{'frames':[1,1009],'fps':24,'seconds':42,'purpose':'offline demonstrator only; runtime timing and seat transfer not migrated','coaster':'speed-weighted lift/drop path table, no uniform t motion'},'uv':{'method':'real mesh UVs, planar dominant-face at 2m repeat; swept tubes have arc-length UV','normalMaps':'shared E2 CC0 PBR normal maps when available'},'reuse':{'geometryImported':False,'oldTexturesImported':False,'scope':'Only Catmull-Rom and loft/sweep mathematical construction ideas were reused from prior authored scripts. Every mesh and layout was regenerated in this independent source.'},'protectedLegacySha256':source_protection,'validation':{'finiteMatrices':True,'allMeshUVs':True,'seatCounts':32,'eyeCounts':32,'gpuRenderPerformed':False,'runtimeIntegrated':False,'visualApproval':False},'pending':['Root day/night and seated close renders; no GPU rendering was launched by this builder.','Runtime pivots/seat/eye transfer, first/third-person sightlines and a complete browser cycle remain unverified.','Collision proxy/safe walk routes will be derived and verified at integration; markers are modeling placeholders.','The material library may be rebound by root after the shared CC0 texture downloads finish.']}
    extra['validation']['legacyHashesUnchangedDuringBuild']=True
    extra['nativeChecks']=motion_validation
    extra['markers']=[{'name':m.name,'role':m.get('role'),'parent':m.parent.name if m.parent else None,'localPosition':list(m.location),'worldPositionFrame1':list(m.matrix_world.translation),'seat_index':m.get('seat_index'),'pendingValidation':m.get('validation')}for m in MARKERS]
    extra['runtimeOptimization']='Linked mesh source is editable. Dynamic-parent-aware material batching/LOD remains a later runtime export step; 2415+ source objects do not imply few draw calls.'
    common.finish_pack(collection,OUT/'rides.blend',extra)
    print('E2_RIDES_DONE',flush=True)


def ancestry(obj):
    parents=[]
    while obj.parent:obj=obj.parent;parents.append(obj)
    return parents


def validate_native_cycle():
    scene=bpy.context.scene
    sampled=list(range(1,1010,42));max_cabin_tilt=0;invalid=[];bounds={k:None for k in RIGS};positions=[]
    eyes=[o for o in MARKERS if o.get('role')=='eye_anchor']
    for frame in sampled:
        scene.frame_set(frame);bpy.context.view_layer.update()
        for o in collection.all_objects:
            if not all(math.isfinite(v)for row in o.matrix_world for v in row):invalid.append([frame,o.name])
        for o in collection.all_objects:
            if o.name.startswith('Ferris_cabin_body'):
                up=(o.matrix_world.to_3x3()@Vector((0,0,1))).normalized();max_cabin_tilt=max(max_cabin_tilt,math.acos(max(-1,min(1,up.z))))
        for key,root in RIGS.items():
            objects=[o for o in collection.all_objects if o.type=='MESH'and root in ancestry(o)]
            lo,hi=exact_vertex_bounds(objects)
            if bounds[key]is None:bounds[key]={'min':lo,'max':hi}
            else:
                bounds[key]['min']=[min(bounds[key]['min'][i],lo[i])for i in range(3)]
                bounds[key]['max']=[max(bounds[key]['max'][i],hi[i])for i in range(3)]
        car=bpy.data.objects.get('car-coaster-00-00');positions.append(tuple(car.matrix_world.translation))
    assert not invalid,invalid
    assert max_cabin_tilt<.0001,max_cabin_tilt
    scene.frame_set(1);bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get()
    sightlines=[]
    for eye in eyes:
        origin=eye.matrix_world.translation.copy();direction=(eye.matrix_world.to_3x3()@Vector((0,1,0))).normalized()
        remaining=2.0;cursor=origin.copy();solid=None;transparent=[]
        # Passing actual glass is permitted; solid metal/seat/head geometry is not hidden.
        for attempt in range(16):
            hit,point,normal,index,obj,matrix=scene.ray_cast(deps,cursor,direction,distance=remaining)
            if not hit:break
            travelled=(point-cursor).length
            mats=[m for m in obj.data.materials if m]if obj.type=='MESH'else[]
            if mats and all(m.get('e2_key')=='glass'for m in mats):
                transparent.append(obj.name);cursor=point+direction*.025;remaining-=travelled+.025
                if remaining<=0:break
            else:solid={'object':obj.name,'distance':(point-origin).length};break
        sightlines.append({'eye':eye.name,'solidHitWithin2m':solid,'glassSurfacesPassed':transparent})
    blocked=[r for r in sightlines if r['solidHitWithin2m']]
    print('E2_RIDES_SIGHTLINES',json.dumps(blocked),flush=True)
    delta=[(Vector(b)-Vector(a)).length for a,b in zip(positions,positions[1:])]
    return{'sampledFrames':sampled,'finiteAllMatrices':not invalid,'ferrisMaxCabinTiltRadians':max_cabin_tilt,'dynamicBounds':bounds,'seatedForward2mRays':sightlines,'opaqueForwardObstructions':len(blocked),'coasterFrameStepDisplacementRangeMetres':[min(delta),max(delta)],'coasterFrame1EndLoopErrorMetres':(Vector(positions[0])-Vector(positions[-1])).length,'scope':'Native geometry and sampled timeline only; this does not replace root rendered views or browser FP/TP/boarding checks.'}


if __name__=='__main__':
    build()
