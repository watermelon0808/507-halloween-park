"""Independent Nimbus2000 study. Never imports or rebuilds the legacy broom.

Use an isolated Blender5.2 worker: --background --factory-startup
--disable-autoexec --threads4 --python THIS_FILE. CPU render only.
"""
from pathlib import Path
import datetime, hashlib, json, math, random, shutil, struct
import bpy
import numpy as np
from mathutils import Vector, Quaternion

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'assets/production/player-harry-nimbus-k/nimbus-01'
OUT = BASE / 'attempt05'
if not bpy.app.background:
    raise RuntimeError('Isolated background Blender required; leave the user scene alone')
if (OUT / 'nimbus-2000-editable.blend').exists() or (OUT / 'nimbus-2000-flight-candidate.glb').exists():
    raise FileExistsError('Preserve existing candidate; choose a new authoring revision')
OUT.mkdir(parents=True, exist_ok=True)
for folder in ['textures', 'renders']:
    (OUT / folder).mkdir(exist_ok=True)
shutil.copy2(__file__, OUT / Path(__file__).name)

def sha(file):
    with Path(file).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

protected = ['src/broom-model.js', 'tools/build-broom-art.py',
             'assets/park/broom-v1.glb', 'assets/production/broom-v1/broom-v1.blend']
protected_before = {name: sha(ROOT / name) for name in protected if (ROOT / name).exists()}
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.render.threads_mode = 'FIXED'
scene.render.threads = 4
rng = random.Random(2000507)
source = bpy.data.collections.new('SOURCE_NIMBUS_EDITABLE_CURVES_AND_HIRES')
runtime = bpy.data.collections.new('CANDIDATE_NIMBUS_RUNTIME_3_MESHES')
studio = bpy.data.collections.new('PREVIEW_ONLY_NO_GAME_EXPORT')
for col in [source, runtime, studio]:
    scene.collection.children.link(col)
parts = []

def C(p):
    """Existing game x/y/z to Blender x/y/z; flight is negative gameZ."""
    return Vector((p[0], -p[2], p[1]))

def link(obj, col):
    for old in list(obj.users_collection):
        old.objects.unlink(obj)
    col.objects.link(obj)
    return obj

# One2048 atlas is shared by all three materials. Gold glyphs use its metal
# island, so the shaft stays one glTF primitive/direct Mesh, not a Group.
size = 2048
yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
u, v = xx / size, yy / size
noise = np.random.default_rng(2000507).normal(0, 1, (size, size)).astype(np.float32)
base = np.ones((size, size, 4), np.float32)
orm = np.ones_like(base)
height = np.zeros((size, size), np.float32)
wood, metal, willow = u < .47, (u >= .47) & (u < .62), u >= .62
grain = np.sin(u * 2150 + np.sin(v * 10) * 3 + np.sin(v * 31) * .6)
long_grain = np.sin(u * 320 + np.sin(v * 7) * 2) * .045
pores = np.maximum(0, np.sin(u * 3950 + np.sin(v * 39) * 2)) ** 15
variation = 1 + grain * .048 + long_grain + noise * .012 - pores * .055
for channel, value in enumerate((.37, .145, .054)):
    base[:, :, channel][wood] = np.clip(value * variation[wood], 0, 1)
orm[:, :, 1][wood] = np.clip(.265 + grain[wood] * .012 + noise[wood] * .007, .2, .34)
orm[:, :, 2][wood] = 0
height[wood] = (grain * .004 - pores * .005 + noise * .0005)[wood]
scratches = np.sin(v * 3800 + u * 17) * .013 + noise * .006
for channel, value in enumerate((.72, .49, .18)):
    base[:, :, channel][metal] = np.clip(value + scratches[metal], 0, 1)
orm[:, :, 1][metal] = np.clip(.26 + scratches[metal], .2, .32)
orm[:, :, 2][metal] = .91
height[metal] = noise[metal] * .0007
fibers = np.sin(u * 2780 + np.sin(v * 19) * 1.2) * .11
twigs = .10 * np.sin(u * 197) + .035 * np.sin(v * 47 + u * 5)
for channel, value in enumerate((.24, .105, .043)):
    base[:, :, channel][willow] = np.clip(value * (1 + fibers + twigs + noise * .035)[willow], 0, 1)
