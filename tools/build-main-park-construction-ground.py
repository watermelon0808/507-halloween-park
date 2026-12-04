"""Authored small-joint stone paving for the approved main avenue and lake court."""
import hashlib
import json
import math
import random
from pathlib import Path

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'assets/production/main-park-construction/ground'
OUTPUT = ROOT / 'assets/world-v1/main-park-construction/ground'
SOURCE.mkdir(parents=True, exist_ok=True)
OUTPUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
rng = random.Random(507)
resolution = 256
grid = np.arange(resolution) * math.tau / resolution
u,v = np.meshgrid(grid,grid)
grain = np.zeros_like(u)
for level, amplitude in [(2,.48),(5,.25),(11,.14),(21,.08),(47,.05)]:
    for _ in range(4):
        a,b = rng.randint(-level,level),rng.randint(-level,level)
        grain += amplitude*.25*np.cos(a*u+b*v+rng.uniform(0,math.tau))

def image(name,pixels,color_space):
    texture = bpy.data.images.new(name,width=resolution,height=resolution,alpha=False)
    texture.colorspace_settings.name = color_space
    values = np.ones((resolution,resolution,4),dtype=np.float32)
    values[:,:,:3] = np.clip(pixels,0,1)
    texture.pixels.foreach_set(values.ravel())
    texture.pack()
    return texture

