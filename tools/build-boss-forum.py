"""Build the Boss forum: the Ø28 m paved circle and its six card tables.

Reads assets/world-v1/main-park-boss/forum.json (written by output/507-004/
plan-forum.mjs) and writes the runtime GLB plus its QA record. The walk surface
and table colliders come from the same plan file, so what the player stands on
and what stops them stay one record.

Run: blender.exe -b --factory-startup --python tools/build-boss-forum.py
"""
import json
import math
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
PLAN = ROOT / 'assets/world-v1/main-park-boss/forum.json'
OUTPUT = ROOT / 'assets/world-v1/main-park-boss/forum.glb'
QA = ROOT / 'assets/world-v1/main-park-boss/forum-qa.json'
BLEND = ROOT / 'assets/production/main-park-boss-court/forum.blend'
TEXTURES = ROOT / 'assets/world-v1/main-park-wall/textures'
TAU = math.tau

plan = json.loads(PLAN.read_text(encoding='utf-8'))
CENTRE = plan['design']['centre']
GROUND = plan['design']['groundY']
PLAZA = plan['design']['plazaY']
RADIUS = plan['design']['radiusM']
TABLE_RING = plan['design']['tableRingM']
TABLE_DIA = plan['design']['tableDiameterM']
TABLE_H = plan['design']['tableHeightM']

bpy.ops.wm.read_factory_settings(use_empty=True)


def world(x, z, y):
    """Game metres -> Blender (x, -z, y)."""
    return Vector((x, -z, y))