orm[:, :, 1][willow] = np.clip(.68 + fibers[willow] * .15 + noise[willow] * .015, .55, .84)
orm[:, :, 2][willow] = 0
height[willow] = (fibers * .028 + noise * .0015)[willow]
dy, dx = np.gradient(height)
normal = np.ones_like(base)
vectors = np.stack((-dx * 25, -dy * 25, np.ones_like(height)), axis=-1)
vectors /= np.linalg.norm(vectors, axis=-1, keepdims=True)
normal[:, :, :3] = vectors * .5 + .5

def image(name, pixels, space):
    im = bpy.data.images.new(name, width=size, height=size, alpha=True)
    im.colorspace_settings.name = space
    im.pixels.foreach_set(pixels.ravel())
    im.filepath_raw = str(OUT / 'textures' / (name + '.png'))
    im.file_format = 'PNG'
    im.save()
    im.pack()
    return im

images = [image('nimbus-atlas-basecolor', base, 'sRGB'),
          image('nimbus-atlas-orm', orm, 'Non-Color'),
          image('nimbus-atlas-normal', normal, 'Non-Color')]
del base, orm, normal, vectors, height, noise, xx, yy, u, v

def material(name, coat):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    p = nodes.get('Principled BSDF')
    p.inputs['Coat Weight'].default_value = coat
    p.inputs['Coat Roughness'].default_value = .16
    textures = []
    for im in images:
        tex = nodes.new('ShaderNodeTexImage')
        tex.image = im
        textures.append(tex)
    links.new(textures[0].outputs['Color'], p.inputs['Base Color'])
    sep = nodes.new('ShaderNodeSeparateColor')
    links.new(textures[1].outputs['Color'], sep.inputs['Color'])
    links.new(sep.outputs['Green'], p.inputs['Roughness'])
    links.new(sep.outputs['Blue'], p.inputs['Metallic'])
    norm = nodes.new('ShaderNodeNormalMap')
    norm.inputs['Strength'].default_value = .14
    links.new(textures[2].outputs['Color'], norm.inputs['Color'])
    links.new(norm.outputs['Normal'], p.inputs['Normal'])
    return m

mats = [material('NIMBUS_Varnished_Mahogany_And_Gold_Inlay', .38),
        material('NIMBUS_Brass_Wound_Ferrules_And_Footrests', .16),
        material('NIMBUS_Layered_Weeping_Willow', .04)]

def uv(kind, a, b):
    lo, hi = [( .015, .45), (.485, .605), (.635, .985)][kind]
    return (lo + (a if 0 <= a <= 1 else a % 1) * (hi - lo), b if 0 <= b <= 1 else b % 1)

def finish(obj, name, kind, add=True):
    obj.name = name
    link(obj, source)
    obj.data.materials.clear()
    obj.data.materials.append(mats[kind])
    obj['nimbusMaterialIsland'] = kind
    if obj.type == 'MESH':
        for face in obj.data.polygons:
            face.use_smooth = True
    if add:
        parts.append((obj, kind))
    return obj

def polycurve(name, coords, radius, kind, radii=None, high=True):
    data = bpy.data.curves.new(name, 'CURVE')
    data.dimensions = '3D'
    data.resolution_u = 7 if high else 2
    data.bevel_resolution = 2 if high else 0
    data.bevel_depth = radius
    data.use_fill_caps = True
    s = data.splines.new('BEZIER')
    s.bezier_points.add(len(coords) - 1)
    for i, (p, co) in enumerate(zip(s.bezier_points, coords)):
        p.co = C(co)
        p.handle_left_type = p.handle_right_type = 'AUTO'
        p.radius = radii[i] if radii else 1
    obj = bpy.data.objects.new(name, data)
    source.objects.link(obj)
    return finish(obj, name, kind)

stations = [(-.94, .123, .009, .006), (-.924, .123, .020, .009),
            (-.875, .117, .0215, .010), (-.81, .096, .018, .012),
            (-.71, .055, .014, .013), (-.61, .018, .0125, .014),
            (-.50, .001, .0130, .0145), (-.34, .003, .0130, .0145),
            (-.12, -.004, .014, .015), (.12, -.017, .015, .016),
            (.235, -.024, .015, .016)]

