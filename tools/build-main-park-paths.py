"""Build the main street's wayfinding, rest stops and lighting in Blender."""

import hashlib
from importlib import import_module
from importlib.util import module_from_spec, spec_from_file_location
import json
import math
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'assets/production/world-v1/main-park-paths'
RUNTIME = ROOT / 'assets/world-v1/main-park-paths'
spec = spec_from_file_location('court_parts', Path(__file__).with_name('build-main-park-boss-court.py'))
parts = module_from_spec(spec)
spec.loader.exec_module(parts)

# Measured road-edge foundations, clear of the walkways in both day and night.
SIGNS = [
    ((-7, 4.06, 36), '入园 · 迎宾木马', 'up', 12),
    ((-4, 4.06, 2), '幻夜旋转木马', 'left', 8),
    ((-8, 4.06, -80), '中央 BOSS 擂台', 'up', 8),
    ((-39, 4.00, -.5), '西区 · 幽灵海盗船', 'left', 20),
    ((-99, 4.00, -36.5), '月坠跳楼机', 'left', 34),
    ((-93, 4.00, -78), '暗林过山车', 'up', 18),
    ((-7, 4.06, -113), '西区 · 过山车', 'left', 0),
    ((11, 4.00, -201), '月湖栈桥 · 湖心剧场', 'right', -6),
    ((15, 8.03, -323), '北岸摩天轮', 'up', -15),
]
RESTS = [((-8, 4.06, -51), 78), ((8, 4.06, -54), -78), ((-56, 4.00, -10), 54), ((-120, 4.00, -64), 74)]

# Tested walk lines from the gate across the west lawn to each ticket window.
WEST_WALKS = {
    'welcome': [(0,7),(-6,6),(-17,6),(-22,3),(-27,-4.208)],
    'pirate': [(-27,-4.208),(-44,-4),(-52,-13),(-61,-24),(-75,-33),(-86.968,-40.404)],
    'drop': [(-86.968,-40.404),(-101,-40),(-110,-45),(-115,-61),(-113,-72),(-108,-79.64)],
    'coaster': [(-108,-79.64),(-97,-80),(-89,-86),(-87,-101),(-81,-110),(-76,-116),(-76,-120),(-80,-120)],
    'avenue': [(-76,-120),(-48,-123),(-29,-123),(-19,-118.5),(-6,-118),(0,-120)],
}


def texture(material, name, colour):
    image = bpy.data.images.new(name, width=96, height=96, alpha=False)
    pixels = []
    for v in range(96):
        for u in range(96):
            x, y = u * math.tau / 96, v * math.tau / 96
            grain = 1 + .10 * math.sin(x * 9 + math.sin(y * 3)) + .065 * math.cos(x * 4 - y * 11)
            pixels.extend([c * grain for c in colour] + [1])
    image.pixels.foreach_set(pixels)
    image.pack()
    nodes = material.node_tree.nodes
    node = nodes.new('ShaderNodeTexImage')
    node.image = image
    shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    material.node_tree.links.new(node.outputs['Color'], shader.inputs['Base Color'])


def title(collection, font, label, ivory):
    data = bpy.data.curves.new(label, 'FONT')
    data.font = font
    data.body = label
    data.align_x = data.align_y = 'CENTER'
    data.size = .215
    data.extrude = .008
    data.resolution_u = data.render_resolution_u = 5
    data.materials.append(ivory)
    lettering = bpy.data.objects.new(label, data)
    collection.objects.link(lettering)
    lettering.location = (.18, -.095, 1.77)
    lettering.rotation_euler.x = math.pi / 2


def make_lantern(collection, metal, glass, x, y, z):
    parts.turn(collection, 'Veiled amber glass',[(.106,z),(.116,z+.025),(.118,z+.26),(.092,z+.30)],glass,12,xy=(x,y))
    parts.turn(collection, 'Cast lantern lid',[(.14,z+.29),(.145,z+.333),(.09,z+.384),(.03,z+.414)],metal,12,xy=(x,y))
    for i in range(5):
        a = i * math.tau / 5
        u,v = x + .117*math.cos(a), y + .117*math.sin(a)
        parts.tube(collection,'Lamp glazing bars',[((u,v,z+.018),.011),((u,v,z+.294),.011)],metal,6)


