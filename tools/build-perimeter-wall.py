"""Perimeter wall runs, built from a surveyed plan.

Reads a plan with straight segments (from / to / groundY) plus pier and collider
records, and builds coursed limestone with piers and coping that follows the
ground it was sampled against. The entrance front stays its own bespoke asset;
this builder is for the plain runs that only need to be continuous, solid and to
look like the same wall.

Run: blender.exe -b --factory-startup --python tools/build-perimeter-wall.py -- <plan.json> <out.glb>
"""
import json
import math
import sys
from pathlib import Path

import bpy
import bmesh

ROOT = Path(__file__).resolve().parent.parent
TEXTURES = ROOT / 'assets/world-v1/main-park-wall/textures'

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
plan_path = Path(args[0]).resolve() if args else ROOT / 'assets/world-v1/main-park-wall/perimeter-west.json'
out_path = Path(args[1]).resolve() if len(args) > 1 else plan_path.with_suffix('.glb')
plan = json.loads(plan_path.read_text(encoding='utf-8'))
design = plan['design']
WALL_H = design['wallHeightM']
HALF = design['halfThicknessM']
PIER_H = WALL_H + 0.16
COPING_H = 0.2
FOOTING_H = 0.42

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
    nmap = nodes.new('ShaderNodeNormalMap'); nmap.inputs['Strength'].default_value = 1.1
    links.new(nnode.outputs['Color'], nmap.inputs['Color'])
    links.new(nmap.outputs['Normal'], shader.inputs['Normal'])
    return mat


stone = textured('Perimeter limestone', (0.97, 0.95, 0.92))
coping = textured('Perimeter coping', (0.88, 0.86, 0.83))

buckets = {}


def bucket(mat):
    if mat.name not in buckets:
        buckets[mat.name] = bmesh.new()
    return buckets[mat.name]


def quad(mat, corners, proj='xy', tile=2.0):
    """corners: four game-space (x, z, y) points, in order round the face.
    proj picks the plane the texture is projected on, so courses stay level and
    never shear along the run."""
    bm = bucket(mat)
    uv = bm.loops.layers.uv.verify()
    verts = [bm.verts.new((x, -z, y)) for x, z, y in corners]
    face = bm.faces.new(verts)
    for loop, (x, z, y) in zip(face.loops, corners):
        if proj == 'xy':
            loop[uv].uv = (x / tile, y / tile)
        elif proj == 'zy':
            loop[uv].uv = (z / tile, y / tile)
        else:
            loop[uv].uv = (x / tile, z / tile)
    return face


def box(mat, x0, x1, z0, z1, y0, y1):
    """Axis-aligned block; every face gets world-projected UVs."""
    quad(mat, [(x0, z0, y1), (x1, z0, y1), (x1, z1, y1), (x0, z1, y1)], 'xz')   # top
    quad(mat, [(x0, z0, y0), (x0, z1, y0), (x1, z1, y0), (x1, z0, y0)], 'xz')   # bottom
    quad(mat, [(x0, z0, y0), (x1, z0, y0), (x1, z0, y1), (x0, z0, y1)], 'xy')   # -z
    quad(mat, [(x1, z1, y0), (x0, z1, y0), (x0, z1, y1), (x1, z1, y1)], 'xy')   # +z
    quad(mat, [(x0, z1, y0), (x0, z0, y0), (x0, z0, y1), (x0, z1, y1)], 'zy')   # -x
    quad(mat, [(x1, z0, y0), (x1, z1, y0), (x1, z1, y1), (x1, z0, y1)], 'zy')   # +x


for segment in plan['segments']:
    (x0, z0), (x1, z1) = segment['from'], segment['to']
    ground = segment['groundY']
    along_x = abs(x1 - x0) > 1e-6
    if along_x:
        lo, hi = sorted((x0, x1))
        zc = z0
        # Footing, body, coping as three stacked boxes along X.
        box(stone, lo - 0.45, hi + 0.45, zc - 0.45, zc + 0.45, ground - FOOTING_H, ground + 0.06)
        box(stone, lo, hi, zc - HALF, zc + HALF, ground + 0.06, ground + WALL_H - COPING_H)
        box(coping, lo - 0.5, hi + 0.5, zc - HALF - 0.14, zc + HALF + 0.14, ground + WALL_H - COPING_H, ground + WALL_H)
        for pier in plan['piers']:
            px = pier['at'][0]
            box(stone, px - 0.48, px + 0.48, zc - HALF - 0.22, zc + HALF + 0.22, ground - 0.3, ground + PIER_H)
            box(coping, px - 0.56, px + 0.56, zc - HALF - 0.2, zc + HALF + 0.2, ground + PIER_H, ground + PIER_H + 0.12)
    else:
        lo, hi = sorted((z0, z1))
        xc = x0
        box(stone, xc - 0.45, xc + 0.45, lo - 0.45, hi + 0.45, ground - FOOTING_H, ground + 0.06)
        box(stone, xc - HALF, xc + HALF, lo, hi, ground + 0.06, ground + WALL_H - COPING_H)
        box(coping, xc - HALF - 0.14, xc + HALF + 0.14, lo - 0.5, hi + 0.5, ground + WALL_H - COPING_H, ground + WALL_H)
        for pier in plan['piers']:
            pz = pier['at'][1]
            box(stone, xc - HALF - 0.22, xc + HALF + 0.22, pz - 0.48, pz + 0.48, ground - 0.3, ground + PIER_H)
            box(coping, xc - HALF - 0.2, xc + HALF + 0.2, pz - 0.56, pz + 0.56, ground + PIER_H, ground + PIER_H + 0.12)

objects = []
for name, bm in buckets.items():
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(bpy.data.materials[name])
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(ob)
    objects.append(ob)

bpy.ops.object.select_all(action='DESELECT')
for ob in objects:
    ob.select_set(True)
bpy.context.view_layer.objects.active = objects[0]
bpy.ops.object.join()
wall = bpy.context.view_layer.objects.active
wall.name = 'PERIMETER_WALL'
wall.data.calc_loop_triangles()

out_path.parent.mkdir(parents=True, exist_ok=True)
qa_path = out_path.with_name(out_path.stem + '-qa.json')
bpy.ops.export_scene.gltf(filepath=str(out_path), export_format='GLB', export_yup=True,
                          export_apply=True, export_cameras=False, export_lights=False, export_animations=False)
record = {
    'tool': 'tools/build-perimeter-wall.py',
    'plan': str(plan_path.relative_to(ROOT)).replace('\\', '/'),
    'output': str(out_path.relative_to(ROOT)).replace('\\', '/'),
    'triangles': len(wall.data.loop_triangles),
    'lengthM': design['lengthM'],
    'piers': len(plan['piers']),
    'colliders': len(plan['colliders']),
    'lights': len(plan['lights']),
    'wallHeightM': WALL_H,
}
qa_path.write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('PERIMETER_QA ' + json.dumps(record, ensure_ascii=False))