def profile_tangents():
    """Monotone C1 Hermite slopes; keep the carved S curve without station kinks."""
    h = [b[0] - a[0] for a, b in zip(stations, stations[1:])]
    columns = []
    for channel in range(1, 4):
        d = [(b[channel] - a[channel]) / step
             for a, b, step in zip(stations, stations[1:], h)]
        m = [0.0] * len(stations)
        for i in range(1, len(stations) - 1):
            if d[i - 1] * d[i] > 0:
                w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
                m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
        for index, step0, step1, slope0, slope1 in [
            (0, h[0], h[1], d[0], d[1]),
            (-1, h[-1], h[-2], d[-1], d[-2])
        ]:
            value = ((2 * step0 + step1) * slope0 - step0 * slope1) / (step0 + step1)
            if value * slope0 <= 0:
                value = 0.0
            elif slope0 * slope1 < 0 and abs(value) > 3 * abs(slope0):
                value = 3 * slope0
            m[index] = value
        columns.append(m)
    return list(zip(*columns))

station_tangents = profile_tangents()

def profile(z):
    for i in range(len(stations) - 1):
        if z <= stations[i + 1][0]:
            a, b = stations[i], stations[i + 1]
            t = max(0, (z - a[0]) / (b[0] - a[0]))
            width = b[0] - a[0]
            return tuple((2*t**3 - 3*t**2 + 1) * a[j + 1]
                         + (t**3 - 2*t**2 + t) * width * station_tangents[i][j]
                         + (-2*t**3 + 3*t**2) * b[j + 1]
                         + (t**3 - t**2) * width * station_tangents[i + 1][j]
                         for j in range(3))
    return stations[-1][1:]