def sign(collection, font, label, direction, materials):
    stone, wood, metal, edge, ivory, glass, leaf = materials
    parts.turn(collection,'Chamfered stone socket',[(.23,-.05),(.235,.018),(.204,.115),(.149,.17)],stone,12)
    parts.turn(collection,'Cast scroll column',[(.135,.15),(.129,.23),(.075,.27),(.066,1.39),(.103,1.43),(.081,1.51)],metal,12)
    parts.box(collection,'Carved wayfinder brass edge',(0,0),(2.22,.15),(1.49,2.04),edge,bevel=.03)
    parts.box(collection,'Recessed weathered signboard',(0,-.036),(2.12,.096),(1.545,1.985),wood,bevel=.025)
    title(collection,font,label,ivory)
    arrow = [(-.14,-.078),(-.135,.082),(-.012,.082),(-.012,.15),(.17,0),(-.012,-.15),(-.012,-.078)]
    angle={'left':math.pi,'right':0,'up':math.pi/2}[direction]
    ring=[(u*math.cos(angle)-v*math.sin(angle)-.85,u*math.sin(angle)+v*math.cos(angle)+1.765) for u,v in arrow]
    parts.prism(collection,'Raised direction arrow',ring,.088,.112,ivory,transform=lambda p:(p[0],-p[2],p[1]),bevel=.005)
    for side in [-1,1]:
        x=side*.88
        parts.tube(collection,'Wrought lantern bracket',[((side*.56,0,2.045),.032),((x,0,2.21),.027),((x,-.025,2.32),.025)],metal,8)
        make_lantern(collection,metal,glass,x,-.02,2.28)


def rest(collection, materials):
    stone, wood, metal, edge, ivory, glass, leaf = materials
    for x in [-.73,.73]:
        parts.box(collection,'Bench cast foot',(x,0),(.29,.61),(-.035,.09),stone,bevel=.03)
        parts.tube(collection,'Bent iron bench frame',[((x,.22,.065),.043),((x,.16,.39),.043),((x,-.20,.49),.039),((x,-.245,.91),.036)],metal,10)
    for y in [-.18,-.055,.07,.195]:
        parts.box(collection,'Oiled seat slat',(0,y),(1.99,.104),(.455,.515),wood,bevel=.015)
    for z in [.65,.77,.88]:
        parts.box(collection,'Slatted backrest',(0,-.23),(2,.057),(z,z+.066),wood,bevel=.014)
    for x in [-1.22,1.22]:
        parts.turn(collection,'Ribbed planter',[(.17,-.027),(.21,.018),(.27,.36),(.30,.39),(.28,.445)],stone,12,xy=(x,0))
        for i in range(9):
            a=i*math.tau/9
            dx,dy=math.cos(a),math.sin(a)
            parts.tube(collection,'Dense narrow leaf',[((x,0,.38),.027),((x+.14*dx,.14*dy,.58),.057),((x+.27*dx,.27*dy,.63+(i%3)*.06),.008)],leaf,6)


def finish_group(collection, position, yaw, colliders, lights, name, is_sign):
    x,y,z = position
    anchor=bpy.data.objects.new(name,None)
    collection.objects.link(anchor)
    anchor.location=(x,-z,y)
    transform=math.radians(yaw)
    anchor.rotation_euler.z=transform
    for obj in list(collection.objects):
        if obj!=anchor:
            obj.parent=anchor
            obj['w1_occluder']=False
    def collision(part,width,depth,base,top):
        extent_x=abs(math.cos(transform))*width+abs(math.sin(transform))*depth
        extent_z=abs(math.sin(transform))*width+abs(math.cos(transform))*depth
        colliders.append({'id':f'main-path:{name}:{part}','gameBounds':{'minX':x-extent_x,'maxX':x+extent_x,
            'minY':y+base,'maxY':y+top,'minZ':z-extent_z,'maxZ':z+extent_z}})
    if is_sign:
        collision('post',.235,.235,-.04,1.51)
        collision('board',1.12,.14,1.49,2.04)
    else:
        collision('bench',1.52,.37,-.04,.96)
    if is_sign:
        lights.append({'id':f'main-path:{name}','position':[x,y+2.51,z],'mode':'night','candela':17,'range':5.7,'color':'#ffb269'})


