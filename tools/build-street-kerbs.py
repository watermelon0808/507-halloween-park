"""Stone kerbs along both edges of Main Street.

Reads assets/world-v1/main-park-street/kerbs.json and lays a shallow channel kerb:
a flat top 13 cm above the street, a face down to the grass, and a rounded outer
edge suggestion from the texture rather than extra geometry.

Run: blender.exe -b --factory-startup --python tools/build-street-kerbs.py
"""
import json
from pathlib import Path

import bpy
import bmesh

ROOT = Path(__file__).resolve().parent.parent
PLAN = ROOT / 'assets/world-v1/main-park-street/kerbs.json'
OUTPUT = ROOT / 'assets/world-v1/main-park-street/kerbs.glb'
QA = ROOT / 'assets/world-v1/main-park-street/kerbs-qa.json'
TEXTURES = ROOT / 'assets/world-v1/main-park-wall/textures'

plan = json.loads(PLAN.read_text(encoding='utf-8'))
TOP = plan['design']['topY']
BOTTOM = plan['design']['bottomY']
WIDTH = plan['design']['kerbWidthM']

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


stone = textured('Street kerb granite', (0.86, 0.85, 0.83))

mesh = bpy.data.meshes.new('STREET_KERBS_MESH')
bm = bmesh.new()
uv = bm.loops.layers.uv.verify()
TILE = 1.6


def quad(corners, proj='xy'):
    verts = [bm.verts.new((x, -z, y)) for x, z, y in corners]
    face = bm.faces.new(verts)
    for loop, (x, z, y) in zip(face.loops, corners):
        loop[uv].uv = (x / TILE, y / TILE) if proj == 'xy' else (z / TILE, y / TILE)
    return face


for run in plan['runs']:
    side = run['side']
    for seg in run['segments']:
        (x, z1), (_, z2) = seg['from'], seg['to']
        x_out = seg['outerX']
        lo, hi = sorted((x, x_out))
        za, zb = sorted((z1, z2))
        # top
        quad([(lo, za, TOP), (hi, za, TOP), (hi, zb, TOP), (lo, zb, TOP)], 'xz')
        # street-side face (vertical, along the run)
        inner = x
        quad([(inner, za, BOTTOM), (inner, zb, BOTTOM), (inner, zb, TOP), (inner, za, TOP)], 'zy')
        # grass-side face
        outer = x_out
        quad([(outer, zb, BOTTOM), (outer, za, BOTTOM), (outer, za, TOP), (outer, zb, TOP)], 'zy')
        # ends, so the strip reads as a solid stone
        quad([(lo, za, BOTTOM), (hi, za, BOTTOM), (hi, za, TOP), (lo, za, TOP)], 'xy')
        quad([(hi, zb, BOTTOM), (lo, zb, BOTTOM), (lo, zb, TOP), (hi, zb, TOP)], 'xy')

# Thresholds: a stone band across the street where a different paving begins, so
# the change reads as a joint instead of a cut.
def slab(x0, x1, z0, z1, y0, y1):
    quad([(x0, z0, y1), (x1, z0, y1), (x1, z1, y1), (x0, z1, y1)], 'xz')   # top
    quad([(x0, z1, y0), (x0, z0, y0), (x1, z0, y0), (x1, z1, y0)], 'xz')   # bottom
    quad([(x0, z0, y0), (x1, z0, y0), (x1, z0, y1), (x0, z0, y1)], 'xy')   # -z
    quad([(x1, z1, y0), (x0, z1, y0), (x0, z1, y1), (x1, z1, y1)], 'xy')   # +z
    quad([(x0, z1, y0), (x0, z0, y0), (x0, z0, y1), (x0, z1, y1)], 'zy')   # -x
    quad([(x1, z0, y0), (x1, z1, y0), (x1, z1, y1), (x1, z0, y1)], 'zy')   # +x


for threshold in plan.get('thresholds', []):
    slab(threshold['x0'], threshold['x1'], min(threshold['z0'], threshold['z1']),
         max(threshold['z0'], threshold['z1']), threshold['y0'], threshold['y1'])

bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-4)
bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
bm.to_mesh(mesh)
bm.free()
mesh.materials.append(stone)
mesh.calc_loop_triangles()

ob = bpy.data.objects.new('STREET_KERBS', mesh)
bpy.context.scene.collection.objects.link(ob)
bpy.context.view_layer.objects.active = ob
ob.select_set(True)

OUTPUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(OUTPUT), export_format='GLB', export_yup=True,
                          export_apply=True, export_cameras=False, export_lights=False, export_animations=False)
record = {
    'tool': 'tools/build-street-kerbs.py',
    'plan': str(PLAN.relative_to(ROOT)).replace('\\', '/'),
    'output': str(OUTPUT.relative_to(ROOT)).replace('\\', '/'),
    'triangles': len(mesh.loop_triangles),
    'lengthM': plan['summary']['lengthM'],
    'topY': TOP, 'bottomY': BOTTOM, 'widthM': WIDTH,
    'thresholds': len(plan.get('thresholds', [])),
}
QA.write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('KERB_QA ' + json.dumps(record, ensure_ascii=False))