def shaft(name, count, sides, col):
    vertices, faces, uvs = [], [], []
    for i in range(count):
        z = -.94 + i / (count - 1) * 1.175
        y, rx, ry = profile(z)
        for j in range(sides):
            a = j / sides * math.tau
            vertices.append(C((math.cos(a) * rx, y + math.sin(a) * ry, z)))
    for i in range(count - 1):
        for j in range(sides):
            faces.append((i * sides + j, i * sides + (j + 1) % sides,
                          (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j))
            uvs.append([uv(0, j / sides, i / (count - 1)), uv(0, (j + 1) / sides, i / (count - 1)), uv(0, (j + 1) / sides, (i + 1) / (count - 1)), uv(0, j / sides, (i + 1) / (count - 1))])
    faces.extend([tuple(reversed(range(sides))), tuple((count - 1) * sides + j for j in range(sides))])
    uvs.extend([[uv(0, .5, .5)] * sides] * 2)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.uv_layers.new(name='UVMap')
    for poly, values in zip(mesh.polygons, uvs):
        for loop, value in zip(poly.loop_indices, values):
            mesh.uv_layers.active.data[loop].uv = value
        poly.use_smooth = len(poly.vertices) == 4
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    obj.data.materials.append(mats[0])
    return obj

high_shaft = shaft('SOURCE_Hand_Carved_S_Curve_Mahogany', 144, 48, source)
runtime_shaft = shaft('broom-wooden-shaft', 92, 32, runtime)
guide = polycurve('SOURCE_SHAFT_EDITABLE_PROFILE_GUIDE', [(0, a[1], a[0]) for a in stations], 0, 0)
parts.remove((guide, 0))
guide.hide_render = True

# The lettering is raised/inlaid solid geometry; it shares the gold atlas
# island inside the shaft material, preserving the one-primitive loader contract.
font_path = Path('C:/Windows/Fonts/segoesc.ttf')
font = bpy.data.fonts.load(str(font_path)) if font_path.exists() else None
for text, z, x, width in [('Nimbus', -.931, -.003, .072), ('2000', -.924, -.014, .057)]:
    data = bpy.data.curves.new('SOURCE_Gold_'+text, 'FONT')
    data.body = text
    if font:
        data.font = font
    data.size = .02
    data.resolution_u = 5
    data.extrude = .00014
    data.bevel_depth = .000045
    data.bevel_resolution = 0
    obj = bpy.data.objects.new(data.name, data)
    source.objects.link(obj)
    obj.rotation_euler.z = -math.pi / 2
    obj.location = C((x, .1335, z))
    bpy.context.view_layer.update()
    local_width = max(p[0] for p in obj.bound_box) - min(p[0] for p in obj.bound_box)
    obj.scale *= width / max(local_width, 1e-6)
    finish(obj, data.name, 0)
    obj['nimbusGoldGlyph'] = True

def tail_radius(t):
    return float(np.interp(t, [0, .14, .38, .58, .78, 1], [.025, .041, .074, .084, .057, .0018]))

# An inner tapered bundle prevents see-through holes without looking like a
# smooth bulb. Outer willow rods and thin flyaways supply actual silhouette.
vertices, faces = [], []
for i in range(27):
    t = i / 26
    r = tail_radius(t) * .94
    for j in range(40):
        a = j / 40 * math.tau
        ripple = 1 + .025 * math.sin(a * 17 + t * 5)
        vertices.append(C((math.cos(a) * r * ripple, -.026 - .017 * t + math.sin(a) * r * .72, .15 + .51 * t)))
for i in range(26):
    for j in range(40):
        faces.append((i * 40 + j, i * 40 + (j + 1) % 40, (i + 1) * 40 + (j + 1) % 40, (i + 1) * 40 + j))
# A separate front ring keeps the cut bundle's end normal planar instead of
# blending it into the longitudinal sides. The real shaft intersects its
# center; the remaining visible annulus is solid willow, not an open black bore.
cap_start = len(vertices)
vertices.extend([vertex.copy() for vertex in vertices[:40]])
cap_center = len(vertices)
vertices.append(C((0, -.026, .15)))
for j in range(40):
    faces.append((cap_center, cap_start + (j + 1) % 40, cap_start + j))
mesh = bpy.data.meshes.new('Willow_Inner_Interlocking_Bundle')
mesh.from_pydata(vertices, [], faces)
finish(bpy.data.objects.new(mesh.name, mesh), mesh.name, 2)
for i in range(210):
    angle = i / 210 * math.tau
    start = .006 * rng.random()
    end = .94 + .06 * rng.random()
    coords = []
    for j in range(6):
        t = start + (end - start) * j / 5
        radius = tail_radius(t) * (1 + .015 * math.sin(i * 4.7 + t * 8))
        a = angle + .028 * math.sin(t * 7 + i)
        coords.append((math.cos(a) * radius, -.026 - .017 * t + math.sin(a) * radius * .72, .15 + .51 * t))
    polycurve('SOURCE_Willow_Rod_%03d' % i, coords, .0006 + (i % 5) * .000095, 2, [.95, 1, .95, .83, .55, .12])
for i in range(22):
    a = i / 22 * math.tau + .17
    coords = []
    for j in range(5):
        t = .29 + .70 * j / 4
        radius = tail_radius(t) * (1.02 + .015 * math.sin(i + j))
        coords.append((math.cos(a) * radius, -.026 - .017 * t + math.sin(a) * radius * .73, .15 + .51 * t))
    polycurve('SOURCE_Thin_Willow_Fiber_%02d' % i, coords, .00055, 2, [1, 1, .8, .45, .08])

# Three real rolled brass ferrules, each with a fine wound/ridged edge.
for band, z in enumerate([.154, .197, .244]):
    t = (z - .15) / .51
    r = tail_radius(t) + .0022
    y = -.026 - .017 * t
    coords = [(r * math.cos(i / 64 * math.tau), y + r * .74 * math.sin(i / 64 * math.tau), z) for i in range(65)]
    polycurve('SOURCE_Brass_Rolled_Edge_%d' % band, coords, .0017, 1)
    coords = []
    for i in range(133):
        q = i / 132
        a = q * math.tau * 7
        coords.append((r * math.cos(a), y + r * .74 * math.sin(a), z - .015 + q * .029))
    polycurve('SOURCE_Fine_Wound_Ferrule_%d' % band, coords, .0014, 1, high=False)
    for dz in [-.016, .016]:
        coords = [(r * math.cos(i / 48 * math.tau), y + r * .74 * math.sin(i / 48 * math.tau), z + dz) for i in range(49)]
        polycurve('SOURCE_Ferrule_Lip_%d_%s' % (band, dz), coords, .0016, 1, high=False)

for side in [-1, 1]:
    hinge = bpy.data.objects.new('SOURCE_FOOTREST_%s_HINGE' % ('L' if side < 0 else 'R'), None)
    source.objects.link(hinge)
    hinge.location = C((side * .026, -.045, .165))
    hinge['flightPoseRadians'] = 0.0
    hinge['idlePoseRadians'] = 1.15
    # Evaluate the new hinge before preserving child world transforms. Without
    # this, Blender uses its stale identity and adds the hinge translation twice.
    bpy.context.view_layer.update()
    for index, coords in enumerate([
        [(side*.026, -.045, .165), (side*.036, -.075, .12), (side*.061, -.099, .025), (side*.075, -.103, -.075)],
        [(side*.027, -.044, .164), (side*.053, -.067, .115), (side*.070, -.096, -.060)],
        [(side*.075, -.103, -.075), (side*.080, -.102, -.095), (side*.078, -.097, -.112), (side*.061, -.097, -.112), (side*.058, -.103, -.086), (side*.075, -.103, -.075)]
    ]):
        obj = polycurve('SOURCE_Folding_Brass_Footrest_%d_%d' % (side, index), coords, .0032 if index != 1 else .0019, 1)
        world = obj.matrix_world.copy()
        obj.parent = hinge
        obj.matrix_world = world
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=.005, location=hinge.location)
    finish(bpy.context.object, 'SOURCE_Footrest_Hinge_Bolt_%d' % side, 1)