def lake_promenade(materials, colliders, surfaces, lights, north=False):
    """Build the deck and collision top from the same cross sections."""
    stone, wood, metal, bronze, _, glass, _ = materials
    prefix = 'wheel-walk' if north else 'moon-walk'
    district = parts.make_collection('北岸星轮栈桥' if north else '月湖栈桥')
    spans = 44
    rows = []
    route = []
    for i in range(spans+1):
        t = i/spans
        rise = max(0,min(1,(t-.06)/.84))
        lift = 4*rise**2*(3-2*rise)
        if north:
            # Cross behind the eastern end of the fountain fan, clear of the jets.
            x,z,h = 8+78*t+17*math.sin(math.pi*t), -339-78*t, 8.025-lift
            dx,dz = 78+17*math.pi*math.cos(math.pi*t), -78
        else:
            x,z,h = 34-24*t+11*math.sin(math.tau*t), -219-102*t, 4.025+lift
            dx,dz = -24+11*math.tau*math.cos(math.tau*t), -102
        length = math.hypot(dx,dz)
        nx,nz = -dz/length,dx/length
        # Bell-shaped outlooks provide places to stop clear of the travel lane.
        half = 3.0+3.8*math.exp(-((t-.42)/.10)**2)+1.9*math.exp(-((t-.76)/.07)**2)
        rows.append([(x+s*half*nx,h,z+s*half*nz) for s in [-1,1]])
        route.append([round(v,4) for v in (x,h,z)])

    def native(p):
        return (p[0],-p[2],p[1])

    def block(label, points, radius, bottom, top):
        colliders.append({'id':prefix+':'+label,'gameBounds':{
            'minX':min(p[0] for p in points)-radius,'maxX':max(p[0] for p in points)+radius,
            'minY':bottom,'maxY':top,
            'minZ':min(p[2] for p in points)-radius,'maxZ':max(p[2] for p in points)+radius}})

    # Closed continuous slab: adjacent spans share vertices and no hidden end faces.
    verts = []
    faces = [(0,1,2,3)]
    for i,(left,right) in enumerate(rows):
        verts.extend([native(left),native(right),native((right[0],right[1]-.34,right[2])),native((left[0],left[1]-.34,left[2]))])
        if i:
            b=i*4
            for edge in range(4):
                following=(edge+1)%4
                faces.append((b-4+edge,b-4+following,b+following,b+edge))
            a,bpoint=rows[i-1]
            surfaces.append({'id':f'{prefix}:deck-{i}','gameVertices':[list(p) for p in (a,bpoint,right,left)]})
            # An inscribed soffit collider leaves no phantom corners in mid-air.
            inside_x=[max(a[0],left[0])+.15,min(bpoint[0],right[0])-.15]
            if inside_x[0]<inside_x[1]:
                zlo=max(left[2],right[2])
                zhi=min(a[2],bpoint[2])
                if zlo<zhi:
                    block(f'soffit-{i}',[(inside_x[0],0,zlo),(inside_x[1],0,zhi)],0,min(left[1],a[1])-.35,min(left[1],a[1])-.15)
            # Slightly raised bronze expansion joints read as real construction.
            if i%4==0 and i not in (spans,):
                parts.tube(district,'Bronze deck joint',[(native((p[0],p[1]+.011,p[2])),.022) for p in (left,right)],bronze,6)
    faces.append(tuple(range(len(verts)-4,len(verts))))
    parts.mesh_object(district,'North wheel causeway' if north else 'Continuous limestone causeway',verts,faces,stone)

    for side in (0,1):
        for height,radius,material in [(.14,.075,stone),(.50,.035,metal),(1.06,.055,bronze)]:
            points=[(native((p[0],p[1]+height,p[2])),radius) for row in rows for p in [row[side]]]
            parts.tube(district,'Tide rail',points,material,8)
        for i,row in enumerate(rows):
            x,h,z=row[side]
            if i:
                prev=rows[i-1][side]
                block(f'guard-{side}-{i}',[prev,row[side]],.065,min(h,prev[1]),max(h,prev[1])+1.1)
            if i%2==0:
                parts.turn(district,'Stone guard newel',[(.14,h-.02),(.16,h+.08),(.095,h+.20),(.085,h+.99),(.14,h+1.08)],stone,10,xy=(x,-z))
            if i%8==4:
                make_lantern(district,metal,glass,x,-z,h+1.08)
                lights.append({'id':f'{prefix}-lantern-{side}-{i}','position':[x,h+1.3,z],'mode':'night','candela':12,'range':6.5,'color':'#ffbd79'})
            if i%6==3:
                parts.turn(district,'Water-darkened timber pile',[(.21,-12.1),(.22,h-.3),(.28,h-.23)],wood,12,xy=(x,-z))
                block(f'pile-{side}-{i}',[row[side]],.22,-12.1,h-.23)
    for obj in district.objects:
        obj['lakeside_pack']=True
    return route


