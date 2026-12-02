"""Build the park wall's entrance front from the surveyed layout.

Real stone construction, not a textured box: footing, plinth course, wall body,
string course, coping, and piers on a 6 m rhythm with end piers that the twin
towers meet. Geometry is authored in game metres (X east, Y up, Z south) and
exported Y-up so the GLB lands in Three.js without a correction pass.

Run: blender.exe -b --factory-startup --python tools/build-main-park-wall.py
"""
import json
import math
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
LAYOUT = ROOT / 'assets/world-v1/main-park-wall/layout.json'
OUTPUT = ROOT / 'assets/world-v1/main-park-wall/wall-front.glb'
BLEND = ROOT / 'assets/production/main-park-wall/entrance-front.blend'

data = json.loads(LAYOUT.read_text(encoding='utf-8'))

# --- scene ------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def game_to_blender(x, y, z):
    """Game (x east, y up, z south) -> Blender (x, -z, y)."""
    return Vector((x, -z, y))


def material(name, color, roughness, metal=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metal
    return mat


stone = material('Limestone warm grey', (0.430, 0.402, 0.352), 0.86)
ashlar = material('Limestone dressed face', (0.470, 0.440, 0.386), 0.82)
basalt = material('Basalt footing', (0.150, 0.148, 0.146), 0.90)
brass = material('Aged brass', (0.62, 0.47, 0.24), 0.42, metal=1.0)
iron = material('Wrought iron', (0.075, 0.072, 0.070), 0.55, metal=0.85)
shadow = material('Joint shadow', (0.235, 0.222, 0.205), 0.94)

buckets = {}


def bucket(mat):
    if mat.name not in buckets:
        buckets[mat.name] = bmesh.new()
    return buckets[mat.name]


def box(mat, x0, x1, y0, y1, z0, z1):
    """Axis-aligned box in game coordinates."""
    bm = bucket(mat)
    corners = []
    for x in (x0, x1):
        for y in (y0, y1):
            for z in (z0, z1):
                corners.append(game_to_blender(x, y, z))
    index = [bm.verts.new(c) for c in corners]
    bm.verts.ensure_lookup_table()
    #        z0y0  z0y1  z1y1  z1y0
    faces = [
        (0, 1, 3, 2),   # x0
        (4, 6, 7, 5),   # x1
        (0, 4, 5, 1),   # y0
        (2, 3, 7, 6),   # y1
        (0, 2, 6, 4),   # z0
        (1, 5, 7, 3),   # z1
    ]
    for f in faces:
        bm.faces.new([index[i] for i in f])


def prism(mat, points, y0, y1):
    """Vertical prism from a 2D game-space polygon (x, z) between y0 and y1."""
    bm = bucket(mat)
    lower = [bm.verts.new(game_to_blender(x, y0, z)) for x, z in points]
    upper = [bm.verts.new(game_to_blender(x, y1, z)) for x, z in points]
    bm.verts.ensure_lookup_table()
    n = len(points)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((lower[i], lower[j], upper[j], upper[i]))
    bm.faces.new(list(reversed(lower)))
    bm.faces.new(upper)


# Wall section dimensions (metres above/below the sampled ground).
FOOT_W, FOOT_UP, FOOT_DOWN = 1.02, 0.42, 0.55
BODY_W = 0.74
PLINTH_W = 0.88
COURSE_W = 0.84
COPING_W = 0.96
BODY_TOP = 2.10
COPING_TOP = 2.30
PIER = 0.98
PIER_TOP = 2.92
END_PIER = 1.24
END_PIER_TOP = 3.38
HALF = 0.36          # wall body half thickness (world z offset)
MODULE = data['design']['moduleM']

built = {'modules': 0, 'piers': 0, 'length': 0.0}

for run in data['runs']:
    points = [p for p in run['points'] if p['h'] is not None]
    if len(points) < 2:
        continue
    built['length'] += run['length']
    for i in range(len(points) - 1):
        a, b = points[i], points[i + 1]
        x0, x1, z0, z1 = a['x'], b['x'], a['z'], b['z']
        y0 = min(a['h'], b['h'])
        y1 = max(a['h'], b['h'])
        lo_x, hi_x = min(x0, x1), max(x0, x1)
        # Runs are axis-aligned in z; keep the thickness envelope honest.
        zc0, zc1 = min(z0, z1) - HALF, max(z0, z1) + HALF
        wx = (FOOT_W if False else 0)
        # Footing (steps down into the ground so the wall sits on grade).
        box(basalt, lo_x - FOOT_W / 2 + HALF, hi_x + FOOT_W / 2 - HALF, y0 - FOOT_DOWN, y0 + FOOT_UP,
            min(z0, z1) - FOOT_W / 2, max(z0, z1) + FOOT_W / 2)
        # Plinth course.
        box(stone, lo_x, hi_x, y0 + FOOT_UP, y0 + FOOT_UP + 0.16,
            min(z0, z1) - PLINTH_W / 2, max(z0, z1) + PLINTH_W / 2)
        # Body.
        box(ashlar, lo_x, hi_x, y0 + FOOT_UP + 0.16, max(y1 + BODY_TOP - 0.30, y0 + FOOT_UP + 0.35),
            min(z0, z1) - BODY_W / 2, max(z0, z1) + BODY_W / 2)
        # Recessed joint lines so the face reads as coursed stone, not a white band.
        for course in (0.92, 1.52):
            box(shadow, lo_x, hi_x, y0 + course, y0 + course + 0.05,
                min(z0, z1) - BODY_W / 2 - 0.006, min(z0, z1) + BODY_W / 2 + 0.006)
        # String course.
        top = max(y1 + BODY_TOP - 0.30, y0 + FOOT_UP + 0.35)
        box(stone, lo_x, hi_x, top, top + 0.10,
            min(z0, z1) - COURSE_W / 2, max(z0, z1) + COURSE_W / 2)
        # Coping bed and cap.
        box(stone, lo_x, hi_x, top + 0.10, max(y1 + BODY_TOP, top + 0.18) + 0.06,
            min(z0, z1) - BODY_W / 2, max(z0, z1) + BODY_W / 2)
        box(ashlar, lo_x, hi_x, max(y1 + BODY_TOP, top + 0.18) + 0.06, max(y1 + COPING_TOP, y0 + COPING_TOP),
            min(z0, z1) - COPING_W / 2, max(z0, z1) + COPING_W / 2)
        built['modules'] += 1

# Piers on the module rhythm; the ones at the tower faces are heavier and carry
# the lamp bracket that meets the gate, the ones at the band edges close the run.
for pier in data['piers']:
    x, z, h = pier['x'], pier['z'], pier['h']
    tower = pier.get('tower') is True
    s = END_PIER if tower else PIER
    top = END_PIER_TOP if tower else PIER_TOP
    box(basalt, x - s / 2 - .06, x + s / 2 + .06, h - FOOT_DOWN, h + .30, z - s / 2 - .06, z + s / 2 + .06)
    box(stone, x - s / 2, x + s / 2, h + .30, h + top - .22, z - s / 2, z + s / 2)
    box(ashlar, x - s / 2 - .05, x + s / 2 + .05, h + top - .22, h + top, z - s / 2 - .05, z + s / 2 + .05)
    # Brass band on the pier's street face.
    box(brass, x - s / 2 - .012, x + s / 2 + .012, h + 1.02, h + 1.14, z + s / 2 - .01, z + s / 2 + .012)
    if tower:
        # Iron lamp bracket over the walk toward the gate.
        box(iron, x - s / 2 - .02, x + s / 2 + .02, h + 2.55, h + 2.62, z + .50, z + .56)
        box(brass, x - s / 2 - .02, x + s / 2 + .02, h + top, h + top + .04, z - .58, z + .58)
    built['piers'] += 1

# --- finish ----------------------------------------------------------------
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
wall.name = 'MAIN_PARK_WALL_ENTRANCE_FRONT'
wall.data.name = 'MAIN_PARK_WALL_ENTRANCE_FRONT_MESH'
wall.data.calc_loop_triangles()
triangles = len(wall.data.loop_triangles)

OUTPUT.parent.mkdir(parents=True, exist_ok=True)
BLEND.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))
bpy.ops.export_scene.gltf(
    filepath=str(OUTPUT), export_format='GLB', export_yup=True,
    export_apply=True, export_cameras=False, export_lights=False, export_animations=False,
)

record = {
    'tool': 'tools/build-main-park-wall.py',
    'source': str(LAYOUT.relative_to(ROOT)).replace('\\', '/'),
    'master': str(BLEND.relative_to(ROOT)).replace('\\', '/'),
    'output': str(OUTPUT.relative_to(ROOT)).replace('\\', '/'),
    'lengthM': round(built['length'], 1),
    'modules': built['modules'],
    'piers': built['piers'],
    'triangles': triangles,
    'materials': sorted(buckets),
    'section': {'footing': [FOOT_W, FOOT_UP, FOOT_DOWN], 'body': BODY_W, 'coping': COPING_W,
                'bodyTop': BODY_TOP, 'copingTop': COPING_TOP, 'pier': PIER, 'pierTop': PIER_TOP,
                'endPier': END_PIER, 'endPierTop': END_PIER_TOP, 'module': MODULE},
}
(ROOT / 'assets/world-v1/main-park-wall/wall-front-qa.json').write_text(
    json.dumps(record, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('WALL_QA ' + json.dumps({'triangles': triangles, 'length': record['lengthM'], 'modules': built['modules']}))