def material(name, color, roughness, metal=0.0, emission=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metal
    if emission:
        shader.inputs['Emission Color'].default_value = (*emission[0], 1)
        shader.inputs['Emission Strength'].default_value = emission[1]
    return mat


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


stone = textured('Forum limestone', (0.98, 0.96, 0.93))
stone_dark = textured('Forum limestone dark', (0.72, 0.70, 0.67))
basalt = material('Forum basalt', (0.14, 0.14, 0.145), 0.9)
brass = material('Forum brass', (0.62, 0.47, 0.24), 0.4, metal=1.0)
iron = material('Forum iron', (0.07, 0.068, 0.066), 0.55, metal=0.85)
felt = material('Card table felt', (0.055, 0.115, 0.075), 0.95)
card_stock = material('Card stock', (0.93, 0.90, 0.84), 0.72)
embers = material('Brazier embers', (0.55, 0.16, 0.04), 0.75, emission=((1.0, 0.26, 0.04), 0.28))

buckets = {}


def bucket(mat):
    if mat.name not in buckets:
        buckets[mat.name] = bmesh.new()
    return buckets[mat.name]


def disc(mat, cx, cz, radius, y, segments=64, inner=0.0, polar_uv=True, scale=2.0, flip=False):
    """Annulus or disc at height y, with UVs that follow rings (u) and radius (v)."""
    bm = bucket(mat)
    ring_lo, ring_hi = [], []
    for i in range(segments):
        a = i / segments * TAU
        sa, ca = math.sin(a), math.cos(a)
        ring_lo.append(world(cx + sa * inner, cz + ca * inner, y))
        ring_hi.append(world(cx + sa * radius, cz + ca * radius, y))
    v_lo = [bm.verts.new(p) for p in ring_lo]
    v_hi = [bm.verts.new(p) for p in ring_hi]
    bm.verts.ensure_lookup_table()
    uv = bm.loops.layers.uv.verify()
    for i in range(segments):
        j = (i + 1) % segments
        verts = [v_lo[i], v_lo[j], v_hi[j], v_hi[i]]
        if flip:
            verts = list(reversed(verts))
        face = bm.faces.new(verts)
        for loop in face.loops:
            co = loop.vert.co
            if polar_uv:
                dx = co.x - cx
                dz = -co.y - cz
                r = math.hypot(dx, dz)
                a = math.atan2(dx, dz)
                loop[uv].uv = (a * r / scale, r / scale)
            else:
                loop[uv].uv = (co.x / scale, -co.y / scale)


def cylinder(mat, cx, cz, radius, y0, y1, segments=24, uv_scale=2.0, caps=True):
    bm = bucket(mat)
    uv = bm.loops.layers.uv.verify()
    low, high = [], []
    for i in range(segments):
        a = i / segments * TAU
        sa, ca = math.sin(a), math.cos(a)
        low.append(bm.verts.new(world(cx + sa * radius, cz + ca * radius, y0)))
        high.append(bm.verts.new(world(cx + sa * radius, cz + ca * radius, y1)))
    bm.verts.ensure_lookup_table()
    for i in range(segments):
        j = (i + 1) % segments
        face = bm.faces.new([low[i], low[j], high[j], high[i]])
        for k, loop in enumerate(face.loops):
            loop[uv].uv = ((i + (k in (1, 2))) / segments * radius * TAU / uv_scale, (k in (2, 3)) * (y1 - y0) / uv_scale)
    if caps:
        # A table top with no cap is a tube: you see straight through it.
        top = bm.faces.new(list(reversed(high)))
        bottom = bm.faces.new(low)
        for face, radius_ in ((top, True), (bottom, False)):
            for loop in face.loops:
                co = loop.vert.co
                loop[uv].uv = ((co.x - cx) / uv_scale, (-co.y - cz) / uv_scale)


# --- plaza ----------------------------------------------------------------
for band in plan['rings']:
    disc(stone if band['index'] % 2 == 0 else stone_dark,
         CENTRE[0], CENTRE[2], band['outer'], PLAZA, segments=band['segments'], inner=band['inner'])

# Outer kerb: a low vertical face plus a capping ring.
disc(basalt, CENTRE[0], CENTRE[2], RADIUS, GROUND - 0.25, segments=64, inner=RADIUS - 0.42, polar_uv=False)
bmesh.ops.recalc_face_normals(bucket(basalt), faces=list(bucket(basalt).faces))
kerb = bucket(stone_dark)
for i in range(64):
    a0, a1 = i / 64 * TAU, (i + 1) / 64 * TAU
    p0 = world(CENTRE[0] + math.sin(a0) * RADIUS, CENTRE[2] + math.cos(a0) * RADIUS, PLAZA)
    p1 = world(CENTRE[0] + math.sin(a1) * RADIUS, CENTRE[2] + math.cos(a1) * RADIUS, PLAZA)
    q0 = world(CENTRE[0] + math.sin(a0) * RADIUS, CENTRE[2] + math.cos(a0) * RADIUS, PLAZA - 0.2)
    q1 = world(CENTRE[0] + math.sin(a1) * RADIUS, CENTRE[2] + math.cos(a1) * RADIUS, PLAZA - 0.2)
    v = [kerb.verts.new(p) for p in (p0, p1, q1, q0)]
    kerb.faces.new(v)

# --- six card tables ------------------------------------------------------
for table in plan['tables']:
    x, z = table['x'], table['z']
    base = table['y']
    # Foot, pedestal, table top, brass rim, felt inlay.
    cylinder(basalt, x, z, 0.52, base, base + 0.06, segments=24)
    cylinder(iron, x, z, 0.24, base + 0.06, base + TABLE_H - 0.12, segments=20)
    cylinder(stone, x, z, 1.2, base + TABLE_H - 0.12, base + TABLE_H, segments=48)
    cylinder(brass, x, z, 1.21, base + TABLE_H - 0.045, base + TABLE_H - 0.005, segments=48)
    cylinder(felt, x, z, 1.03, base + TABLE_H + 0.001, base + TABLE_H + 0.012, segments=40)
    # A small brass plaque on the pedestal facing the throne.
    to_centre = math.atan2(CENTRE[0] - x, CENTRE[2] - z)
    px = x + math.sin(to_centre) * 0.25
    pz = z + math.cos(to_centre) * 0.25
    bm = bucket(brass)
    uv = bm.loops.layers.uv.verify()
    corners = [
        (px - math.cos(to_centre) * 0.09, pz + math.sin(to_centre) * 0.09, base + 0.42),
        (px + math.cos(to_centre) * 0.09, pz - math.sin(to_centre) * 0.09, base + 0.42),
        (px + math.cos(to_centre) * 0.09, pz - math.sin(to_centre) * 0.09, base + 0.56),
        (px - math.cos(to_centre) * 0.09, pz + math.sin(to_centre) * 0.09, base + 0.56),
    ]
    v = [bm.verts.new(world(cx, cz, cy)) for cx, cz, cy in corners]
    face = bm.faces.new(v)
    for loop in face.loops:
        loop[uv].uv = (0.0, 0.0)

    # Three stools on the plaza side, each turned to face its table.
    for seat in range(3):
        seat_angle = table['angleDeg'] * math.pi / 180 + (seat - 1) * 0.62
        sx = x + math.sin(seat_angle) * 1.75
        sz = z + math.cos(seat_angle) * 1.75
        cylinder(basalt, sx, sz, 0.22, base, base + 0.04, segments=16)
        cylinder(iron, sx, sz, 0.055, base + 0.04, base + 0.42, segments=10)
        cylinder(felt, sx, sz, 0.21, base + 0.42, base + 0.47, segments=16)

    # A dealt hand, a deck and a chip stack, so the felt reads as a card table.
    cylinder(card_stock, x + 0.55, z - 0.35, 0.055, base + TABLE_H + 0.012, base + TABLE_H + 0.05, segments=10)
    for chip in range(3):
        cylinder(stone_dark if chip % 2 else brass, x - 0.5, z + 0.42, 0.075,
                 base + TABLE_H + 0.012 + chip * 0.014, base + TABLE_H + 0.026 + chip * 0.014, segments=12)
    for card in range(4):
        bmc = bucket(card_stock)
        uvc = bmc.loops.layers.uv.verify()
        cx0, cz0 = x - 0.25 + card * 0.09, z - 0.1 + card * 0.05
        pts = [(cx0, cz0), (cx0 + 0.063, cz0 - 0.045), (cx0 + 0.063, cz0 + 0.043), (cx0, cz0 + 0.088)]
        vs = [bmc.verts.new(world(qx, qz, base + TABLE_H + 0.013 + card * 0.002)) for qx, qz in pts]
        f = bmc.faces.new(vs)
        for loop in f.loops:
            loop[uvc].uv = (0.2, 0.3)

# --- eight braziers on the 12 m ring --------------------------------------
for brazier in plan.get('braziers', []):
    x, z = brazier['x'], brazier['z']
    base = brazier['y']
    # Foot, three vertical legs, a deep fire bowl and a small ember bed.
    cylinder(basalt, x, z, 0.34, base, base + 0.06, segments=20)
    for leg in range(3):
        a = leg / 3 * TAU + 0.4
        cylinder(iron, x + math.sin(a) * 0.24, z + math.cos(a) * 0.24, 0.035, base + 0.06, base + 0.58, segments=8)
    cylinder(iron, x, z, 0.30, base + 0.56, base + 0.62, segments=20)
    cylinder(iron, x, z, 0.22, base + 0.62, base + 0.76, segments=20)
    cylinder(iron, x, z, 0.36, base + 0.76, base + 0.95, segments=24)
    cylinder(brass, x, z, 0.40, base + 0.95, base + 1.00, segments=24)
    cylinder(embers, x, z, 0.29, base + 0.90, base + 0.965, segments=20)

# --- finish ---------------------------------------------------------------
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
forum = bpy.context.view_layer.objects.active
forum.name = 'BOSS_FORUM'
forum.data.name = 'BOSS_FORUM_MESH'
forum.data.calc_loop_triangles()
tris = len(forum.data.loop_triangles)

OUTPUT.parent.mkdir(parents=True, exist_ok=True)
BLEND.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))
bpy.ops.export_scene.gltf(filepath=str(OUTPUT), export_format='GLB', export_yup=True,
                          export_apply=True, export_cameras=False, export_lights=False, export_animations=False)

record = {
    'tool': 'tools/build-boss-forum.py',
    'plan': str(PLAN.relative_to(ROOT)).replace('\\', '/'),
    'master': str(BLEND.relative_to(ROOT)).replace('\\', '/'),
    'output': str(OUTPUT.relative_to(ROOT)).replace('\\', '/'),
    'radiusM': RADIUS, 'plazaY': PLAZA, 'groundY': GROUND,
    'tables': len(plan['tables']), 'tableRingM': TABLE_RING, 'tableDiameterM': TABLE_DIA,
    'triangles': tris,
    'materials': sorted(buckets),
}
QA.write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('FORUM_QA ' + json.dumps({'triangles': tris, 'tables': len(plan['tables'])}, ensure_ascii=False))