def assign_uv(obj, kind, glyph=False):
    if glyph:
        for vertex in obj.data.vertices:
            y, rx, ry = profile(-vertex.co.y)
            relief = max(-.00004, vertex.co.z - .1335)
            vertex.co.z = y + ry * math.sqrt(max(0, 1 - (vertex.co.x / rx) ** 2)) + .00022 + relief
        obj.data.update()
    if not obj.data.uv_layers:
        obj.data.uv_layers.new(name='UVMap')
    for poly in obj.data.polygons:
        for loop in poly.loop_indices:
            if glyph:
                value = (.55, .5)
            else:
                p = obj.data.vertices[obj.data.loops[loop].vertex_index].co
                angle = math.atan2(p.z + .03, p.x) / math.tau
                value = uv(kind, angle, p.y * 2.2)
            obj.data.uv_layers.active.data[loop].uv = value

root = bpy.data.objects.new('BROOM_MODEL', None)
runtime.objects.link(root)
root['referenceLengthMeters'] = 1.60
root['referenceMaxTailWidthMeters'] = .17
root['gripLayout'] = 'longitudinal-v2'
runtime_shaft.parent = root
copies = {0: [runtime_shaft], 1: [], 2: []}
bpy.context.view_layer.update()
for original, kind in parts:
    obj = original.copy()
    obj.data = original.data.copy()
    runtime.objects.link(obj)
    obj.parent = None
    obj.matrix_world = original.matrix_world.copy()
    if obj.type == 'CURVE':
        obj.data.resolution_u = 2 if 'Willow' in obj.name else 1
        obj.data.bevel_resolution = 0
    elif obj.type == 'FONT':
        # Only runtime glyph tessellation changes; retain editable source text
        # resolution, all shaft rings and all willow rods/silhouette.
        obj.data.resolution_u = 2
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if obj.type in ['CURVE', 'FONT']:
        bpy.ops.object.convert(target='MESH')
        obj = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    assign_uv(obj, kind, original.get('nimbusGoldGlyph', False))
    copies[kind].append(obj)

names = ['broom-wooden-shaft', 'broom-bindings', 'broom-bristle-tail']
for kind in range(3):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in copies[kind]:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = copies[kind][0]
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = names[kind]
    obj.data.name = names[kind]
    obj.data.materials.clear()
    obj.data.materials.append(mats[kind])
    for face in obj.data.polygons:
        face.material_index = 0
        face.use_smooth = True
    obj.parent = root
    obj['authoring'] = 'Independent Blender Nimbus2000 candidate, not a legacy recolor'

for name, co in [('broom-grip-left', (0, .035, -.34)), ('broom-grip-right', (0, .035, -.50)), ('nimbus-front-tip', (0, .123, -.94))]:
    marker = bpy.data.objects.new(name, None)
    runtime.objects.link(marker)
    marker.parent = root
    marker.location = C(co)