tone = (.78 + grain*.32)[:,:,None] * np.array([1.,.98,.95])
surface_color = image('V5 fractured slate albedo',tone,'sRGB')
dx = np.roll(grain,-1,axis=1)-np.roll(grain,1,axis=1)
dy = np.roll(grain,-1,axis=0)-np.roll(grain,1,axis=0)
directions = np.stack((-dx*4,-dy*4,np.ones_like(dx)),axis=-1)
directions /= np.linalg.norm(directions,axis=-1,keepdims=True)
surface_normal = image('V5 cleft and pitting normal',directions*.5+.5,'Non-Color')
surface_roughness = image('V5 mineral and water roughness',(.72+grain*.27)[:,:,None],'Non-Color')
materials = []
for i, color in enumerate([(0.34,.36,.37),(.37,.38,.38),(.41,.40,.37),(.43,.43,.40),(.46,.41,.32)]):
    material = bpy.data.materials.new(f'V5 cut stone {i}')
    material.use_nodes = True
    shader = next(n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Roughness'].default_value = .78
    # Export bakes none of the shape. The same three small images supply
    # fine fracture detail on top of the sculpted joints and bevels.
    def mapped(texture):
        node=material.node_tree.nodes.new('ShaderNodeTexImage')
        node.image=texture
        return node.outputs['Color']
    color_data = image(f'V5 slate tone {i}',tone*np.array(color),'sRGB')
    material.node_tree.links.new(mapped(color_data),shader.inputs['Base Color'])
    material.node_tree.links.new(mapped(surface_roughness),shader.inputs['Roughness'])
    normal = material.node_tree.nodes.new('ShaderNodeNormalMap')
    normal.inputs['Strength'].default_value=.7
    material.node_tree.links.new(mapped(surface_normal),normal.inputs['Color'])
    material.node_tree.links.new(normal.outputs['Normal'],shader.inputs['Normal'])
    materials.append(material)

# Build one chamfered unit, then assemble spatial cells into a few shared-material meshes.
bm = bmesh.new()
bmesh.ops.create_cube(bm, size=1)
bmesh.ops.bevel(bm, geom=list(bm.edges), offset=.036, segments=1, affect='EDGES')
template = bpy.data.meshes.new('Chamfered paving unit')
bm.to_mesh(template)
bm.free()
exposed_faces = [tuple(p.vertices) for p in template.polygons if p.normal.z >= -.01]
used = sorted({i for face in exposed_faces for i in face})
index = {old:new for new,old in enumerate(used)}
verts = [template.vertices[i].co.copy() for i in used]
faces = [tuple(index[i] for i in face) for face in exposed_faces]
cells = {}
count = 0

def stone(x, n, h, width, depth, thick, material, angle=0):
    global count
    key = (int(x//32), int(n//32), material)
    positions, polygons = cells.setdefault(key, ([], []))
    base = len(positions)
    transform = Matrix.Translation((x,n,h)) @ Matrix.Rotation(angle,4,'Z') @ Matrix.Diagonal((width,depth,thick,1))
    positions.extend(tuple(transform @ v) for v in verts)
    polygons.extend(tuple(base+j for j in face) for face in faces)
    count += 1

# A 6 mm joint exposes the recessed existing road bed. Tops stay within 2 cm of walk height.
for row in range(219):
    n = -18 + row*.9
    breaks = [-5.4] + [x*.6+(row%2)*.3-5.4 for x in range(19) if .001<x*.6+(row%2)*.3<10.799] + [5.4]
    for left,right in zip(breaks,breaks[1:]):
        stone((left+right)/2,n,4.047,right-left-.006,.894,.066,rng.randrange(4))
# Border stones define the sidewalks without introducing a step across access spurs.
for side in [-1,1]:
    for row in range(219):
        stone(side*5.52,-18+row*.9,4.055,.15,.894,.08,4)
# Radial stone courses on the 28m court preserve its center platform and eight-metre table band.
for band in range(9):
    radius = 9.55 + band*.48
    units = round(math.tau*radius/.75)
    for j in range(units):
        a = math.tau*(j+.5*(band%2))/units
        stone(radius*math.cos(a),197+radius*math.sin(a),4.047,.472,math.tau*(radius-.24)/units-.012,.066,rng.randrange(4),a)
for j in range(116):
    a=math.tau*j/116
    stone(14*math.cos(a),197+14*math.sin(a),4.055,.15,.75,.08,4,a)

for (cx,cn,material),(positions,polygons) in cells.items():
    mesh = bpy.data.meshes.new(f'Paving cell {cx} {cn} {material}')
    mesh.from_pydata(positions, [], polygons)
    mesh.materials.append(materials[material])
    uv = mesh.uv_layers.new(name='UVMap')
    for poly in mesh.polygons:
        axis=max(range(3),key=lambda i:abs(poly.normal[i]))
        plane=[i for i in range(3) if i!=axis]
        for loop in poly.loop_indices:
            p=mesh.vertices[mesh.loops[loop].vertex_index].co
            uv.data[loop].uv=(p[plane[0]]*.75,p[plane[1]]*.75)
    mesh.update()
    obj = bpy.data.objects.new(mesh.name,mesh)
    scene.collection.objects.link(obj)
    obj['runtime_cast_shadow'] = False
    obj['runtime_camera_occluder'] = False

scene.world = bpy.data.worlds.new('Neutral material review')
scene.world.use_nodes=True
scene.world.node_tree.nodes.get('Background').inputs[0].default_value=(.35,.40,.48,1)
scene.world.node_tree.nodes.get('Background').inputs[1].default_value=.6
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/'editable.blend'))
target = OUTPUT/'paving.glb'
bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',export_extras=True,export_animations=False)
triangles=sum(len(p.vertices)-2 for o in scene.objects if o.type=='MESH' for p in o.data.polygons)
layout={'asset':{'id':'construction-ground','kind':'architecture','url':'/assets/world-v1/main-park-construction/ground/paving.glb','bytes':target.stat().st_size,'sha256':hashlib.sha256(target.read_bytes()).hexdigest()},'source':'assets/production/main-park-construction/ground/editable.blend','units':'metres','pavers':count,'meshCount':len(cells),'triangles':triangles,'avenueWidth':11,'courtDiameter':28,'topY':4.08,'existingWalkY':4.064,'jointM':.006,'scope':'Geometry for the exposed top and bevels of stones. The existing road bed occludes their buried faces.'}
(OUTPUT/'layout.json').write_text(json.dumps(layout,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(layout))