def round_walk(points):
    """Round normal street corners while keeping exact ticket thresholds."""
    vec = [Vector(p) for p in points]
    nodes = [vec[0]]
    for a, b, c in zip(vec, vec[1:], vec[2:]):
        distance = min(2.2, (a-b).length*.23, (c-b).length*.23)
        left, right = b+(a-b).normalized()*distance, b+(c-b).normalized()*distance
        for k in range(5):
            t = k/4
            nodes.append(left*(1-t)**2 + b*(2*t*(1-t)) + right*t*t)
    nodes.append(vec[-1])
    route = [nodes[0]]
    for a,b in zip(nodes,nodes[1:]):
        pieces = max(1,math.ceil((b-a).length/1.8))
        route.extend(a.lerp(b,i/pieces) for i in range(1,pieces+1))
    return route


def west_midway(materials, colliders, surfaces, lights):
    stone, wood, iron, bronze, ivory, glass, leaf = materials
    trim = parts.material('Warm stone path border',(.39,.30,.21),.77)
    texture(trim,'Sandstone grain',(.39,.30,.21))
    district = parts.make_collection('迎宾木马广场与西侧游乐步道')
    results = {}
    for label, controls in WEST_WALKS.items():
        points=round_walk(controls)
        length=[0.0]
        for a,b in zip(points,points[1:]):
            length.append(length[-1]+(b-a).length)
        rows=[]
        for i,p in enumerate(points):
            tangent=(points[min(i+1,len(points)-1)]-points[max(0,i-1)]).normalized()
            normal=Vector((-tangent.y,tangent.x))
            # Flaring the paths at ticket windows gives bystanders room to pass.
            widening=math.exp(-(length[i]/5)**2)+math.exp(-((length[-1]-length[i])/5)**2)
            half=2.2+.85*widening
            rows.append((p,normal,half))
        def point(i,offset,h):
            p,n,_=rows[i]
            v=p+n*offset
            return (v.x,-v.y,h)
        height=4.165
        # Inlaid returns are fractionally stepped where the shared plaza spans
        # meet. They avoid coplanar shimmer at each change in bearing.
        top=height+.004*list(WEST_WALKS).index(label)
        strips=[(-1,-.88,trim),(-.88,.88,stone),(.88,1,trim)]
        for lo,hi,material in strips:
            vs,faces=[],[]
            for i,(p,n,w) in enumerate(rows):
                vs.extend([point(i,lo*w,top),point(i,hi*w,top),point(i,hi*w,3.86),point(i,lo*w,3.86)])
                if i:
                    j=i*4
                    for edge in range(4):
                        k=(edge+1)%4
                        faces.append((j-4+edge,j-4+k,j+k,j+edge))
            faces.extend([(0,1,2,3),tuple(range(len(vs)-4,len(vs)))])
            parts.mesh_object(district,'Bound limestone walk '+label,vs,faces,material)
        joint_verts,joints=[],[]
        last_joint=0
        last_lamp=4
        for i,(p,n,w) in enumerate(rows):
            if i:
                rims=[point(row,sign*rows[row][2],top) for row,sign in [(i-1,-1),(i-1,1),(i,1),(i,-1)]]
                surfaces.append({'id':f'west-walk:{label}:{i}','gameVertices':[[x,h,-yy] for x,yy,h in rims]})
            if length[i]-last_joint>=2.7 and length[i]<length[-1]-3:
                a,b=point(i,-w*.88,top+.004),point(i,w*.88,top+.004)
                dx,dy=n.x*.017,-n.y*.017
                start=len(joint_verts)
                joint_verts.extend([(x+dy*side,y-dx*side,z) for (x,y,z),side in [(a,-1),(b,-1),(b,1),(a,1)]])
                joints.append(tuple(range(start,start+4)));last_joint=length[i]
            if label not in ('welcome','avenue') and length[i]-last_lamp>=13 and length[-1]-length[i]>8:
                # Outside the walking strip, at handrail height rather than in the sight line.
                side=(-1)**int(length[i]/13)
                x,yy,_=point(i,side*(w+.45),top)
                parts.turn(district,'Flared cast waylight base',[(.20,3.98),(.20,4.18),(.11,4.25),(.09,4.84),(.15,4.94)],iron,12,xy=(x,yy))
                make_lantern(district,iron,glass,x,yy,4.92)
                key=f'west-waylight:{label}:{i}'
                colliders.append({'id':key,'gameBounds':{'minX':x-.20,'maxX':x+.20,
                    'minY':3.98,'maxY':5.33,'minZ':-yy-.20,'maxZ':-yy+.20}})
                lights.append({'id':key,'position':[x,5.07,-yy],'mode':'night','candela':21,'range':7,'color':'#ffc282'})
                last_lamp=length[i]
        if joints:parts.mesh_object(district,'Bronze paving expansion seams',joint_verts,joints,bronze)
        results[label]=[[round(p.x,4),round(top,4),round(p.y,4)] for p in points]
    # The first ride has its own flush stone forecourt with a sixteen-point
    # radial inlay. The brass points face the door and both promenade branches.
    x,z=-27,-2.1
    top=4.199
    parts.turn(district,'Welcome forecourt radial sandstone slab',[(4.64,3.96),(4.70,4.11),(4.66,top)],trim,64,xy=(x,-z))
    parts.turn(district,'Welcome forecourt inner stone',[(4.28,top-.004),(4.28,top+.009)],stone,64,xy=(x,-z))
    for r in (4.35,3.53):
        parts.tube(district,'Laid bronze medallion ring',[((x+r*math.cos(j*math.tau/64),-z+r*math.sin(j*math.tau/64),top+.014),.026) for j in range(65)],bronze,6)
    rays=[]
    for j in range(32):
        a=j*math.pi/16
        r=3.12 if j%4==0 else 2.40 if j%2==0 else .83
        rays.append((x+r*math.cos(a),-z+r*math.sin(a),top+.019))
    parts.mesh_object(district,'Compass rose brass stone inlay',[(x,-z,top+.019),*rays],
                      [(0,1+j,1+(j+1)%32) for j in range(32)],bronze)
    surfaces.append({'id':'west-walk:welcome-forecourt','gameVertices':[
        [x+4.66*math.cos(j*math.tau/48),top+.009,z+4.66*math.sin(j*math.tau/48)] for j in range(48)]})
    return results