source.hide_render = True
bpy.context.view_layer.layer_collection.children[source.name].exclude = True
bpy.ops.object.select_all(action='DESELECT')
for obj in runtime.objects:
    obj.select_set(True)
candidate = OUT / 'nimbus-2000-flight-candidate.glb'
bpy.ops.export_scene.gltf(filepath=str(candidate), export_format='GLB', use_selection=True,
                          export_cameras=False, export_lights=False, export_animations=False,
                          export_yup=True, export_materials='EXPORT', export_extras=True,
                          export_texcoords=True, export_normals=True)
source_file = OUT / 'nimbus-2000-editable.blend'
bpy.ops.wm.save_as_mainfile(filepath=str(source_file))

def aim(obj, target):
    obj.rotation_euler = (C(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()

bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -.17))
floor = link(bpy.context.object, studio)
floor.name = 'PREVIEW_floor_only'
mat = bpy.data.materials.new('PREVIEW_matte_charcoal')
mat.diffuse_color = (.045, .055, .07, 1)
mat.use_nodes = True
mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = (.045, .055, .07, 1)
mat.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value = .78
floor.data.materials.append(mat)
camera_data = bpy.data.cameras.new('PREVIEW_CAMERA')
camera = bpy.data.objects.new('PREVIEW_CAMERA', camera_data)
studio.objects.link(camera)
camera_data.type = 'ORTHO'
scene.camera = camera
lights = []
for name, pos, energy, color, size_ in [('key', (1.1, 2.0, -.6), 280, (1,.84,.64), 2.0), ('fill', (-1.2,.9,-.3), 170, (.66,.79,1), 1.8), ('strip', (.1,1.1,.7), 240, (1,.90,.74), .8)]:
    data = bpy.data.lights.new('PREVIEW_'+name, 'AREA')
    data.energy, data.color, data.size = energy, color, size_
    light = bpy.data.objects.new(data.name, data)
    studio.objects.link(light)
    light.location = C(pos)
    aim(light, (0, 0, -.10))
    lights.append((data, energy))
if scene.world is None:
    scene.world = bpy.data.worlds.new('PREVIEW_Nimbus_Studio_World')
scene.world.use_nodes = True
world_bg = scene.world.node_tree.nodes.get('Background')
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 24
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1280, 820
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'AgX'
views = [('front', (0,.23,-2.4), (0,-.01,.10), .40),
         ('three-quarter', (1.7,1.15,-1.25), (0,.01,-.11), 1.80),
         ('logo-close', (.18,.43,-.86), (0,.13,-.88), .14)]
renders = []
for night in [False, True]:
    mode = 'night' if night else 'day'
    world_bg.inputs['Color'].default_value = (.025,.04,.09,1) if night else (.28,.30,.34,1)
    world_bg.inputs['Strength'].default_value = .22 if night else .5
    for data, energy in lights:
        data.energy = energy * (.46 if night else 1)
    for view, position, target, ortho in views:
        if night and view == 'logo-close':
            continue
        camera.location = C(position)
        aim(camera, target)
        if view == 'logo-close':
            camera.rotation_euler = (camera.rotation_euler.to_quaternion()
                                     @ Quaternion((0, 0, 1), math.pi)).to_euler()
        camera_data.ortho_scale = ortho
        file = OUT / 'renders' / (view+'-'+mode+'.png')
        scene.render.filepath = str(file)
        print('NIMBUS_RENDER_START', view, mode, flush=True)
        bpy.ops.render.render(write_still=True)
        renders.append({'file': file.relative_to(ROOT).as_posix(), 'sha256': sha(file), 'view': view, 'mode': mode, 'engine': 'Cycles CPU', 'samples': scene.cycles.samples, 'scope': 'Actual exported-runtime geometry in isolated Blender studio, not game rendering or visual approval'})

