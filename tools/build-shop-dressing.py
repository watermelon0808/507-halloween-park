"""Stone dressing for the six Main Street shops.

Reads assets/world-v1/main-park-street/shop-dressing.json and builds, per shop:
a plinth at pavement level, a cornice capping the shopfront above the signage, and
two corner pilasters tying them together. All of it sits proud of the street-facing
plane, so the authored shop shells are untouched.

Run: blender.exe -b --factory-startup --python tools/build-shop-dressing.py
"""
import json
from pathlib import Path

import bpy
import bmesh

ROOT = Path(__file__).resolve().parent.parent
PLAN = ROOT / 'assets/world-v1/main-park-street/shop-dressing.json'
OUTPUT = ROOT / 'assets/world-v1/main-park-street/shop-dressing.glb'
QA = ROOT / 'assets/world-v1/main-park-street/shop-dressing-qa.json'
TEXTURES = ROOT / 'assets/world-v1/main-park-wall/textures'

plan = json.loads(PLAN.read_text(encoding='utf-8'))
design = plan['design']
GROUND = design['groundY']
PLINTH = design['plinth']
CORNICE = design['cornice']
PILASTER = design['pilaster']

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


stone = textured('Shop dressing limestone', (0.94, 0.92, 0.88))
darker = textured('Shop dressing plinth', (0.80, 0.79, 0.77))

mesh = bpy.data.meshes.new('SHOP_DRESSING_MESH')
bm = bmesh.new()
uv = bm.loops.layers.uv.verify()
TILE = 1.8


def quad(corners, proj='xy'):
    verts = [bm.verts.new((x, -z, y)) for x, z, y in corners]
    face = bm.faces.new(verts)
    for loop, (x, z, y) in zip(face.loops, corners):
        if proj == 'xy':
            loop[uv].uv = (x / TILE, y / TILE)
        elif proj == 'zy':
            loop[uv].uv = (z / TILE, y / TILE)
        else:
            loop[uv].uv = (x / TILE, z / TILE)


def box(x0, x1, z0, z1, y0, y1):
    quad([(x0, z0, y1), (x1, z0, y1), (x1, z1, y1), (x0, z1, y1)], 'xz')   # top
    quad([(x0, z0, y0), (x0, z1, y0), (x1, z1, y0), (x1, z0, y0)], 'xz')   # bottom
    quad([(x0, z0, y0), (x1, z0, y0), (x1, z0, y1), (x0, z0, y1)], 'xy')   # -z
    quad([(x1, z1, y0), (x0, z1, y0), (x0, z1, y1), (x1, z1, y1)], 'xy')   # +z
    quad([(x0, z1, y0), (x0, z0, y0), (x0, z0, y1), (x0, z1, y1)], 'zy')   # -x
    quad([(x1, z0, y0), (x1, z1, y0), (x1, z1, y1), (x1, z0, y1)], 'zy')   # +x


for shop in plan['shops']:
    face = shop['faceX']
    side = shop['side']
    z0, z1 = min(shop['zFrom'], shop['zTo']), max(shop['zFrom'], shop['zTo'])
    # Outward is toward the street (side -1 means the shop sits on the east side).
    out = face + side * -1 * 0  # kept explicit below
    def band(x_from, x_to, y_from, y_to, z_from, z_to):
        box(min(x_from, x_to), max(x_from, x_to), z_from, z_to, y_from, y_to)

    face_out = face + (-0.001 * side)
    # Bands come from the plan, so the number of courses is data, not code. The
    # plinth is flush at its ends; the courses above it overhang the corners a bit.
    for course in shop['bands']:
        thickness = course['thickness']
        overhang = 0.0 if course['kind'] == 'plinth' else 0.12
        if side == 1:
            band(face, face + thickness, course['y0'], course['y1'], z0 - overhang, z1 + overhang)
        else:
            band(face, face - thickness, course['y0'], course['y1'], z0 - overhang, z1 + overhang)
    # Corner pilasters, from the pavement to their own top (just under the roof).
    for edge_z in (z0 + PILASTER['width'] / 2, z1 - PILASTER['width'] / 2):
        za, zb = edge_z - PILASTER['width'] / 2, edge_z + PILASTER['width'] / 2
        top = shop['pilaster']['top']
        if side == 1:
            band(face, face + PILASTER['thickness'], GROUND, top, za, zb)
        else:
            band(face, face - PILASTER['thickness'], GROUND, top, za, zb)

bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-4)
bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
bm.to_mesh(mesh)
bm.free()
mesh.materials.append(stone)
mesh.calc_loop_triangles()

ob = bpy.data.objects.new('SHOP_DRESSING', mesh)
bpy.context.scene.collection.objects.link(ob)
bpy.context.view_layer.objects.active = ob
ob.select_set(True)

OUTPUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(OUTPUT), export_format='GLB', export_yup=True,
                          export_apply=True, export_cameras=False, export_lights=False, export_animations=False)
record = {
    'tool': 'tools/build-shop-dressing.py',
    'plan': str(PLAN.relative_to(ROOT)).replace('\\', '/'),
    'output': str(OUTPUT.relative_to(ROOT)).replace('\\', '/'),
    'shops': len(plan['shops']),
    'triangles': len(mesh.loop_triangles),
    'design': {'groundY': GROUND, 'plinth': PLINTH, 'cornice': CORNICE, 'pilaster': PILASTER},
}
QA.write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('DRESSING_QA ' + json.dumps(record, ensure_ascii=False))