def main():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()
    materials = [parts.material('Channelled limestone',(.21,.193,.158),.79),parts.material('Watered walnut',(.079,.045,.027),.54),
        parts.material('Enamelled cast iron',(.069,.082,.104),.55),parts.material('Aged bronze trim',(.41,.23,.087),.39,.75),
        parts.material('Ceramic letter relief',(.91,.74,.49),.45),parts.material('Shielded amber lens',(.65,.29,.055),.24,glow=.74),
        parts.material('Broad-leaf winter fern',(.07,.185,.124),.73)]
    for mat,name,colour in [(materials[0],'Small limestone grain',(.21,.193,.158)),(materials[1],'Dark varnished grain',(.125,.068,.038))]:
        texture(mat,name,colour)
    font=bpy.data.fonts.load('C:/Windows/Fonts/msyh.ttc')
    colliders,lights,surfaces=[],[],[]
    promenade=lake_promenade(materials,colliders,surfaces,lights)
    wheel_walk=lake_promenade(materials,colliders,surfaces,lights,north=True)
    west_walks=west_midway(materials,colliders,surfaces,lights)
    for i,(position,label,direction,yaw) in enumerate(SIGNS):
        collection=parts.make_collection(label)
        sign(collection,font,label,direction,materials)
        finish_group(collection,position,yaw,colliders,lights,f'sign-{i+1}',True)
    for i,(position,yaw) in enumerate(RESTS):
        collection=parts.make_collection(f'Walkside rest {i+1}')
        rest(collection,materials)
        finish_group(collection,position,yaw,colliders,lights,f'rest-{i+1}',False)
    # Geometry-only export retains each readable Chinese sign without a font download.
    bpy.ops.object.select_all(action='SELECT')
    bpy.context.view_layer.objects.active=next(obj for obj in bpy.context.scene.objects if obj.type=='FONT')
    bpy.ops.object.convert(target='MESH', keep_original=False)
    labels={row[1] for row in SIGNS}
    for obj in list(bpy.context.scene.objects):
        if obj.type!='MESH':
            continue
        if obj.name in labels:
            for layer in list(obj.data.uv_layers):
                obj.data.uv_layers.remove(layer)
            mesh=bmesh.new()
            mesh.from_mesh(obj.data)
            bmesh.ops.remove_doubles(mesh,verts=list(mesh.verts),dist=.00004)
            bmesh.ops.dissolve_degenerate(mesh,edges=list(mesh.edges),dist=.00002)
            bmesh.ops.recalc_face_normals(mesh,faces=list(mesh.faces))
            mesh.to_mesh(obj.data)
            mesh.free()
        if not obj.data.uv_layers:
            uv=obj.data.uv_layers.new(name='Finish')
            scale=4 if obj.name in labels else .72
            for face in obj.data.polygons:
                axis=max(range(3),key=lambda i:abs(face.normal[i]))
                planes=[i for i in range(3) if i!=axis]
                for loop in face.loop_indices:
                    point=obj.data.vertices[obj.data.loops[loop].vertex_index].co
                    uv.uv[loop].vector=(point[planes[0]]*scale,point[planes[1]]*scale)
    RUNTIME.mkdir(parents=True,exist_ok=True)
    SOURCE.mkdir(parents=True,exist_ok=True)
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/'editable.blend'),compress=True)
    # Keep editable pieces in Blender and export one material batch per surface type.
    meshes_by_material={}
    bpy.context.view_layer.update()
    for obj in list(bpy.context.scene.objects):
        if obj.type!='MESH':
            continue
        transform=obj.matrix_world.copy()
        obj.parent=None
        obj.matrix_world=transform
        key=bool(obj.get('lakeside_pack')),obj.data.materials[0].name
        meshes_by_material.setdefault(key,[]).append(obj)
    packs={True:[],False:[]}
    for (lakeside,label),objects in meshes_by_material.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active=objects[0]
        if len(objects)>1:
            bpy.ops.object.join()
        objects[0].name=label
        packs[lakeside].append(objects[0])
    import_module('io_scene_gltf2.io.exp.meshopt').EXP_FILTER_BITS=22
    for lakeside,objects in packs.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in objects:
            obj.select_set(True)
        filename='promenade.glb' if lakeside else 'paths.glb'
        output=RUNTIME/filename
        bpy.ops.export_scene.gltf(filepath=str(output),use_selection=True,export_format='GLB',export_animations=False,export_extras=True,export_meshopt_compression_enable=True)
        data=output.read_bytes()
        asset={'id':'lake-promenade' if lakeside else 'main-park-paths','kind':'architecture',
               'url':'/assets/world-v1/main-park-paths/'+filename,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}
        layout={'asset':asset}
        if not lakeside:
            layout['paths']={'lights':lights,'colliders':colliders,'walkSurfaces':surfaces,
                             'lakePromenade':promenade,'wheelPromenade':wheel_walk,'westWalks':west_walks}
        layout_file='promenade.layout.json' if lakeside else 'layout.json'
        (RUNTIME/layout_file).write_text(json.dumps(layout,ensure_ascii=False,indent=2),encoding='utf8')


if __name__=='__main__':
    main()