source_file = OUT / 'nimbus-2000-editable.blend'
bpy.ops.wm.save_as_mainfile(filepath=str(source_file))
data = candidate.read_bytes()
length = struct.unpack_from('<I', data, 12)[0]
gltf = json.loads(data[20:20+length])
mesh_nodes = [n for n in gltf['nodes'] if n.get('mesh') is not None]
primitives = [p for m in gltf['meshes'] for p in m['primitives']]
triangles = sum(gltf['accessors'][p['indices']]['count']//3 for p in primitives)
protected_after = {name: sha(ROOT / name) for name in protected_before}
if protected_before != protected_after:
    raise RuntimeError('Protected legacy source changed')
game_vertices = [Vector((p.x, p.z, -p.y)) for obj in runtime.objects if obj.type == 'MESH' for vertex in obj.data.vertices for p in [obj.matrix_world @ vertex.co]]
game_bounds = {'min': [min(p[i] for p in game_vertices) for i in range(3)], 'max': [max(p[i] for p in game_vertices) for i in range(3)]}
report = {
    'revision': 'nimbus-2000-independent-05', 'createdAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'builder': (OUT / Path(__file__).name).relative_to(ROOT).as_posix(), 'builderSha256': sha(OUT / Path(__file__).name),
    'blenderVersion': bpy.app.version_string, 'authoringExecuted': True, 'rendered': True,
    'source': source_file.relative_to(ROOT).as_posix(), 'sourceSha256': sha(source_file),
    'runtime': candidate.relative_to(ROOT).as_posix(), 'runtimeSha256': sha(candidate), 'runtimeBytes': len(data),
    'reference': {'url': 'https://cinereplicas.com/products/harry-potter-nimbus-2000-broom-2019-edition', 'officialImage': '../references/official-full-size-product.jpg', 'officialImageSha256': sha(BASE / 'references/official-full-size-product.jpg'), 'publishedDimensionsMeters': [1.6,.17], 'visualReferenceActuallyInspected': True, 'photoIsReferenceOnlyNotAUsableTextureLicense': True},
    'legacyContract': {'root': 'BROOM_MODEL', 'negativeGameZIsForward': True, 'blenderMapping': 'x,-gameZ,gameY', 'directMeshParts': names, 'gripLayout': 'longitudinal-v2', 'gripsGame': {'left':[0,.035,-.34], 'right':[0,.035,-.50]}, 'oldUnusedFrontMarker': [0,.13,-1.4], 'oldFrontMarkerOutsideRealSizedBroom': True},
    'runtimeProperties': {'meshes': len(mesh_nodes), 'primitives': len(primitives), 'triangles': triangles, 'materials': len(gltf.get('materials',[])), 'images': len(gltf.get('images',[])), 'allNormalUv': all('NORMAL' in p['attributes'] and 'TEXCOORD_0' in p['attributes'] for p in primitives), 'onePrimitivePerMesh': all(len(m['primitives']) == 1 for m in gltf['meshes']), 'expectedBasePassDrawCalls': 3, 'drawCountExcludesShadowsAndReflections': True, 'sharedAtlasResolution': [size,size], 'gameBoundsMeters': game_bounds, 'actualDimensionsMeters': [game_bounds['max'][i]-game_bounds['min'][i] for i in range(3)]},
    'textures': [{'file': (OUT / 'textures' / (im.name + '.png')).relative_to(ROOT).as_posix(), 'sha256': sha(OUT / 'textures' / (im.name + '.png'))} for im in images],
    'actualTriangles': triangles, 'targetMaximumTriangles': 50000, 'budgetExceeded': triangles > 50000,
    'eligibility': False, 'eligibilityReason': 'Unreviewed candidate; native load, hand alignment and visual approval are pending even if it meets the target triangle budget.',
    'renders': renders, 'protectedBefore': protected_before, 'protectedAfter': protected_after,
    'limitations': ['Photo interpretation and custom lettering are an authored approximation awaiting actual review; no movie-accuracy approval.', 'Editable brass footrest hinge controls are retained in source; the three-mesh runtime exports the flight pose only, with no runtime folding animation.', 'The old front-handle marker atgameZ-1.4 is outside the real1.6m candidate; hand grips are preserved, integration requires deliberate review.', 'Three.js native load, in-game hand alignment and visual quality remain unverified; this candidate is not integrated.'],
    'visualApproved': False, 'nativeAccepted': False, 'integrated': False,
}
(OUT / 'manifest.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
if len(mesh_nodes) != 3 or len(primitives) != 3 or triangles > 50000:
    raise RuntimeError('Candidate exceeded three-mesh/50000triangle review budget; actual manifest preserved: '+str((len(mesh_nodes), len(primitives), triangles)))
print('NIMBUS_BUILD_COMPLETE', json.dumps(report['runtimeProperties']), flush=True)
