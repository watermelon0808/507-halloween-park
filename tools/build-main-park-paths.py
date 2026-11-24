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
    ((-7, 4.06, 36), '主街游乐区', 'up', 12),
    ((8, 4.06, -30), '幻夜旋转木马', 'right', -12),
    ((-8, 4.06, -80), '中央 BOSS 擂台', 'left', 8),
    ((8, 4.06, -76), '跳楼机 · 摩天轮', 'right', -8),
    ((-34, 4.00, -81), '幽灵海盗船', 'left', 62),
    ((-65, 4.00, -93), '暗林过山车', 'left', 46),
    ((46, 4.00, -65), '月坠跳楼机', 'up', -26),
    ((74, 4.00, -74), '月蚀摩天轮', 'up', -34),
]
RESTS = [((-8, 4.06, -51), 78), ((8, 4.06, -54), -78), ((-66, 4.00, -101), 24), ((64, 4.00, -70), -44)]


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
    colliders,lights=[],[]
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
        key=obj.data.materials[0].name
        meshes_by_material.setdefault(key,[]).append(obj)
    for label,objects in meshes_by_material.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active=objects[0]
        if len(objects)>1:
            bpy.ops.object.join()
        objects[0].name=label
    import_module('io_scene_gltf2.io.exp.meshopt').EXP_FILTER_BITS=22
    output=RUNTIME/'paths.glb'
    bpy.ops.export_scene.gltf(filepath=str(output),export_format='GLB',export_animations=False,export_extras=True,export_meshopt_compression_enable=True)
    data=output.read_bytes()
    asset={'id':'main-park-paths','kind':'architecture','url':'/assets/world-v1/main-park-paths/paths.glb','bytes':len(data),
           'sha256':hashlib.sha256(data).hexdigest()}
    paths={'lights':lights,'colliders':colliders}
    (RUNTIME/'layout.json').write_text(json.dumps({'asset':asset,'paths':paths},ensure_ascii=False,indent=2),encoding='utf8')
    print(json.dumps({'objects':len(bpy.context.scene.objects),'bytes':len(data),'signs':len(SIGNS),'restStops':len(RESTS)}))


if __name__=='__main__':
    main()
