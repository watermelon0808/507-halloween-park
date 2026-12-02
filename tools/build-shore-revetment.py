"""Stone waterline along the lake bank in front of the boardwalk.

Reads assets/world-v1/main-park-shore/revetment.json (sampled from the running
world by output/507-004/shore-scan.cjs) and lays one textured stone skin over the
band from the water's edge up to about 2.4 m, so the mud slope reads as a quay
instead of bare ground.

Run: blender.exe -b --factory-startup --python tools/build-shore-revetment.py
"""
import json
from pathlib import Path

import bpy
import bmesh

ROOT = Path(__file__).resolve().parent.parent
PLAN = ROOT / 'assets/world-v1/main-park-shore/revetment.json'
OUTPUT = ROOT / 'assets/world-v1/main-park-shore/revetment.glb'
QA = ROOT / 'assets/world-v1/main-park-shore/revetment-qa.json'
BLEND = ROOT / 'assets/production/main-park-shore/revetment.blend'
TEXTURES = ROOT / 'assets/world-v1/main-park-wall/textures'

plan = json.loads(PLAN.read_text(encoding='utf-8'))
OFFSET = plan['band']['offset']

bpy.ops.wm.read_factory_settings(use_empty=True)


def textured(name, tint=(1, 1, 1)):
    albedo = bpy.data.images.load(str(TEXTURES / 'wall-stone-albedo.png'), check_existing=True)
    rough = bpy.data.images.load(str(TEXTURES / 'wall-stone-roughness.png'), check_existing=True)
    normal = bpy.data.images.load(str(TEXTURES / 'wall-stone-normal.png'), check_existing=True)
    rough.colorspace_settings.name = 'Non-Color'
    normal.colorspace_settings.name = 'Non-Color'
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    uv = nodes.new('ShaderNodeTexCoord')
    col = nodes.new('ShaderNodeTexImage'); col.image = albedo
    links.new(uv.outputs['UV'], col.inputs['Vector'])
    mix = nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1.0
    mix.inputs[6].default_value = (1, 1, 1, 1)
    mix.inputs[7].default_value = (*tint, 1)
    links.new(col.outputs['Color'], mix.inputs[6])
    links.new(mix.outputs[2], shader.inputs['Base Color'])
    rnode = nodes.new('ShaderNodeTexImage'); rnode.image = rough
    links.new(uv.outputs['UV'], rnode.inputs['Vector'])
    links.new(rnode.outputs['Color'], shader.inputs['Roughness'])
    nnode = nodes.new('ShaderNodeTexImage'); nnode.image = normal
    links.new(uv.outputs['UV'], nnode.inputs['Vector'])
    nmap = nodes.new('ShaderNodeNormalMap'); nmap.inputs['Strength'].default_value = 1.0
    links.new(nnode.outputs['Color'], nmap.inputs['Color'])
    links.new(nmap.outputs['Normal'], shader.inputs['Normal'])
    return mat


stone = textured('Shore revetment limestone', (0.92, 0.90, 0.86))

mesh = bpy.data.meshes.new('SHORE_REVETMENT_MESH')
bm = bmesh.new()
uv = bm.loops.layers.uv.verify()
TILE = 2.0


def world(x, z, y):
    """Game metres -> Blender (x, -z, y)."""
    return (x, -z, y)


for cell in plan['cells']:
    x0, x1, z_south, z_north, h00, h10, h11, h01 = cell
    corners = [
        (x0, z_south, h00), (x1, z_south, h10),
        (x1, z_north, h11), (x0, z_north, h01),
    ]
    verts = [bm.verts.new(world(x, z, h + OFFSET)) for x, z, h in corners]
    face = bm.faces.new(verts)
    for loop, (x, z, _) in zip(face.loops, corners):
        loop[uv].uv = (x / TILE, -z / TILE)

bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-4)
bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
bm.to_mesh(mesh)
bm.free()
mesh.materials.append(stone)
mesh.calc_loop_triangles()

ob = bpy.data.objects.new('SHORE_REVETMENT', mesh)
bpy.context.scene.collection.objects.link(ob)
bpy.context.view_layer.objects.active = ob
ob.select_set(True)

OUTPUT.parent.mkdir(parents=True, exist_ok=True)
BLEND.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))
bpy.ops.export_scene.gltf(filepath=str(OUTPUT), export_format='GLB', export_yup=True,
                          export_apply=True, export_cameras=False, export_lights=False, export_animations=False)

record = {
    'tool': 'tools/build-shore-revetment.py',
    'plan': str(PLAN.relative_to(ROOT)).replace('\\', '/'),
    'master': str(BLEND.relative_to(ROOT)).replace('\\', '/'),
    'output': str(OUTPUT.relative_to(ROOT)).replace('\\', '/'),
    'cells': len(plan['cells']),
    'triangles': len(mesh.loop_triangles),
    'offset': OFFSET,
    'bandY': [plan['band']['low'], plan['band']['high']],
    'grid': plan['grid'],
}
QA.write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('SHORE_QA ' + json.dumps({'triangles': len(mesh.loop_triangles), 'cells': len(plan['cells'])}))
