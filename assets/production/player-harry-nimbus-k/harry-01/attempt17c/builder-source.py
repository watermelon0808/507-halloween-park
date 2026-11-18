"""Author an isolated, editable Harry school-uniform candidate from the CC0 base.

Run Blender --background --factory-startup --disable-autoexec --threads 4
 --python output/harry17-builder-draft.py -- --attempt attempt17 --render --local-review
No game runtime, older builder, source blend, or other production master is edited.
"""
from pathlib import Path
from array import array
import argparse
import hashlib
import itertools
import importlib.util
import json
import math
import random
import struct
import sys
import traceback

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector, Quaternion
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[1]
if not (ROOT / 'src/avatar.js').is_file() or ROOT.name != 'halloween-park':
    raise RuntimeError('This isolated draft must remain in the workspace output directory')
SOURCE = ROOT / 'assets/production/player-harry-nimbus-k/third-party/blender-human-base-v1.4.1/extracted/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend'
FAMILY = ROOT / 'assets/production/player-harry-nimbus-k/harry-01'
parser = argparse.ArgumentParser()
parser.add_argument('--attempt', required=True)
parser.add_argument('--render', action='store_true')
parser.add_argument('--quick-preview', action='store_true')
parser.add_argument('--front-only', action='store_true')
parser.add_argument('--action-review', action='store_true')
parser.add_argument('--local-review', action='store_true')
parser.add_argument('--pose-review', action='store_true')
parser.add_argument('--grip-sweep', action='store_true')
ARGS = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
if not ARGS.attempt.replace('-', '').isalnum():
    raise ValueError('Simple unique attempt name required')
OUT = FAMILY / ARGS.attempt
if OUT.exists():
    raise FileExistsError(OUT)
if not bpy.app.background or bpy.context.preferences.filepaths.use_scripts_auto_execute:
    raise RuntimeError('An isolated background Blender with --disable-autoexec is required')
OUT.mkdir(parents=True)
(OUT / 'builder-source.py').write_text(Path(__file__).read_text(encoding='utf-8'), encoding='utf-8')
SHA = lambda path: hashlib.sha256(Path(path).read_bytes()).hexdigest()
SOURCE_SHA = SHA(SOURCE)
FOOT_PATCH_ORIGINAL = ROOT / 'output/harry-foot-patch-02.py'
if SHA(FOOT_PATCH_ORIGINAL) != '495f0957e41dfc7647a626c26b9a1ef1e1165ec12f5b839b61bed36cb3061a41':
    raise RuntimeError('Foot authoring patch changed; review the new source before use')
FOOT_PATCH_COPY = OUT / 'foot-patch-source.py'
FOOT_PATCH_COPY.write_text(FOOT_PATCH_ORIGINAL.read_text(encoding='utf-8'), encoding='utf-8')
foot_spec = importlib.util.spec_from_file_location('harry17_measured_foot_patch', FOOT_PATCH_COPY)
FOOT_PATCH = importlib.util.module_from_spec(foot_spec)
foot_spec.loader.exec_module(FOOT_PATCH)
RNG = random.Random(2001)
MESHES = []
MATERIALS = {}
BONES = {}
SEMANTICS = {}
BODY = None
RIG = None
ATLAS = {}
EYE_CLEARANCES = []
SURFACE_CHECKS = []
CLOTH_REPORT = {}
NIMBUS = None
NIMBUS_PARTS = []
NIMBUS_GRIPS = {}
CONTACT_REPORT = {}
GRIP_QUATERNIONS = {}
ROBE_DRIVERS = {}
BODY_CLOTH_WEIGHTS = {}
HAND_AUTHORED_FRAMES = {}
WRIST_FRAMES = {}
BODY_SURFACE = None
PRESERVED_GRIP_STRENGTH = {'L': .5671875, 'R': .5765625}
PRESERVED_HAND_ROWS = {}
PRESERVED_CONTACT_INDICES = {'L': [], 'R': []}
UNIFORM_LAYERS = {}
FOOT_FRAMES = {}
FOOT_REPORT = {}


def prepare_measured_foot_contract():
    """Fit final retained skin, never the pre-tailoring body used for clothing.

    The later preserve_attempt15_contract still requires all current body data
    coordinates to equal this existing final body; no new skin shrinking occurs.
    """
    global FOOT_FRAMES, FOOT_REPORT
    base = FAMILY / 'attempt16d3-poses'
    profile = json.loads((base / 'rig-profile.json').read_text(encoding='utf-8'))
    if 'preservedAttempt15' not in CLOTH_REPORT:
        raise RuntimeError('Measure feet only after the final retained BODY contract was verified')
    BODY.data.calc_loop_triangles()
    vertices = [list(v.co) for v in BODY.data.vertices]
    triangles = [tuple(t.vertices) for t in BODY.data.loop_triangles]
    FOOT_FRAMES, FOOT_REPORT = FOOT_PATCH.fit_final_body(vertices, triangles,
        floor_z=profile['restBoundsBlender']['min'][2])
    FOOT_REPORT['source'] = 'Actual current BODY after conceal once and strict preserve_attempt15_contract'
    FOOT_REPORT['prior16d3Reference'] = str((base / 'editable.blend').relative_to(ROOT))
    FOOT_REPORT['prior16d3ReferenceSha256'] = SHA(base / 'editable.blend')
    FOOT_REPORT['finalSkinGeometryVerifiedBeforeFit'] = True
    FOOT_REPORT['patchSha256'] = SHA(FOOT_PATCH_COPY)
    FOOT_REPORT['sourceFinalBodyCoordinatesSha256'] = hashlib.sha256(np.asarray(vertices, dtype='<f8').tobytes()).hexdigest()
    write_json('foot-authoring-frames.json', {'frames': FOOT_FRAMES, 'report': FOOT_REPORT})


def uniform_layer_tree(obj):
    """Actual applied garment shell, in the unchanged authoring/rest frame."""
    obj.data.calc_loop_triangles()
    return BVHTree.FromPolygons([v.co.copy() for v in obj.data.vertices],
        [tuple(t.vertices) for t in obj.data.loop_triangles], all_triangles=True)


def garment_depth(trees, x, z, front):
    origin = Vector((x, .6 if front else -.6, z))
    direction = Vector((0, -1 if front else 1, 0))
    values = []
    for tree in trees:
        hit, normal, face, distance = tree.ray_cast(origin, direction, 1.2)
        if hit is not None:
            values.append(hit.y)
    return (max(values) if front else min(values)) if values else None


def fit_garment_envelope(vertices, faces, sides, trees, ease, label):
    """Fit actual panel interiors as well as corners, without deleting any layer.

    For quads we check both possible tessellation diagonals; the actual exporter
    is free to choose either. The fixed targets are the already built inner
    shells, not separate body estimates. Only front/back cloth moves in Y.
    """
    initial = [p.copy() for p in vertices]
    for i, front in sides.items():
        target = garment_depth(trees, vertices[i].x, vertices[i].z, front)
        if target is not None:
            vertices[i].y = max(vertices[i].y, target + ease) if front else min(vertices[i].y, target - ease)
    triangles = []
    for face in faces:
        if not all(i in sides for i in face) or len({sides[i] for i in face}) != 1:
            continue
        front = sides[face[0]]
        triples = itertools.combinations(face, 3) if len(face) <= 4 else ((face[0], face[j], face[j + 1]) for j in range(1, len(face) - 1))
        triangles.extend((tuple(tri), front) for tri in triples)
    samples = [(1/3, 1/3, 1/3), (.5, .5, 0), (.5, 0, .5), (0, .5, .5),
               (.75, .25, 0), (.25, .75, 0), (.75, 0, .25), (.25, 0, .75), (0, .75, .25), (0, .25, .75)]
    unresolved = None
    for iteration in range(8):
        corrections = {}
        worst = 0
        for tri, front in triangles:
            for bary in samples:
                p = sum((vertices[i] * weight for i, weight in zip(tri, bary)), Vector())
                target = garment_depth(trees, p.x, p.z, front)
                if target is None:
                    continue
                deficit = target + ease - p.y if front else p.y - (target - ease)
                worst = max(worst, deficit)
                if deficit > .00005:
                    for i in tri:
                        corrections[i] = max(corrections.get(i, 0), deficit + .00005)
        unresolved = worst
        if not corrections:
            break
        for i, delta in corrections.items():
            vertices[i].y += delta if sides[i] else -delta
    if unresolved > .0003:
        raise RuntimeError('Unresolved garment interior clearance: ' + label + ' ' + str(unresolved))
    CLOTH_REPORT.setdefault('attempt17LayerFitting', {})[label] = {
        'innerShells': len(trees), 'requiredPreShellEaseMeters': ease,
        'fittedVertexCount': len(sides), 'triangleCandidatesIncludingBothQuadDiagonals': len(triangles),
        'samplesPerTriangle': len(samples), 'iterations': iteration + 1,
        'maximumResidualDeficitMeters': unresolved,
        'maximumClothOnlyDisplacementMeters': max(((p - old).length for p, old in zip(vertices, initial)), default=0),
        'bodyGeometryChanged': False, 'layerRemovedOrHidden': False}


def write_json(name, value):
    with (OUT / name).open('x', encoding='utf-8') as handle:
        json.dump(value, handle, indent=2)
        handle.write('\n')


def object_mesh(name, vertices, faces, material, uv=None):
    mesh = bpy.data.meshes.new(name + '_Mesh')
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    mesh.materials.append(material)
    for face in mesh.polygons:
        face.use_smooth = True
    if uv is not None:
        layer = mesh.uv_layers.new(name='UVMap')
        for face in mesh.polygons:
            for loop in face.loop_indices:
                layer.data[loop].uv = uv[mesh.loops[loop].vertex_index]
    MESHES.append(obj)
    return obj


def only(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def apply_modifier(obj, modifier):
    only(obj)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def solidify(obj, thickness=.0025, lining=None):
    if lining:
        obj.data.materials.append(lining)
    mod = obj.modifiers.new('Tailored thickness', 'SOLIDIFY')
    mod.thickness = thickness
    mod.offset = -1
    if lining:
        mod.material_offset = 1
        mod.material_offset_rim = 1
    apply_modifier(obj, mod)


def subdivide(obj, level=1):
    mod = obj.modifiers.new('Tailored surface refinement', 'SUBSURF')
    mod.levels = level
    mod.render_levels = level
    apply_modifier(obj, mod)


def weld_seam(obj):
    mesh = bmesh.new(); mesh.from_mesh(obj.data)
    bmesh.ops.remove_doubles(mesh, verts=list(mesh.verts), dist=1e-7)
    mesh.to_mesh(obj.data); mesh.free(); obj.data.update()


def check_radial_outward(obj):
    signed = []
    for face in obj.data.polygons:
        center = sum((obj.data.vertices[i].co for i in face.vertices), Vector()) / len(face.vertices)
        signed.append(face.normal.dot(Vector((center.x, center.y, 0))))
    if min(signed) < -1e-6:
        raise RuntimeError('Inward cloth surface before solidify: ' + obj.name)
    SURFACE_CHECKS.append({'mesh': obj.name, 'check': 'Outer pre-solidify normal dot XY radial > 0', 'minimumDot': min(signed), 'faces': len(signed)})


def atlas_uv(obj, tile, preserve=False):
    if not obj.data.uv_layers:
        only(obj)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=1.05, island_margin=.018)
        bpy.ops.object.mode_set(mode='OBJECT')
    if preserve and tile == 'skin':
        before = [tuple(loop.uv) for loop in obj.data.uv_layers.active.data]
        only(obj); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.pack_islands(udim_source='ACTIVE_UDIM', rotate=True, margin=.008)
        bpy.ops.object.mode_set(mode='OBJECT')
        after = [tuple(loop.uv) for loop in obj.data.uv_layers.active.data]
        if min(min(uv) for uv in after) < -1e-5 or max(max(uv) for uv in after) > 1 + 1e-5:
            raise RuntimeError('Packed body UV is not in the intended single tile')
        CLOTH_REPORT['bodyUV'] = {'originalBounds': [[min(uv[i] for uv in before) for i in range(2)], [max(uv[i] for uv in before) for i in range(2)]],
                                 'packedBounds': [[min(uv[i] for uv in after) for i in range(2)], [max(uv[i] for uv in after) for i in range(2)]],
                                 'method': 'Native UV island repack preserving island shapes from multi-UDIM source into one tile, then map into skin atlas rectangle; no source blend modified'}
    layer = obj.data.uv_layers.active
    for face in obj.data.polygons:
        material = obj.data.materials[face.material_index]
        selected = next((key for key, value in MATERIALS.items() if value == material and key in ATLAS), tile)
        x, y, width, height = ATLAS[selected]
        for index in face.loop_indices:
            u, v = layer.data[index].uv
            layer.data[index].uv = (x + width * (.015 + .97 * u), y + height * (.015 + .97 * v))


def make_atlas():
    global ATLAS
    ATLAS = {'skin': (0, 0, .5, .5), 'eye': (.5, 0, .25, .25), 'hair': (.75, 0, .25, .25),
             'shirt': (.5, .25, .25, .25), 'knit': (.75, .25, .25, .25), 'robe': (0, .5, .25, .25),
             'lining': (.25, .5, .25, .25), 'tie': (.5, .5, .25, .25), 'leather': (.75, .5, .25, .25),
             'metal': (0, .75, .25, .25)}
    size = 2048
    pixels = np.ones((size, size, 4), dtype=np.float32)
    normals = np.ones_like(pixels)
    normals[:, :, :3] = [.5, .5, 1]
    orm = np.ones_like(pixels)
    rng = np.random.default_rng(2001)
    colors = {'skin': (.67, .43, .315), 'eye': (.89, .9, .86), 'hair': (.006, .004, .003),
              'shirt': (.82, .81, .75), 'knit': (.065, .067, .073), 'robe': (.004, .006, .010),
              'lining': (.20, .016, .027), 'tie': (.32, .017, .028), 'leather': (.019, .014, .011),
              'metal': (.025, .021, .018)}
    roughness = {'skin': .56, 'eye': .32, 'hair': .74, 'shirt': .83, 'knit': .88, 'robe': .9,
                 'lining': .57, 'tie': .55, 'leather': .38, 'metal': .28}
    for key, (x, y, width, height) in ATLAS.items():
        xa, ya, w, h = int(x * size), int(y * size), int(width * size), int(height * size)
        yy, xx = np.mgrid[0:h, 0:w]
        u, v = xx / max(1, w - 1), yy / max(1, h - 1)
        noise = rng.normal(0, .013 if key == 'skin' else .025, (h, w))
        weave = np.sin(xx * 1.6) * np.sin(yy * 1.6) * .018
        if key == 'knit':
            weave += np.sin((u * 100 + np.sin(v * 180) * .15) * math.pi) * .045
        color = np.asarray(colors[key])[None, None, :] * (1 + noise[:, :, None] + weave[:, :, None])
        if key == 'tie':
            stripe = np.mod(v * 7 + u * .65, 1)
            gold = (stripe > .68) & (stripe < .79)
            fine = (stripe > .835) & (stripe < .86)
            color[gold | fine] = [.64, .37, .065]
        if key == 'eye':
            radius = np.sqrt((u - .5) ** 2 + (v - .5) ** 2)
            angle = np.arctan2(v - .5, u - .5)
            spokes = .5 + .5 * np.sin(angle * 97 + np.sin(radius * 120) * 2)
            iris = radius < .46
            color[iris] = np.stack([.11 + .10 * spokes, .16 + .12 * spokes, .20 + .14 * spokes], -1)[iris]
            color[(radius > .415) & iris] *= .35
            color[radius < .17] = [.001, .002, .002]
        pixels[ya:ya + h, xa:xa + w, :3] = np.clip(color, 0, 1)
        orm[ya:ya + h, xa:xa + w, :3] = np.stack([np.ones((h, w)), np.clip(roughness[key] + noise * .5, .05, 1), np.full((h, w), .7 if key == 'metal' else 0)], -1)
        normals[ya:ya + h, xa:xa + w, 0] += weave * .6
        normals[ya:ya + h, xa:xa + w, 1] += noise * .28
    images = {}
    for key, data in [('basecolor', pixels), ('normal', normals), ('orm', orm)]:
        image = bpy.data.images.new('Harry_2048_' + key, width=size, height=size, alpha=True)
        image.colorspace_settings.name = 'sRGB' if key == 'basecolor' else 'Non-Color'
        image.pixels.foreach_set(data.ravel())
        image.filepath_raw = str(OUT / ('harry-atlas-' + key + '-2048.png'))
        image.file_format = 'PNG'
        image.save()
        image.pack()
        images[key] = image
    for key in ATLAS:
        material = bpy.data.materials.new('Harry_' + key.title())
        material.use_nodes = True
        material.diffuse_color = (*colors[key], 1)
        nodes, links = material.node_tree.nodes, material.node_tree.links
        shader = nodes.get('Principled BSDF')
        texture = nodes.new('ShaderNodeTexImage'); texture.image = images['basecolor']
        links.new(texture.outputs['Color'], shader.inputs['Base Color'])
        packed = nodes.new('ShaderNodeTexImage'); packed.image = images['orm']
        split = nodes.new('ShaderNodeSeparateColor'); links.new(packed.outputs['Color'], split.inputs['Color'])
        links.new(split.outputs['Green'], shader.inputs['Roughness'])
        links.new(split.outputs['Blue'], shader.inputs['Metallic'])
        normal = nodes.new('ShaderNodeTexImage'); normal.image = images['normal']
        normal_map = nodes.new('ShaderNodeNormalMap'); normal_map.inputs['Strength'].default_value = .28
        links.new(normal.outputs['Color'], normal_map.inputs['Color']); links.new(normal_map.outputs['Normal'], shader.inputs['Normal'])
        if key == 'skin':
            shader.inputs['Subsurface Weight'].default_value = .13
            shader.inputs['Subsurface Radius'].default_value = (1, .45, .23)
            color = nodes.new('ShaderNodeVertexColor'); color.layer_name = 'SkinTint'
            multiply = nodes.new('ShaderNodeMixRGB'); multiply.blend_type = 'MULTIPLY'; multiply.inputs[0].default_value = 1
            links.new(texture.outputs['Color'], multiply.inputs[1]); links.new(color.outputs['Color'], multiply.inputs[2]); links.new(multiply.outputs[0], shader.inputs['Base Color'])
        if key in ['shirt', 'knit', 'robe', 'lining']:
            shader.inputs['Sheen Weight'].default_value = .2 if key == 'lining' else .12
        if key == 'hair':
            shader.inputs['Specular IOR Level'].default_value = .20
            anisotropy = shader.inputs.get('Anisotropic') or shader.inputs.get('Anisotropic IOR Level')
            if anisotropy is not None:
                anisotropy.default_value = .3
        if key == 'eye':
            shader.inputs['Specular IOR Level'].default_value = .18
        MATERIALS[key] = material
    lens = bpy.data.materials.new('Harry_Clear_Spectacle_Lens'); lens.use_nodes = True
    shader = lens.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (.94, .97, 1, 1)
    shader.inputs['Roughness'].default_value = .045
    shader.inputs['Transmission Weight'].default_value = 1
    shader.inputs['IOR'].default_value = 1.46
    shader.inputs['Alpha'].default_value = .12
    MATERIALS['lens'] = lens
    sclera = bpy.data.materials.new('Harry_Pure_Warm_White_Sclera'); sclera.use_nodes = True
    shader = sclera.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (.76, .79, .75, 1)
    shader.inputs['Roughness'].default_value = .3
    shader.inputs['Specular IOR Level'].default_value = .24
    shader.inputs['Subsurface Weight'].default_value = .035
    MATERIALS['sclera'] = sclera
    stitch = bpy.data.materials.new('Harry_Subdued_Gold_Embroidery'); stitch.use_nodes = True
    shader = stitch.node_tree.nodes.get('Principled BSDF'); shader.inputs['Base Color'].default_value = (.42, .22, .035, 1)
    shader.inputs['Roughness'].default_value = .63; shader.inputs['Metallic'].default_value = .12
    MATERIALS['embroidery'] = stitch


def append_and_shape():
    global BODY
    names = ['GEO-body_male_realistic', 'GEO-body_male_realistic.eye.L', 'GEO-body_male_realistic.eye.R']
    with bpy.data.libraries.load(str(SOURCE), link=False) as (available, requested):
        if not set(names).issubset(available.objects):
            raise RuntimeError('Approved exact CC0 base names missing')
        requested.objects = names
    appended = requested.objects
    for obj in appended:
        bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    BODY = appended[0]
    body_inverse = BODY.matrix_world.inverted()
    object_to_body = {obj.name: body_inverse @ obj.matrix_world for obj in appended}
    original = [v.co.copy() for v in BODY.data.vertices]
    foot = min(v.z for v in original)
    scale = 1.57 / (max(v.z for v in original) - foot)

    def youth(point):
        x, y, z = point
        head = max(0, min(1, (z - 1.39) / .08))
        jaw = math.exp(-((z - 1.475) / .055) ** 2)
        width = (.88 * (1 - head) + 1.025 * head) * (1 - .015 * jaw * head)
        x *= width
        if y < -.06 and head:
            nose = math.exp(-(x / .027) ** 2 - ((z - 1.565) / .035) ** 2)
            y += .014 * nose
            y -= .005 * math.exp(-((abs(x) - .045) / .025) ** 2 - ((z - 1.54) / .04) ** 2)
            mouth = math.exp(-((z - 1.49) / .014) ** 2) * math.exp(-(x / .038) ** 6)
            z += .004 * (abs(x) / .035) ** 2 * mouth
        if 1.39 < z < 1.573:
            z += (1.573 - z) * .14 * min(1, (z - 1.39) / .06)
        y *= .94 if not head else .99
        return Vector((-x * scale, -y * scale, (z - foot) * scale))

    for obj in appended:
        transform = object_to_body[obj.name]
        positions = [youth(transform @ vertex.co) for vertex in obj.data.vertices]
        obj.parent = None; obj.matrix_parent_inverse = Matrix.Identity(4); obj.matrix_world = Matrix.Identity(4)
        obj.name = 'Harry_Continuous_Body' if obj == BODY else 'Harry_Official_Eye_' + obj.name.rsplit('.', 1)[-1]
        for vertex, position in zip(obj.data.vertices, positions):
            vertex.co = position
        obj.data.update()
        obj.data.materials.clear(); obj.data.materials.append(MATERIALS['skin' if obj == BODY else 'sclera'])
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
        for mod in obj.modifiers:
            if mod.type == 'MULTIRES':
                mod.levels = 0; mod.render_levels = 0; mod.show_render = False; mod.show_viewport = False
        MESHES.append(obj)
        atlas_uv(obj, 'skin' if obj == BODY else 'eye', preserve=True)
        if obj != BODY:
            x, y, width, height = ATLAS['eye']
            for loop in obj.data.uv_layers.active.data:
                loop.uv = (x + .98 * width, y + .98 * height)
    tint = BODY.data.color_attributes.new(name='SkinTint', type='FLOAT_COLOR', domain='CORNER')
    for polygon in BODY.data.polygons:
        for loop in polygon.loop_indices:
            p = BODY.data.vertices[BODY.data.loops[loop].vertex_index].co
            blush = math.exp(-((abs(p.x) - .043) / .025) ** 2 - ((p.z - 1.438) / .032) ** 2) * max(0, min(1, p.y / .09))
            lip = math.exp(-((p.z - 1.402) / .006) ** 2) * math.exp(-(p.x / .029) ** 6) * max(0, min(1, p.y / .11))
            tint.data[loop].color = (1, 1 - .09 * blush - .10 * lip, 1 - .07 * blush - .09 * lip, 1)
    # Actual transformed source geometry, not package-origin/parent assumptions.
    eye_centers = [sum((v.co for v in obj.data.vertices), Vector()) / len(obj.data.vertices) for obj in appended[1:]]
    points = np.array([v.co[:] for v in BODY.data.vertices])
    slices = []
    for z in np.arange(.1, 1.6, .1):
        selected = points[np.abs(points[:, 2] - z) < .015]
        if len(selected):
            slices.append({'z': float(z), 'vertices': len(selected), 'min': selected.min(axis=0).tolist(), 'max': selected.max(axis=0).tolist()})
    write_json('source-rebase-and-slices.json', {'sourceSha256': SOURCE_SHA, 'bodySpaceTransformsBeforeRebase': {key: [list(row) for row in matrix] for key, matrix in object_to_body.items()}, 'eyeCentersBlender': [list(p) for p in eye_centers], 'slices': slices})
    return eye_centers


def curve_mesh(name, points, radius, material, cyclic=False, resolution=3):
    curve = bpy.data.curves.new(name, 'CURVE'); curve.dimensions = '3D'; curve.resolution_u = 8
    curve.bevel_depth = radius; curve.bevel_resolution = resolution
    spline = curve.splines.new('BEZIER'); spline.bezier_points.add(len(points) - 1)
    for point, position in zip(spline.bezier_points, points):
        point.co = position; point.handle_left_type = point.handle_right_type = 'AUTO'
    spline.use_cyclic_u = cyclic
    obj = bpy.data.objects.new(name, curve); bpy.context.scene.collection.objects.link(obj)
    curve.materials.append(material)
    only(obj); bpy.ops.object.convert(target='MESH')
    MESHES.append(obj)
    return obj


def ellipsoid(name, center, scale, material, segments=32, rings=20):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, location=center)
    obj = bpy.context.object; obj.name = name
    for vertex in obj.data.vertices:
        vertex.co.x *= scale[0]; vertex.co.y *= scale[1]; vertex.co.z *= scale[2]
    obj.data.materials.append(material)
    for face in obj.data.polygons:
        face.use_smooth = True
    MESHES.append(obj)
    return obj


def eye_details(centers):
    globes = [obj for obj in MESHES if obj.name.startswith('Harry_Official_Eye_')]
    for i, (center, globe) in enumerate(zip(centers, globes)):
        eye_points = [v.co.copy() for v in globe.data.vertices]
        bvh = BVHTree.FromPolygons(eye_points, [list(p.vertices) for p in globe.data.polygons], all_triangles=False)
        radius_x = (max(p.x for p in eye_points) - min(p.x for p in eye_points)) / 2
        vertices, faces, uv = [], [], []
        clearances, normal_clearances = [], []
        for ring in range(9):
            radial = ring / 8
            for j in range(48):
                angle = j * 2 * math.pi / 48
                r = radius_x * .52 * radial
                x, z = center.x + math.cos(angle) * r, center.z + math.sin(angle) * r
                hit, normal, face_index, distance = bvh.ray_cast(Vector((x, center.y + .05, z)), Vector((0, -1, 0)), .1)
                if hit is None:
                    raise RuntimeError('Actual eye surface ray missed for iris vertex')
                point = hit + Vector((0, .00015, 0))
                vertices.append(point)
                nearest, surface_normal, _, _ = bvh.find_nearest(point)
                normal_gap = (point - nearest).dot(surface_normal)
                if normal_gap <= 0:
                    raise RuntimeError('Iris vertex is inside actual official eye surface')
                clearances.append(point.y - hit.y); normal_clearances.append(normal_gap)
                uv.append((.5 + math.cos(angle) * radial * .5, .5 + math.sin(angle) * radial * .5))
        for ring in range(8):
            for j in range(48):
                a = ring * 48 + j; b = ring * 48 + (j + 1) % 48
                faces.append((a, b, b + 48, a + 48))
        iris = object_mesh('Harry_Iris_' + str(i), vertices, faces, MATERIALS['eye'], uv)
        weld_seam(iris)
        atlas_uv(iris, 'eye')
        EYE_CLEARANCES.append({'globe': globe.name, 'iris': iris.name, 'vertices': len(iris.data.vertices), 'projectionSamples': len(vertices), 'projection': 'Author +Y front ray against actual rebased globe mesh BVH', 'minimumYSurfaceGap': min(clearances), 'maximumYSurfaceGap': max(clearances), 'minimumSignedNormalGap': min(normal_clearances), 'pupilAxisBlender': [0, 1, 0], 'scleraUsesIrisTexture': False})


def fit_landmarks():
    points = np.array([v.co[:] for v in BODY.data.vertices])
    span = max(abs(points[:, 0]))
    data = {}
    for side, sign in [('L', -1), ('R', 1)]:
        def arm_at(fraction, shoulder=False):
            x = sign * span * fraction
            selected = points[(np.abs(points[:, 0] - x) < .008) & (points[:, 2] > (.98 if shoulder else .65))]
            if len(selected) < 3:
                raise RuntimeError('Actual arm cross-section not found at ' + str(x))
            z = selected[:, 2].max() - .037 if shoulder else np.median(selected[:, 2])
            return Vector((x, float(np.median(selected[:, 1])), float(z)))
        shoulder = arm_at(.36, True); elbow = arm_at(.64); wrist = arm_at(.84); palm = arm_at(.94)
        axis = (palm - wrist).normalized()
        offsets = points - np.asarray(wrist)
        along = offsets @ np.asarray(axis)
        radial = offsets - along[:, None] * np.asarray(axis)[None, :]
        chosen = (points[:, 0] * sign > abs(wrist.x) - .018) & (along > .012) & (along < .18) & (np.linalg.norm(radial, axis=1) < .075)
        hand_points, hand_along, residual = points[chosen], along[chosen], radial[chosen]
        values, vectors = np.linalg.eigh(np.cov(residual.T))
        spread = Vector(vectors[:, np.argmax(values)]); spread -= axis * spread.dot(axis); spread.normalize()
        if spread.y < 0:
            spread.negate()
        palm_normal = axis.cross(spread).normalized()
        if palm_normal.dot(Vector((-sign, 0, 0))) < 0:
            palm_normal.negate()
        length = float(np.quantile(hand_along, .985))
        base_at = length * .45
        across = (hand_points - np.asarray(wrist)) @ np.asarray(spread)
        finger_mask = hand_along > length * .56
        tip_across = across[finger_mask]
        centers = np.quantile(tip_across, [.13, .38, .63, .87])
        for iteration in range(12):
            labels = np.argmin(np.abs(tip_across[:, None] - centers[None, :]), axis=1)
            centers = np.array([tip_across[labels == i].mean() if np.any(labels == i) else centers[i] for i in range(4)])
        centers = np.sort(centers)[::-1]
        fingers = {}
        for digit, center in zip(['Index', 'Middle', 'Ring', 'Little'], centers):
            distances = np.abs(across - center)
            band = max(.004, min(abs(center - other) for other in centers if other != center) * .43)
            selected_finger = (distances < band) & (hand_along > base_at - .008)
            rows_finger = hand_points[selected_finger]; t_finger = hand_along[selected_finger]
            if len(rows_finger) < 6:
                raise RuntimeError('Insufficient actual finger samples: ' + digit + side)
            tip = Vector(rows_finger[t_finger >= np.quantile(t_finger, .90)].mean(axis=0))
            near_base = selected_finger & (np.abs(hand_along - base_at) < .010)
            base = Vector(hand_points[near_base].mean(axis=0)) if np.sum(near_base) >= 3 else wrist + axis * base_at + spread * float(center)
            fingers[digit] = {'base': list(base), 'tip': list(tip), 'length': (tip - base).length, 'sourceSamples': int(np.sum(selected_finger))}
        thumb_mask = (across > centers[0] + .010) & (hand_along < length * .82)
        thumb_points = hand_points[thumb_mask]
        if len(thumb_points) < 5:
            raise RuntimeError('Actual thumb samples missing: ' + side)
        distances = np.linalg.norm(thumb_points - np.asarray(wrist), axis=1)
        thumb_tip = Vector(thumb_points[distances >= np.quantile(distances, .9)].mean(axis=0))
        thumb_base = wrist + axis * .020 + spread * float(centers[0] + .010)
        fingers['Thumb'] = {'base': list(thumb_base), 'tip': list(thumb_tip), 'length': (thumb_tip - thumb_base).length, 'sourceSamples': len(thumb_points)}
        HAND_AUTHORED_FRAMES[side] = {'axis': axis.copy(), 'palmNormal': palm_normal.copy()}
        feet = points[(points[:, 2] < .10) & (points[:, 0] * sign > 0)]
        foot_x = float(np.median(feet[:, 0]))
        data[side] = {'shoulder': shoulder, 'elbow': elbow, 'wrist': wrist, 'palm': palm, 'handAxis': axis, 'fingerSpread': spread, 'footX': foot_x,
                      'handMetacarpalLength': base_at, 'fingerProfiles': fingers,
                      'actualHandPlane': {'samples': len(hand_points), 'perpendicularCovarianceEigenvalues': values.tolist(), 'widthAxis': list(spread), 'palmNormalInward': list(palm_normal), 'wristToTipExtent': length}}
    return data


def patch(name, predicate, material, tile, offset=.006, subdivision=0):
    selected = [p for p in BODY.data.polygons if predicate(sum((BODY.data.vertices[i].co for i in p.vertices), Vector()) / len(p.vertices))]
    indices = sorted({i for p in selected for i in p.vertices}); remap = {old: i for i, old in enumerate(indices)}
    vertices = [BODY.data.vertices[i].co + BODY.data.vertices[i].normal * offset for i in indices]
    obj = object_mesh(name, vertices, [tuple(remap[i] for i in p.vertices) for p in selected], material)
    if subdivision:
        subdivide(obj, subdivision)
    solidify(obj, .002)
    atlas_uv(obj, tile)
    return obj


def tube(name, centers, radii, material, tile, sectors=32, sides=1):
    vertices, faces, uv = [], [], []
    for i, (center, radius) in enumerate(zip(centers, radii)):
        direction = (centers[min(i + 1, len(centers) - 1)] - centers[max(0, i - 1)]).normalized()
        side = direction.cross(Vector((0, 1, 0))).normalized(); normal = side.cross(direction).normalized()
        for j in range(sectors):
            angle = j * 2 * math.pi / sectors
            p = center + side * math.cos(angle) * radius + normal * math.sin(angle) * radius
            vertices.append(p); uv.append((j / sectors, i / (len(centers) - 1)))
    for i in range(len(centers) - 1):
        for j in range(sectors):
            a = i * sectors + j; b = i * sectors + (j + 1) % sectors
            faces.append((a, a + sectors, b + sectors, b))
    obj = object_mesh(name, vertices, faces, material, uv)
    if sides:
        solidify(obj, .003, MATERIALS['lining'] if tile == 'robe' else None)
    atlas_uv(obj, tile)
    return obj


def smooth01(value):
    value = max(0, min(1, value))
    return value * value * (3 - 2 * value)


def mix_weights(first, second, weight):
    result = {key: value * (1 - weight) for key, value in first.items()}
    for key, value in second.items():
        result[key] = result.get(key, 0) + value * weight
    return result


def torso_weights(point):
    if point.z < 1.01:
        t = smooth01((point.z - .83) / .18)
        return {'HARRY_Pelvis': 1 - t, 'HARRY_Spine': t}
    t = smooth01((point.z - 1.01) / .15)
    return {'HARRY_Spine': 1 - t, 'HARRY_Chest': t}


def arm_weights(point, data, side):
    s, e, w = data['shoulder'], data['elbow'], data['wrist']
    lengths = [(e - s).length, (w - e).length]
    distances = []
    for index, (a, b) in enumerate([(s, e), (e, w)]):
        t = max(0, min(1, (point - a).dot(b - a) / (b - a).length_squared))
        distances.append(((point - a.lerp(b, t)).length, index, t))
    _, index, t = min(distances)
    along = t * lengths[index] + (lengths[0] if index else 0)
    bend = smooth01((along - lengths[0] + .065) / .13)
    return {'HARRY_UpperArm.' + side: 1 - bend, 'HARRY_Forearm.' + side: bend}


def skirt_weights(point):
    left = smooth01((point.x + .035) / .07)
    front = smooth01((point.y + .045) / .09)
    helpers = {'HARRY_RobeFront.L': front * (1 - left), 'HARRY_RobeFront.R': front * left,
               'HARRY_RobeBack.L': (1 - front) * (1 - left), 'HARRY_RobeBack.R': (1 - front) * left}
    return mix_weights({'HARRY_Pelvis': 1}, helpers, smooth01((.84 - point.z) / .23))


def assign_weights(obj, rows):
    groups = {}
    for index, row in enumerate(rows):
        chosen = sorted(((name, value) for name, value in row.items() if value > 1e-8), key=lambda item: item[1], reverse=True)[:4]
        total = sum(value for _, value in chosen)
        for name, value in chosen:
            group = groups.setdefault(name, None)
            if group is None:
                group = groups[name] = obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name)
            group.add([index], value / total, 'REPLACE')


def skin_section(origin, axis, u, station, max_radius):
    """Actual mesh/plane intersections, followed by surface rays; no guessed wrist radius."""
    v = axis.cross(u).normalized()
    plane = origin + axis * station
    points = []
    for edge in BODY.data.edges:
        a, b = (BODY.data.vertices[index].co for index in edge.vertices)
        da, db = (a - plane).dot(axis), (b - plane).dot(axis)
        if da * db > 0 or abs(da - db) < 1e-10:
            continue
        point = a.lerp(b, da / (da - db))
        radial = point - plane
        if radial.length < max_radius:
            points.append((radial.dot(u), radial.dot(v)))
    if len(points) < 6:
        raise RuntimeError('Insufficient actual skin section at ' + str(station))
    center = plane + u * ((min(p[0] for p in points) + max(p[0] for p in points)) / 2)
    center += v * ((min(p[1] for p in points) + max(p[1] for p in points)) / 2)
    return {'center': center, 'axis': axis, 'u': u, 'v': v, 'samples': len(points), 'station': station, 'limit': max_radius}


def section_point(section, angle, ease):
    direction = section['u'] * math.cos(angle) + section['v'] * math.sin(angle)
    hit, normal, face, distance = BODY_SURFACE.ray_cast(section['center'], direction, section['limit'])
    if hit is None or distance < .002:
        raise RuntimeError('Actual skin ray failed; refusing a guessed cuff/neck envelope')
    return hit + direction * ease


def prepare_wrist_frames(landmarks):
    global BODY_SURFACE
    BODY_SURFACE = BVHTree.FromPolygons([v.co.copy() for v in BODY.data.vertices],
                                      [list(face.vertices) for face in BODY.data.polygons], all_triangles=False)
    for side, data in landmarks.items():
        axis = (data['wrist'] - data['elbow']).normalized()
        u = Vector((0, 1, 0)); u -= axis * u.dot(axis); u.normalize()
        WRIST_FRAMES[side] = {'origin': data['wrist'].copy(), 'axis': axis, 'u': u, 'v': axis.cross(u).normalized()}


def wrist_section(side, station):
    frame = WRIST_FRAMES[side]
    return skin_section(frame['origin'], frame['axis'], frame['u'], station, .10)


def sleeve_ring_check(side, station, section, loop, vertices, required_clearance, audit_only=False):
    angles = sorted(math.atan2((vertices[i] - section['center']).dot(section['v']),
                              (vertices[i] - section['center']).dot(section['u'])) for i in loop)
    gaps = [(angles[(i + 1) % len(angles)] - a) % math.tau for i, a in enumerate(angles)]
    measured, failures = [], []
    for a, b in zip(loop, loop[1:] + loop[:1]):
        for t in [0, .125, .25, .375, .5, .625, .75, .875, 1]:
            point = vertices[a].lerp(vertices[b], t)
            nearest, normal, face, distance = BODY_SURFACE.find_nearest(point)
            gap = (point - nearest).dot(normal)
            measured.append(gap)
            if gap < required_clearance:
                failures.append({'edge': [a, b], 'fraction': t, 'signedSkinGapMeters': gap, 'point': list(point)})
    result = {'side': side, 'station': station, 'vertices': len(loop), 'maxAngularGapRadians': max(gaps),
        'maxAngularGapDegrees': math.degrees(max(gaps)), 'minimumChordSkinGapMeters': min(measured),
        'requiredClearanceMeters': required_clearance, 'chordSamples': len(measured), 'failures': failures,
        'angularLimitIsSeamSamplingQualityGuard': True, 'physicalClearancePassed': not failures}
    if not audit_only:
        CLOTH_REPORT.setdefault('attempt16dRingChecks', []).append(result)
    if max(gaps) > math.pi / 4 or (failures and not audit_only):
        raise RuntimeError('Sleeve radial coverage/chord skin clearance failed: ' + json.dumps(result))
    return result


def fit_local_ring_clearance(side, station, section, loop, vertices, required_clearance):
    """Add local cloth ease along existing uniform rays, never shrink skin or relax the guard."""
    target = required_clearance + .0012
    total = {index: 0.0 for index in loop}; iterations = []
    for iteration in range(16):
        report = sleeve_ring_check(side, station, section, loop, vertices, target, audit_only=True)
        iterations.append({'iteration': iteration, 'minimumChordSkinGapMeters': report['minimumChordSkinGapMeters'],
                           'samplesBelowConstructionTarget': len(report['failures'])})
        if not report['failures']:
            break
        changes = {}
        for failure in report['failures']:
            point = Vector(failure['point']); nearest, normal, face, distance = BODY_SURFACE.find_nearest(point)
            radial = (point - section['center']).normalized()
            amount = min(.002, (target - failure['signedSkinGapMeters'] + .0001) / max(.25, normal.dot(radial)))
            for index in failure['edge']:
                changes[index] = max(changes.get(index, 0), amount)
        seeds = dict(changes)
        for j, index in enumerate(loop):
            if index in seeds:
                for adjacent in [loop[(j - 1) % len(loop)], loop[(j + 1) % len(loop)]]:
                    changes[adjacent] = max(changes.get(adjacent, 0), seeds[index] * .35)
        for index, amount in changes.items():
            total[index] += amount
            if total[index] > .012:
                raise RuntimeError('Local cloth ease exceeded12mm correction budget')
            vertices[index] += (vertices[index] - section['center']).normalized() * amount
    CLOTH_REPORT.setdefault('attempt16dLocalEase', []).append({'side': side, 'station': station,
        'originalRequiredClearanceMeters': required_clearance, 'constructionTargetMeters': target,
        'maximumAddedRadialEaseMeters': max(total.values()), 'verticesAdjusted': sum(value > 0 for value in total.values()),
        'iterations': iterations, 'constructionTargetReached': not report['failures'], 'skinMoved': False, 'anglesChanged': False})
    sleeve_ring_check(side, station, section, loop, vertices, required_clearance)


def subdivide_proximal_seam(loop, vertices, faces, rows, indices, section, side):
    """Split existing safe boundary chords without moving their physical surface."""
    limit = math.pi / 12
    original_count = len(loop); insertions = {}; output = []
    def angle(index):
        p = vertices[index] - section['center']
        return math.atan2(p.dot(section['v']), p.dot(section['u']))
    def split(a, b, depth=0):
        if (angle(b) - angle(a)) % math.tau <= limit + 1e-8:
            return []
        if depth >= 12:
            raise RuntimeError('Proximal seam angular subdivision did not converge')
        while len(indices) < len(vertices):
            indices.append(None)
        mid = len(vertices); vertices.append(vertices[a].lerp(vertices[b], .5))
        rows.append(mix_weights(rows[a], rows[b], .5)); indices.append(None)
        return split(a, mid, depth + 1) + [mid] + split(mid, b, depth + 1)
    for a, b in zip(loop, loop[1:] + loop[:1]):
        extra = split(a, b); insertions[(a, b)] = extra; output.extend([a, *extra])
    for k, face in enumerate(faces):
        expanded = []
        for a, b in zip(face, face[1:] + face[:1]):
            expanded.append(a)
            if (a, b) in insertions:
                expanded.extend(insertions[(a, b)])
            elif (b, a) in insertions:
                expanded.extend(reversed(insertions[(b, a)]))
        faces[k] = tuple(expanded)
    CLOTH_REPORT.setdefault('attempt16dProximalSeamSubdivision', {})[side] = {
        'originalVertices': original_count, 'subdividedVertices': len(output), 'targetMaximumAngleDegrees': 15,
        'existingBoundarySurfaceDisplacementMeters': 0,
        'purpose': 'Improve zipper seam sampling only. Original15.4mm safe proximal chords were not the distal window cause.'}
    return output


def clip_proximal_sleeves(vertices, faces, rows, source_indices, landmarks, cut=-.14):
    """Clip garment arm faces, not skin, to true axis planes before sewing new rings."""
    originals = [BODY.data.vertices[i].co.copy() for i in source_indices]
    for side in ['L', 'R']:
        frame = WRIST_FRAMES[side]; cache = {}; result = []
        for face in faces:
            original = sum((originals[i] for i in face), Vector()) / len(face)
            if original.x * (1 if side == 'R' else -1) <= .20:
                result.append(face); continue
            delta = original - frame['origin']; s = delta.dot(frame['axis'])
            if (delta - frame['axis'] * s).length > .095 or s < -.30:
                result.append(face); continue
            distances = {i: (vertices[i] - frame['origin']).dot(frame['axis']) - cut for i in face}
            polygon = []
            for a, b in zip(face, face[1:] + face[:1]):
                da, db = distances[a], distances[b]
                if da <= 1e-8:
                    polygon.append(a)
                if (da < -1e-8 and db > 1e-8) or (da > 1e-8 and db < -1e-8):
                    edge = tuple(sorted((a, b)))
                    if edge not in cache:
                        t = da / (da - db); cache[edge] = len(vertices)
                        vertices.append(vertices[a].lerp(vertices[b], t)); originals.append(originals[a].lerp(originals[b], t))
                        rows.append(mix_weights(rows[a], rows[b], t)); source_indices.append(None)
                    polygon.append(cache[edge])
            polygon = list(dict.fromkeys(polygon))
            if len(polygon) >= 3:
                result.append(tuple(polygon))
        faces = result
    used = sorted({i for face in faces for i in face}); remap = {old: i for i, old in enumerate(used)}
    return ([vertices[i] for i in used], [tuple(remap[i] for i in face) for face in faces],
            [rows[i] for i in used], [source_indices[i] for i in used])


def stitch_sleeve_loops(previous, current, before_angles, after_angles, vertices, faces, side):
    """Angle-ordered zipper joins unlike vertex counts without a circumferential fan chord."""
    frame = WRIST_FRAMES[side]; i = j = 0
    old = before_angles + [before_angles[0] + math.tau]
    new = after_angles + [after_angles[0] + math.tau]
    while i < len(previous) or j < len(current):
        next_old = old[i + 1] if i < len(previous) else math.inf
        next_new = new[j + 1] if j < len(current) else math.inf
        a, b = previous[i % len(previous)], current[j % len(current)]
        if abs(next_old - next_new) < 1e-7:
            face = (a, previous[(i + 1) % len(previous)], current[(j + 1) % len(current)], b); i += 1; j += 1
        elif next_old < next_new:
            face = (a, previous[(i + 1) % len(previous)], b); i += 1
        else:
            face = (a, current[(j + 1) % len(current)], b); j += 1
        a, b, c = (vertices[k] for k in face[:3]); normal = (b - a).cross(c - a)
        center = sum((vertices[k] for k in face), Vector()) / len(face)
        radial = center - frame['origin']; radial -= frame['axis'] * radial.dot(frame['axis'])
        if normal.length < 1e-10 or abs(normal.dot(radial)) < 1e-12:
            raise RuntimeError('Degenerate sleeve zipper face')
        faces.append(tuple(reversed(face)) if normal.dot(radial) < 0 else face)


def sleeve_face_clearance(side, vertices, faces, first_face, clearance=.0068):
    gaps, failures = [], []
    for index in range(first_face, len(faces)):
        face = faces[index]
        for k in range(1, len(face) - 1):
            a, b, c = (vertices[i] for i in [face[0], face[k], face[k + 1]])
            for point in [a, b, c, (a + b) / 2, (a + c) / 2, (b + c) / 2, (a + b + c) / 3]:
                nearest, normal, hit_face, distance = BODY_SURFACE.find_nearest(point)
                gap = (point - nearest).dot(normal); gaps.append(gap)
                if gap < clearance:
                    failures.append({'face': index, 'signedSkinGapMeters': gap, 'point': list(point)})
    report = {'side': side, 'faces': len(faces) - first_face, 'samples': len(gaps),
        'minimumSignedSkinGapMeters': min(gaps), 'requiredBeforeShellMeters': clearance, 'failures': failures,
        'limit': 'Finite actual skin BVH samples on zipper/ring triangles, not exact full triangle collision certification'}
    CLOTH_REPORT.setdefault('attempt16dSleeveFaceChecks', []).append(report)
    if failures:
        raise RuntimeError('New sleeve faces cross their required skin envelope: ' + json.dumps(report))


def anchor_robe_normals(bm, sleeve_ranges):
    bm.normal_update(); bm.faces.ensure_lookup_table()
    back = [f for f in bm.faces if .35 < f.calc_center_median().z < .70
            and abs(f.calc_center_median().x) < .16 and f.calc_center_median().y < -.04]
    if len(back) < 6:
        raise RuntimeError('No sufficient actual lower-back garment anchor')
    def radial_dot(face):
        center = face.calc_center_median()
        return face.normal.dot(Vector((center.x, center.y, 0)))
    before = sum(radial_dot(f) * f.calc_area() for f in back)
    flipped = before < 0
    if flipped:
        bmesh.ops.reverse_faces(bm, faces=list(bm.faces)); bm.normal_update()
    inward = [f.index for f in back if radial_dot(f) <= 0]
    sleeve_bad = []
    for side, start, stop in sleeve_ranges:
        frame = WRIST_FRAMES[side]
        for face in list(bm.faces)[start:stop]:
            radial = face.calc_center_median() - frame['origin']; radial -= frame['axis'] * radial.dot(frame['axis'])
            if face.normal.dot(radial) <= 0:
                sleeve_bad.append({'side': side, 'face': face.index, 'radialNormalDot': face.normal.dot(radial)})
    report = {'lowerBackAnchorFaces': len(back), 'beforeAreaWeightedRadialDot': before,
        'wholeConnectedSurfaceReversed': flipped, 'lowerBackInwardFaces': inward,
        'newSleeveInwardFaces': sleeve_bad, 'method': 'Anchor geometric outer orientation before solidify; material/UV roles are unchanged'}
    CLOTH_REPORT['attempt16dOuterOrientation'] = report
    if inward or sleeve_bad:
        raise RuntimeError('Anchored garment outer winding failed: ' + json.dumps(report))


def check_robe_layer_order(obj):
    trees = {}
    for role in ['robe', 'lining']:
        faces = [list(p.vertices) for p in obj.data.polygons if obj.data.materials[p.material_index] == MATERIALS[role]]
        trees[role] = BVHTree.FromPolygons([v.co.copy() for v in obj.data.vertices], faces, all_triangles=False)
    rows = []
    for z in [.45, .55, .65]:
        direction = Vector((0, -1, 0)); origin = Vector((0, 0, z)); values = {}
        for role, tree in trees.items():
            hit, normal, face, distance = tree.ray_cast(origin, direction, .4)
            if hit is None:
                raise RuntimeError('Actual garment material layer ray missed: ' + role)
            values[role] = {'distance': distance, 'normalDotDirection': normal.dot(direction)}
        margin = values['robe']['distance'] - values['lining']['distance']
        rows.append({'z': z, **values, 'blackFartherOutThanLiningMeters': margin,
            'passed': margin > .002 and values['robe']['normalDotDirection'] > .5 and values['lining']['normalDotDirection'] < -.5})
    CLOTH_REPORT['attempt16dBackPanelMaterialRays'] = rows
    if not all(row['passed'] for row in rows):
        raise RuntimeError('Solidify outer/lining layer contract failed: ' + json.dumps(rows))


def fitted_white_cuff(side):
    vertices, faces, rows = [], [], []
    sectors = 40
    stations = [-.032, -.020, -.008, .004]
    for station in stations:
        section = wrist_section(side, station)
        loop = []
        for j in range(sectors):
            loop.append(len(vertices))
            vertices.append(section_point(section, j / sectors * math.tau, .0045))
            rows.append({'HARRY_Forearm.' + side: 1})
        fit_local_ring_clearance(side, station, section, loop, vertices, .002)
    for ring in range(len(stations) - 1):
        for j in range(sectors):
            a, b = ring * sectors + j, ring * sectors + (j + 1) % sectors
            faces.append((a, b, b + sectors, a + sectors))
    obj = object_mesh('Harry_White_Cuff_' + side, vertices, faces, MATERIALS['shirt'])
    bm = bmesh.new(); bm.from_mesh(obj.data); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces)); bm.to_mesh(obj.data); bm.free()
    assign_weights(obj, rows); obj['preweighted'] = True
    solidify(obj, .0014); atlas_uv(obj, 'shirt')
    CLOTH_REPORT.setdefault('measuredWhiteCuffs', {})[side] = {'stations': stations, 'skinEaseMeters': .0045,
        'weight': 'Forearm only through cloth; hand skin and finger weights are not changed by the cuff',
        'axialOverlapWithRobeMeters': .020, 'sectors': sectors}


def folded_shirt_collar(neck_z):
    """A narrow split stand sewn to rolled leaves; the front remains open for the tie."""
    axis, u = Vector((0, 0, 1)), Vector((1, 0, 0))
    lower = skin_section(Vector((0, 0, neck_z)), axis, u, 0, .095)
    upper = skin_section(Vector((0, 0, neck_z)), axis, u, .011, .095)
    angles = [math.pi / 2 + .14 + j / 48 * (math.tau - .28) for j in range(49)]
    vertices = [section_point(section, angle, .0035) for section in [lower, upper] for angle in angles]
    count = len(angles)
    faces = [(j, j + 1, count + j + 1, count + j) for j in range(count - 1)]
    for sign in [-1, 1]:
        seam = [j for j, angle in enumerate(angles) if math.sin(angle) > .12 and math.cos(angle) * sign > 0]
        if len(seam) < 5:
            raise RuntimeError('Insufficient sewn collar leaf seam')
        previous = [count + j for j in seam]
        for fraction in [.42, 1]:
            current = []
            for j in seam:
                top = vertices[count + j]
                frontal = math.sin(angles[j]) ** 2
                outer = top + Vector((sign * (.006 + .012 * frontal), .005 + .012 * frontal, -.018 - .028 * frontal))
                point = top.lerp(outer, fraction)
                if fraction < 1:
                    point.y += .002; point.z += .002
                current.append(len(vertices)); vertices.append(point)
            for j in range(len(seam) - 1):
                faces.append((previous[j], previous[j + 1], current[j + 1], current[j]))
            previous = current
    obj = object_mesh('Harry_Folded_Collar_Sewn_Stand_And_Leaves', vertices, faces, MATERIALS['shirt'])
    bm = bmesh.new(); bm.from_mesh(obj.data); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces)); bm.to_mesh(obj.data); bm.free()
    solidify(obj, .0013); atlas_uv(obj, 'shirt'); obj['rigidBone'] = 'HARRY_Chest'
    CLOTH_REPORT['fittedCollar'] = {'neckBaseZ': neck_z, 'standHeightMeters': .011, 'skinEaseMeters': .0035,
        'frontSplitRadians': .28, 'leafSeamsShareStandVertices': True,
        'lowerSectionCenter': list(lower['center']), 'upperSectionCenter': list(upper['center']),
        'method': 'Actual centered neck plane/radial surface fit, split throat, connected rolled pointed leaves; no wide oval stand'}
    return lower


def cloth_front_depth(x, z, fallback, ease):
    hit, normal, face, distance = BODY_SURFACE.ray_cast(Vector((x, .35, z)), Vector((0, -1, 0)), .70)
    return hit.y + ease if hit is not None and normal.y > .1 else fallback


def upper_uniform_panels(landmarks, neck_z, neck_section, shirt=False):
    """Front/back patterns with side seams, actual armholes and sloping shoulder seams."""
    columns = sorted(set([-1, -.85, -.65, -.45, -.32, -.16, 0, .16, .32, .45, .65, .85, 1] + [i / 12 for i in range(-12, 13)]))
    levels = sorted(set([0, .12, .4, .65, .83, 1] + [i / 20 for i in range(21)]))
    shoulder_z = sum(d['shoulder'].z for d in landmarks.values()) / 2
    vertices, faces = [], []
    width, n = (.157 if shirt else .166), len(columns)
    for front in [True, False]:
        top = []
        for column in columns:
            inner = min(1, abs(column) / .32)
            angle = math.acos(math.copysign(inner, column))
            if not front:
                angle = -angle
            neck = section_point(neck_section, angle, .0035 if shirt else .009)
            if abs(column) <= .32:
                point = neck.copy()
                if shirt:
                    point.z = neck_z
                elif front:
                    point.y = neck.y * inner + .123 * (1 - inner)
                    point.z = neck_z - .009 - .105 * (1 - inner)
                else:
                    point.z = neck_z - .009 - .009 * (1 - inner)
            else:
                t = (abs(column) - .32) / .68
                end = Vector((math.copysign(width, column), .058 if front else -.055, shoulder_z + .026 + (0 if shirt else .003)))
                neck.z = neck_z - (0 if shirt else .009)
                point = neck.lerp(end, t)
            top.append(point)
        for t in levels:
            for j, column in enumerate(columns):
                lower = Vector((column * .142, (.112 if front else -.108) * math.sqrt(max(.08, 1 - (column / 1.08) ** 2)), .81))
                point = lower.lerp(top[j], t)
                point.y += (1 if front else -1) * .0015 * math.sin(j * 1.7 + t * 3) * math.sin(t * math.pi)
                if not (shirt and t == 1 and abs(column) <= .32):
                    origin = Vector((point.x, .35 if front else -.35, point.z))
                    direction = Vector((0, -1 if front else 1, 0))
                    hit, normal, face, distance = BODY_SURFACE.ray_cast(origin, direction, .70)
                    if hit is not None and normal.dot(-direction) > .1:
                        ease = .008 if shirt else .019
                        point.y = (max(point.y, hit.y + ease) if front else min(point.y, hit.y - ease))
                vertices.append(point)
        offset = 0 if front else n * len(levels)
        for row in range(len(levels) - 1):
            for j in range(n - 1):
                a = offset + row * n + j
                face = (a, a + n, a + n + 1, a + 1)
                faces.append(face if front else tuple(reversed(face)))
    back = n * len(levels)
    # Close lower side seams only; leave each upper side open as an armhole.
    for j in [0, n - 1]:
        for row in range(len(levels) - 2):
            if levels[row + 1] > .83:
                continue
            a, b = row * n + j, (row + 1) * n + j
            faces.append((a, b, back + b, back + a))
    top_row = (len(levels) - 1) * n
    for j in range(n - 1):
        if abs(columns[j]) >= .32 and abs(columns[j + 1]) >= .32 and columns[j] * columns[j + 1] > 0:
            a, b = top_row + j, top_row + j + 1
            faces.append((a, back + a, back + b, b))
    if not shirt:
        side_map = {i: i < back for i in range(len(vertices))}
        fit_garment_envelope(vertices, faces, side_map,
            [UNIFORM_LAYERS['shirt'], UNIFORM_LAYERS['tie']], .010, 'vest-over-complete-shirt-and-tie')
    obj = object_mesh('Harry_White_Shirt_Sewn_Panels' if shirt else 'Harry_Gray_V_Neck_Sewn_Panels', vertices, faces, MATERIALS['shirt' if shirt else 'knit'])
    bm = bmesh.new(); bm.from_mesh(obj.data); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces)); bm.to_mesh(obj.data); bm.free()
    solidify(obj, .0015 if shirt else .0026); atlas_uv(obj, 'shirt' if shirt else 'knit'); obj['weightPolicy'] = 'torso'
    UNIFORM_LAYERS['shirt' if shirt else 'vest'] = uniform_layer_tree(obj)
    if shirt:
        CLOTH_REPORT['shirtPattern'] = {'necklineSharesMeasuredCollarContour': True, 'skinEaseMeters': .008,
            'openArmholes': 2, 'slopingShoulderSeams': 2, 'standIsSeparateSewnPatternNotTallTorsoTube': True}
        CLOTH_REPORT['shirtPattern']['columns'] = len(columns)
        CLOTH_REPORT['shirtPattern']['axialRows'] = len(levels)
        return obj
    # This strip is cut directly from the actual front neckline and follows its weights.
    edge = [j for j, column in enumerate(columns) if abs(column) <= .32]
    for name, material, tile, low, high in [('Burgundy_Rib', MATERIALS['lining'], 'lining', 0, .009),
                                            ('Gold_Stitch', MATERIALS['embroidery'], None, .006, .0072)]:
        strip, quads = [], []
        for distance in [low, high]:
            for j in edge:
                point = vertices[top_row + j].copy()
                inward = (vertices[top_row - n + j] - point).normalized()
                strip.append(point + inward * distance + Vector((0, .0015, 0)))
        count = len(edge)
        for j in range(count - 1):
            quads.append((j, count + j, count + j + 1, j + 1))
        border = object_mesh('Harry_V_Neck_' + name, strip, quads, material)
        solidify(border, .0008)
        if tile is not None:
            atlas_uv(border, tile)
        border['weightPolicy'] = 'torso'
    CLOTH_REPORT['knitPattern'] = {'frontVDepthMeters': .105, 'backNeckDropMeters': .009,
        'sideSeamsEndFraction': levels[-2], 'openArmholes': 2, 'slopingShoulderSeams': 2,
        'borderSource': 'Actual front neckline vertices and lower-row inward direction, not an independent hanging curve'}
    return obj


def complete_school_tie(neck_z):
    """Keep the entire tie, with real longitudinal geometry beneath the knit."""
    tie_top = neck_z - .025
    vertices, faces, uv = [], [], []
    stations = [i / 26 * .223 for i in range(27)]
    for row, distance in enumerate(stations):
        width = .010 + .010 * min(1, distance / .19)
        if distance > .19:
            width *= max(.0005, (.223 - distance) / .033)
        for column in [-1, -.5, 0, .5, 1]:
            x = width * column
            z = tie_top - distance
            y = garment_depth([UNIFORM_LAYERS['shirt']], x, z, True)
            if y is None:
                raise RuntimeError('Full tie has no actual shirt underlay')
            # Soft convex fold, not a single self-triangulating 223mm n-gon.
            y += .0045 + .0015 * (1 - column * column) * math.sin(math.pi * distance / .223)
            vertices.append(Vector((x, y, z))); uv.append(((column + 1) / 2, 1 - distance / .223))
            if row and column != -1:
                b = len(vertices) - 1; a = b - 1
                faces.extend([(a - 5, a, b), (a - 5, b, b - 5)])
    fit_garment_envelope(vertices, faces, {i: True for i in range(len(vertices))},
        [UNIFORM_LAYERS['shirt']], .0045, 'full-length-segmented-tie-over-shirt')
    tie = object_mesh('Harry_Red_Gold_School_Tie', vertices, faces, MATERIALS['tie'], uv)
    # Face winding is explicitly +Y so thickness goes toward the shirt.
    bm = bmesh.new(); bm.from_mesh(tie.data); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if sum(face.normal.y * face.calc_area() for face in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
    bm.to_mesh(tie.data); bm.free()
    solidify(tie, .0018); atlas_uv(tie, 'tie')
    UNIFORM_LAYERS['tie'] = uniform_layer_tree(tie)
    knot_y = garment_depth([UNIFORM_LAYERS['shirt']], 0, tie_top + .006, True)
    if knot_y is None:
        raise RuntimeError('Tie knot has no actual shirt underlay')
    knot = ellipsoid('Harry_Tie_Knot', (0, knot_y + .014, tie_top + .006), (.013, .010, .016), MATERIALS['tie'], 20, 12)
    atlas_uv(knot, 'tie')
    CLOTH_REPORT['attempt17Tie'] = {'fullLengthMeters': .223, 'longitudinalRows': len(stations),
        'columns': 5, 'belowVGeometryRetained': True, 'singleNonplanarNgonRemoved': True,
        'underlay': 'Actual applied shirt shell plus 4.5mm front ease, before inward 1.8mm thickness',
        'rigidBone': 'HARRY_Chest'}
    return tie


def connected_robe(landmarks, collar_z):
    """One source-connected bodice/arm mesh and a sewn waist-to-hem extension."""
    mesh = BODY.data
    def arm_role(point):
        side = 'R' if point.x >= 0 else 'L'
        data = landmarks[side]
        if abs(point.x) < .106:
            return False
        axis = (data['wrist'] - data['elbow']).normalized()
        distances = []
        for a, b in [(data['shoulder'], data['elbow']), (data['elbow'], data['wrist'])]:
            t = max(0, min(1, (point - a).dot(b - a) / (b - a).length_squared))
            distances.append((point - a.lerp(b, t)).length)
        return min(distances) < .095 and (point - data['wrist']).dot(axis) < -.10 and point.z > .72
    def include(point):
        torso = .81 < point.z < collar_z + .006 and abs(point.x) < .20
        if not (torso or arm_role(point)):
            return False
        opening = .062 if point.z < 1.1 else .050
        return not (point.y > .015 and abs(point.x) < opening)
    selected = [face for face in mesh.polygons if include(sum((mesh.vertices[i].co for i in face.vertices), Vector()) / len(face.vertices))]
    indices = sorted({i for face in selected for i in face.vertices}); remap = {old: i for i, old in enumerate(indices)}
    vertices, rows = [], []
    for index in indices:
        original = mesh.vertices[index].co.copy(); point = original.copy()
        side = 'R' if point.x >= 0 else 'L'; data = landmarks[side]
        arm_blend = smooth01((abs(point.x) - .11) / .085)
        # Shoulder breadth persists until the actual lower neck. The previous
        # 1.25..1.32 taper collapsed the robe into the shoulder/shirt panels.
        center_y = CLOTH_REPORT['fittedCollar']['lowerSectionCenter'][1] * smooth01((point.z - 1.25) / .11)
        theta = math.atan2(point.x, point.y - center_y)
        neck = smooth01((point.z - 1.315) / .045)
        rx, ry = .19 * (1 - neck) + .082 * neck, .15 * (1 - neck) + .080 * neck
        torso = Vector((rx * math.sin(theta), center_y + ry * math.cos(theta), point.z))
        closest = []
        for a, b in [(data['shoulder'], data['elbow']), (data['elbow'], data['wrist'])]:
            t = max(0, min(1, (point - a).dot(b - a) / (b - a).length_squared)); center = a.lerp(b, t)
            closest.append(((point - center).length, center))
        radius, center = min(closest, key=lambda item: item[0])
        direction = (point - center).normalized()
        desired = .062 + .008 * smooth01((abs(point.x) - .22) / .10)
        sleeve = center + direction * max(desired, radius + .018)
        tailored = torso.lerp(sleeve, arm_blend)
        vertices.append(tailored)
        rows.append(mix_weights(torso_weights(original), arm_weights(original, data, side), arm_blend))
    faces = [tuple(remap[i] for i in face.vertices) for face in selected]
    vertices, faces, rows, indices = clip_proximal_sleeves(vertices, faces, rows, indices, landmarks)
    obj = object_mesh('Harry_Connected_Tailored_Robe', vertices, faces, MATERIALS['robe'])
    bm = bmesh.new(); bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    cuff_vertices = set()
    sleeve_ranges = []
    for side, data in landmarks.items():
        frame = WRIST_FRAMES[side]; axis = frame['axis']; wrist = frame['origin']
        def at_cut(vertex):
            point = vertex.co
            s = (point - wrist).dot(axis)
            radial = point - wrist - axis * s
            return abs(s + .14) < 2e-6 and radial.length < .14 and point.x * (1 if side == 'R' else -1) > .17
        edges = [edge for edge in bm.edges if edge.is_boundary and all(at_cut(v) for v in edge.verts)]
        adjacency = {}
        for edge in edges:
            a, b = (v.index for v in edge.verts)
            adjacency.setdefault(a, []).append(b); adjacency.setdefault(b, []).append(a)
        if len(adjacency) < 8 or any(len(neighbors) != 2 for neighbors in adjacency.values()):
            raise RuntimeError('Proximal sleeve must have one closed, unbranched seam: ' + side)
        loop = [min(adjacency)]
        while len(loop) < len(adjacency):
            following = [i for i in adjacency[loop[-1]] if i not in loop]
            if not following:
                raise RuntimeError('Sleeve boundary contains separate loops: ' + side)
            loop.append(following[0])
        if loop[0] not in adjacency[loop[-1]]:
            raise RuntimeError('Sleeve seam did not close: ' + side)
        proximal_section = wrist_section(side, -.14)
        def loop_angles(loop):
            return [math.atan2((vertices[index] - proximal_section['center']).dot(frame['v']),
                               (vertices[index] - proximal_section['center']).dot(frame['u'])) for index in loop]
        angles = loop_angles(loop)
        steps = [math.atan2(math.sin(angles[(i + 1) % len(loop)] - angle), math.cos(angles[(i + 1) % len(loop)] - angle)) for i, angle in enumerate(angles)]
        if abs(abs(sum(steps)) - math.tau) > .01 or any(step * sum(steps) <= 0 for step in steps):
            raise RuntimeError('Sleeve seam is not an ordered radial contour: ' + side)
        if sum(steps) < 0:
            loop.reverse(); angles = loop_angles(loop)
        loop = subdivide_proximal_seam(loop, vertices, faces, rows, indices, proximal_section, side)
        angles = loop_angles(loop)
        unwrapped = [angles[0]]
        for angle in angles[1:]:
            unwrapped.append(unwrapped[-1] + (angle - unwrapped[-1]) % math.tau)
        sleeve_ring_check(side, -.14, proximal_section, loop, vertices, .0068)
        start = -.14
        stations = [-.128, -.090, -.060, -.035, -.020, -.012]
        previous = loop
        previous_angles = unwrapped
        uniform_angles = [angles[0] + j / 64 * math.tau for j in range(64)]
        first_sleeve_face = len(faces)
        measurements = []
        for station in stations:
            section = wrist_section(side, station)
            ease = .016 + .008 * smooth01((-station - .012) / .085)
            current = []
            for angle in uniform_angles:
                point = section_point(section, angle, ease)
                current.append(len(vertices)); vertices.append(point); rows.append({'HARRY_Forearm.' + side: 1})
            fit_local_ring_clearance(side, station, section, current, vertices, .0068)
            stitch_sleeve_loops(previous, current, previous_angles, uniform_angles, vertices, faces, side)
            measurements.append({'station': station, 'skinEaseMeters': ease, 'skinPlaneSamples': section['samples'], 'center': list(section['center'])})
            previous = current
            previous_angles = uniform_angles
        sleeve_face_clearance(side, vertices, faces, first_sleeve_face)
        sleeve_ranges.append((side, first_sleeve_face, len(faces)))
        # The seam's original vertices stay in place. Adjacent rows only advance distally.
        for index in loop:
            rows[index] = {'HARRY_Forearm.' + side: 1}
        cuff_vertices.update(loop)
        for vertex in mesh.vertices:
            s = (vertex.co - wrist).dot(axis)
            radial = vertex.co - wrist - axis * s
            if -.15 < s < -.020 and radial.length < .095 and vertex.co.x * (1 if side == 'R' else -1) > .20:
                BODY_CLOTH_WEIGHTS[vertex.index] = {'HARRY_Forearm.' + side: 1}
        CLOTH_REPORT.setdefault('sewnSleeves', {})[side] = {'orderedClosedSeamVertices': len(loop),
            'initialAxialMaximum': start, 'radialWindingRadians': math.tau, 'rings': measurements,
            'newRingUniformSamples': 64, 'newRingAngularStepRadians': math.tau / 64,
            'method': 'True proximal garment-plane cut, retained closed seam, angle-ordered zipper to uniform64 full-circle actual-skin rings; no inherited angular hole or skin removal',
            'coveredSkinWeightEndStation': -.020}
    for edge in bm.edges:
        if not edge.is_boundary:
            continue
        for vertex in edge.verts:
            index = vertex.index
            if index in cuff_vertices:
                continue
            if indices[index] is None:
                raise RuntimeError('New garment cut vertex appeared outside the protected proximal sleeve seam')
            original = BODY.data.vertices[indices[index]].co
            p = vertices[index]
            if original.y > .015 and abs(original.x) < .095 and p.z > .84:
                side = 1 if p.x > 0 else -1
                width = .10 - .045 * smooth01((p.z - .85) / .46)
                neck = smooth01((p.z - 1.315) / .045)
                rx, ry = .19 * (1 - neck) + .082 * neck, .15 * (1 - neck) + .080 * neck
                center_y = CLOTH_REPORT['fittedCollar']['lowerSectionCenter'][1] * smooth01((p.z - 1.25) / .11)
                p.x = side * width; p.y = center_y + ry * math.sqrt(max(.1, 1 - (width / rx) ** 2))
            if original.z > collar_z - .012:
                center_y = CLOTH_REPORT['fittedCollar']['lowerSectionCenter'][1]
                angle = math.atan2(p.x, p.y - center_y)
                p.x = .082 * math.sin(angle); p.y = center_y + .080 * math.cos(angle); p.z = collar_z + .003
    waist_edges = [edge for edge in bm.edges if edge.is_boundary and all(v.co.z < .865 and abs(v.co.x) < .23 for v in edge.verts)]
    if len(waist_edges) < 8:
        raise RuntimeError('No sufficient connected torso waist seam found')
    bm.verts.ensure_lookup_table()
    adjacency = {}
    for edge in waist_edges:
        a, b = [v.index for v in edge.verts]
        adjacency.setdefault(a, []).append(b); adjacency.setdefault(b, []).append(a)
    ends = [index for index, neighbors in adjacency.items() if len(neighbors) == 1]
    if len(ends) != 2 or any(len(neighbors) > 2 for neighbors in adjacency.values()):
        raise RuntimeError('Waist seam boundary has branches or is not front-open')
    waist = [max(ends, key=lambda index: bm.verts[index].co.x)]
    while True:
        following = [index for index in adjacency[waist[-1]] if index not in waist]
        if not following:
            break
        waist.append(following[0])
    segments = list(zip(waist, waist[1:]))
    # A front-open waist seam is a single path; do not silently fill a hole.
    if len(waist) != len(adjacency):
        raise RuntimeError('Waist seam is not one connected front-open path')
    for index in waist:
        vertices[index].z = .83; rows[index] = {'HARRY_Pelvis': 1}
    previous = {index: index for index in waist}
    for z, rx, ry in [(.72, .215, .15), (.59, .23, .16), (.46, .245, .17), (.34, .255, .175), (.24, .26, .18)]:
        current = {}
        for index in waist:
            angle = math.atan2(vertices[index].x, vertices[index].y)
            fold = .007 * math.sin(angle * 12 + z * 1.7)
            point = Vector(((rx + fold) * math.sin(angle), (ry + fold) * math.cos(angle), z))
            current[index] = len(vertices); vertices.append(point); rows.append(skirt_weights(point))
        for a, b in segments:
            faces.append((previous[a], previous[b], current[b], current[a]))
        previous = current
    bm.free()
    torso_sides = {}
    for i, p in enumerate(vertices):
        if p.z > 1.075 and abs(p.x) < .22 and i < len(indices) and indices[i] is not None:
            original = BODY.data.vertices[indices[i]].co
            center_y = CLOTH_REPORT['fittedCollar']['lowerSectionCenter'][1] * smooth01((p.z - 1.25) / .11)
            torso_sides[i] = original.y >= center_y
    fit_garment_envelope(vertices, faces, torso_sides,
        [UNIFORM_LAYERS['shirt'], UNIFORM_LAYERS['vest']], .012, 'outer-robe-over-complete-uniform')
    obj.data.clear_geometry(); obj.data.from_pydata(vertices, [], faces); obj.data.update()
    for face in obj.data.polygons:
        face.use_smooth = True
    assign_weights(obj, rows)
    for index, original_index in enumerate(indices):
        if original_index is not None and BODY.data.vertices[original_index].co.z < 1.305:
            BODY_CLOTH_WEIGHTS[original_index] = rows[index].copy()
    obj['preweighted'] = True
    # Check the actual single garment component and boundary seams before shell.
    bm = bmesh.new(); bm.from_mesh(obj.data); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    anchor_robe_normals(bm, sleeve_ranges)
    pending = set(bm.verts); components = 0
    while pending:
        components += 1; stack = [pending.pop()]
        while stack:
            for edge in stack.pop().link_edges:
                for vertex in edge.verts:
                    if vertex in pending:
                        pending.remove(vertex); stack.append(vertex)
    if components != 1:
        raise RuntimeError('Connected robe has disconnected components: ' + str(components))
    boundary = [edge for edge in bm.edges if edge.is_boundary]
    CLOTH_REPORT['connectedRobe'] = {'componentsBeforeSolidify': components, 'vertices': len(bm.verts), 'faces': len(bm.faces), 'boundaryEdgesBeforeSolidify': len(boundary), 'waistSeamVertices': len(waist), 'method': 'Same continuous official torso/arm topology with tailored ease; waist edge sewn to five new skirt rings. No detached sleeve tube.'}
    bm.to_mesh(obj.data); bm.free(); obj.data.update()
    solidify(obj, .0028, MATERIALS['lining']); check_robe_layer_order(obj); atlas_uv(obj, 'robe')
    return obj


def match_uniform_shoulder_weights(robe):
    """Use the existing anatomical robe skin field only at sewn shoulders.

    No body/bone/rest/hand changes, and no nearest-bone assignment. Center chest
    remains its original torso weighting; shoulder cloth uses the surrounding
    actually weighted outer sleeve/bodice triangles.
    """
    mesh = robe.data; mesh.calc_loop_triangles()
    triangles = [tuple(t.vertices) for t in mesh.loop_triangles]
    tree = BVHTree.FromPolygons([v.co for v in mesh.vertices], triangles, all_triangles=True)
    reports = []
    for name in ['Harry_White_Shirt_Sewn_Panels', 'Harry_Gray_V_Neck_Sewn_Panels']:
        obj = bpy.data.objects[name]; weights = []; fitted = 0
        for vertex in obj.data.vertices:
            p = vertex.co
            current = torso_weights(p)
            if p.z > 1.22 and abs(p.x) > .065:
                hit, normal, triangle, distance = tree.find_nearest(p)
                if hit is not None and distance < .09:
                    ids = triangles[triangle]; a, b, c = [mesh.vertices[i].co for i in ids]
                    total = (b - a).cross(c - a).length
                    if total > 1e-10:
                        bary = [(b - hit).cross(c - hit).length / total,
                                (c - hit).cross(a - hit).length / total,
                                (a - hit).cross(b - hit).length / total]
                        interpolated = {}
                        for index, factor in zip(ids, bary):
                            for group in mesh.vertices[index].groups:
                                key = robe.vertex_groups[group.group].name
                                interpolated[key] = interpolated.get(key, 0) + group.weight * factor
                        side = 'R' if p.x > 0 else 'L'
                        allowed = {'HARRY_Spine', 'HARRY_Chest', 'HARRY_UpperArm.' + side, 'HARRY_Forearm.' + side}
                        if set(interpolated).issubset(allowed):
                            current = mix_weights(current, interpolated, smooth01((abs(p.x) - .065) / .075))
                            fitted += 1
            weights.append(current)
        assign_weights(obj, weights); obj['preweighted'] = True
        reports.append({'object': name, 'shoulderVerticesFitted': fitted, 'bodyWeightsChanged': False,
            'source': 'Barycentric interpolation of actual connected-robe anatomical skin field'})
    CLOTH_REPORT['attempt17ShoulderWeighting'] = reports


def verify_attempt17_actual_layers():
    """Three real evaluated poses, all rebased to neutral Chest coordinates.

    This is a sampled front-depth guard, not a triangle-intersection certificate
    or an art acceptance. The independent visible collar can lie over lapels.
    """
    names = {'shirt': 'Harry_White_Shirt_Sewn_Panels', 'vest': 'Harry_Gray_V_Neck_Sewn_Panels',
        'tie': 'Harry_Red_Gold_School_Tie', 'robe': 'Harry_Connected_Tailored_Robe'}
    pairs = [('robeOverShirt', 'robe', 'shirt'), ('robeOverVest', 'robe', 'vest'),
             ('vestOverShirt', 'vest', 'shirt'), ('vestOverTie', 'vest', 'tie'), ('tieOverShirt', 'tie', 'shirt')]
    report = {'schema': 'harry17-actual-garment-layer-samples-1', 'gridStepMeters': .005,
        'axes': 'All actual evaluated world vertices transformed by inverse actual Chest delta to neutral Chest frame',
        'minimumFrontDepthGapMeters': .001, 'poses': [], 'accepted': False,
        'limit': 'Positive front-surface overlap samples, not exact full garment intersection certification; appearance requires actual renders'}
    CLOTH_REPORT['attempt17ReviewPoseBasisRows'] = {}
    for kind in ['stand', 'raised-hand', 'riding']:
        pose(kind)
        CLOTH_REPORT['attempt17ReviewPoseBasisRows'][kind] = {b.name: [list(row) for row in b.matrix_basis] for b in RIG.pose.bones}
        chest = RIG.pose.bones['HARRY_Chest']
        to_neutral = (RIG.matrix_world @ chest.matrix @ chest.bone.matrix_local.inverted()).inverted()
        graph = bpy.context.evaluated_depsgraph_get(); trees = {}
        for role, name in names.items():
            obj = bpy.data.objects[name]; evaluated = obj.evaluated_get(graph); mesh = evaluated.to_mesh()
            mesh.calc_loop_triangles()
            triangles = [tuple(t.vertices) for t in mesh.loop_triangles
                if role != 'robe' or obj.data.materials[mesh.polygons[t.polygon_index].material_index] == MATERIALS['robe']]
            trees[role] = BVHTree.FromPolygons([to_neutral @ evaluated.matrix_world @ v.co for v in mesh.vertices], triangles, all_triangles=True)
            evaluated.to_mesh_clear()
        values = {key: [] for key, outer, inner in pairs}; failures = {key: [] for key, outer, inner in pairs}
        for ix in range(-36, 37):
            x = ix * .005
            for iz in range(216, 277):
                z = iz * .005; hits = {}
                for role, tree in trees.items():
                    hit, normal, face, distance = tree.ray_cast(Vector((x, .8, z)), Vector((0, -1, 0)), 1.6)
                    hits[role] = hit.y if hit is not None and hit.y > 0 else None
                for key, outer, inner in pairs:
                    if hits[outer] is None or hits[inner] is None:
                        continue
                    gap = hits[outer] - hits[inner]; values[key].append(gap)
                    if gap < .001:
                        failures[key].append({'x': x, 'z': z, 'gapMeters': gap, 'outerY': hits[outer], 'innerY': hits[inner]})
        report['poses'].append({'pose': kind, 'pairs': {key: {'overlappingSamples': len(values[key]),
            'minimumGapMeters': min(values[key], default=None), 'gapBelow1mmSamples': len(failures[key]),
            'allFailures': failures[key]} for key in values}})
    pose('stand')
    report['accepted'] = all(not row['gapBelow1mmSamples'] for case in report['poses'] for row in case['pairs'].values())
    write_json('attempt17-actual-layer-samples.json', report)
    CLOTH_REPORT['attempt17SampledGarmentLayersPassed'] = report['accepted']
    # A failed diagnostic is retained and rendered for honest visual inspection;
    # it must never be labelled a passed outfit or integrated by this builder.
    return report


def school_uniform(landmarks):
    wrist_x = min(abs(data['wrist'].x) for data in landmarks.values())
    shoulder_z = sum(data['shoulder'].z for data in landmarks.values()) / 2
    # Failure-scene station census: 1.30m is broad shoulder (126.8mm max radius),
    # 1.36m is the actual lower neck (64.9mm); retain the 95mm ray guard.
    collar_z = 1.36
    neck_section = folded_shirt_collar(collar_z)
    upper_uniform_panels(landmarks, collar_z, neck_section, shirt=True)
    complete_school_tie(collar_z)
    pants = patch('Harry_Loose_Charcoal_Trousers', lambda p: .075 < p.z < .855 and abs(p.x) < .27, MATERIALS['knit'], 'knit', .013)
    pants['weightPolicy'] = 'pants'
    # Relax the front rise and pipe the legs rather than reproducing anatomy.
    for vertex in pants.data.vertices:
        p = vertex.co
        if p.z < .10:
            p.z = .09
        if p.z > .62:
            p.y = min(p.y, .095)
        if p.z < .63:
            side = 1 if p.x >= 0 else -1
            axis_x = landmarks['R' if side > 0 else 'L']['footX']
            p.x = axis_x + (p.x - axis_x) * 1.10
            p.y *= 1.10
    smoothing = pants.modifiers.new('Trouser fabric relaxation', 'SMOOTH'); smoothing.factor = .65; smoothing.iterations = 4
    apply_modifier(pants, smoothing)
    upper_uniform_panels(landmarks, collar_z, neck_section)
    robe = connected_robe(landmarks, collar_z)
    match_uniform_shoulder_weights(robe)
    for side in landmarks:
        fitted_white_cuff(side)
    hood_points = [(.12 * math.sin(t), -.055 - .046 * math.cos(t), collar_z - .03 + .024 * math.cos(t * 2)) for t in np.linspace(-1.4, 1.4, 10)]
    hood = curve_mesh('Harry_Folded_Back_Hood', hood_points, .024, MATERIALS['robe'], resolution=3); atlas_uv(hood, 'robe')
    # Modest school crest, not an armoured or ornate replacement costume.
    crest = object_mesh('Harry_Chest_Crest_Cloth', [(-.09, .111, shoulder_z - .085), (-.055, .115, shoulder_z - .085), (-.058, .12, shoulder_z - .12), (-.072, .123, shoulder_z - .135), (-.087, .118, shoulder_z - .12)], [(0, 1, 2, 3, 4)], MATERIALS['lining'])
    solidify(crest, .001); atlas_uv(crest, 'lining')
    curve_mesh('Harry_Crest_Edge_Stitch', [(-.09, .113, shoulder_z - .085), (-.055, .117, shoulder_z - .085), (-.058, .122, shoulder_z - .12), (-.072, .125, shoulder_z - .135), (-.087, .12, shoulder_z - .12)], .0007, MATERIALS['embroidery'], True, 1)
    for obj in MESHES:
        if obj.name.startswith(('Harry_Folded_Collar', 'Harry_Red_Gold_School_Tie', 'Harry_Tie_Knot', 'Harry_Chest_Crest', 'Harry_Crest_Edge', 'Harry_V_Neck_', 'Harry_Folded_Back_Hood')):
            obj['rigidBone'] = 'HARRY_Chest'
    return collar_z


def shoes(landmarks):
    # Reuse the nonmetallic black robe atlas/material for cloth laces (.9
    # roughness), avoiding the patch's legacy metallic-lace default. atlas_uv
    # resolves the actual material role to the robe tile, not the argument name.
    shoe_materials = {**MATERIALS, 'metal': MATERIALS['robe']}
    FOOT_PATCH.build_blender_shoes(FOOT_FRAMES, object_mesh, curve_mesh, atlas_uv, shoe_materials)
    FOOT_REPORT['laceMaterial'] = {'actualMaterial': MATERIALS['robe'].name, 'atlasRole': 'robe',
        'baseRoughness': .9, 'metallic': 0, 'newMaterialAdded': False}


def hair_and_spectacles(eye_centers):
    eye = sum(eye_centers, Vector()) / 2
    skull = [v.co for v in BODY.data.vertices if v.co.z > eye.z - .02]
    top = max(p.z for p in skull)
    center = Vector((0, -.001, top - .09))
    crown = [p for p in skull if p.z > eye.z + .035]
    rx = max(abs(p.x) for p in crown) + .006
    ry = (max(p.y for p in crown) - min(p.y for p in crown)) / 2 + .006
    center.y = (max(p.y for p in crown) + min(p.y for p in crown)) / 2
    rz = .108
    vertices, faces, uv = [], [], []
    for i in range(19):
        for j in range(65):
            phi = j / 64 * math.tau
            front = (1 + math.cos(phi)) / 2
            end = 1.98 - .88 * front + .035 * math.sin(phi * 5)
            theta = .015 + (end - .015) * i / 18
            ripple = 1 + .023 * math.sin(phi * 11 + theta * 6)
            vertices.append((rx * math.sin(theta) * math.sin(phi) * ripple, center.y + ry * math.sin(theta) * math.cos(phi) * ripple, center.z + rz * math.cos(theta)))
            uv.append((j / 64, i / 18))
    for i in range(18):
        for j in range(64):
            a = i * 65 + j; faces.append((a, a + 1, a + 66, a + 65))
    cap = object_mesh('Harry_Messy_Hair_Base', vertices, faces, MATERIALS['hair'], uv); atlas_uv(cap, 'hair'); cap['rigidBone'] = 'HARRY_Head'
    # Individually tapered volumetric clumps; no camera-facing hair cards.
    for lock in range(220):
        phi = RNG.uniform(-math.pi, math.pi)
        front = (1 + math.cos(phi)) / 2
        end = 2.00 - .53 * front + RNG.uniform(-.09, .12)
        start = RNG.uniform(.20, .9)
        width = RNG.uniform(.0030, .0054)
        points = []
        for k in range(8):
            t = k / 7; theta = start + (end - start) * t
            p = phi + .15 * math.sin(t * math.pi) + .65 * t ** 1.3 * front + RNG.uniform(-.013, .013)
            lift = .003 + .012 * math.sin(t * math.pi) ** 2
            points.append(Vector(((rx + lift) * math.sin(theta) * math.sin(p), center.y + (ry + lift) * math.sin(theta) * math.cos(p), center.z + (rz + lift) * math.cos(theta))))
        verts, polys, uvs = [], [], []
        for k, point in enumerate(points):
            tangent = (points[min(k + 1, 7)] - points[max(0, k - 1)]).normalized()
            normal = (point - center).normalized(); across = tangent.cross(normal).normalized()
            taper = max(.025, math.sin((k / 7) * math.pi * .85) * (1 - (k / 7) ** 2))
            for j in range(6):
                angle = j / 6 * math.tau
                verts.append(point + across * math.cos(angle) * width * taper + normal * math.sin(angle) * width * .32 * taper)
                uvs.append((j / 6, k / 7))
        for k in range(7):
            for j in range(6):
                a = k * 6 + j; b = k * 6 + (j + 1) % 6; polys.append((a, b, b + 6, a + 6))
        obj = object_mesh('Harry_Hair_Clump_%02d' % lock, verts, polys, MATERIALS['hair'], uvs); atlas_uv(obj, 'hair'); obj['rigidBone'] = 'HARRY_Head'
    def forehead_point(x, z):
        nearest = sorted((p for p in skull if p.y > 0), key=lambda p: (p.x - x) ** 2 + (p.z - z) ** 2)[:4]
        return (x, sum(p.y for p in nearest) / len(nearest) + .0007, z)
    for sign in [-1, 1]:
        brow = curve_mesh('Harry_Eyebrow_' + str(sign), [forehead_point(sign * .015, eye.z + .018), forehead_point(sign * .032, eye.z + .021), forehead_point(sign * .050, eye.z + .017)], .0013, MATERIALS['hair'], resolution=2)
        atlas_uv(brow, 'hair'); brow['rigidBone'] = 'HARRY_Head'
    glass_y = max(p.y for p in skull if abs(p.x) < .025) + .006
    glass_z = eye.z + .001
    radius = .0235
    for sign in [-1, 1]:
        cx = sign * .033
        points = [(cx + radius * math.cos(t), glass_y - .002 * math.cos(t), glass_z + radius * math.sin(t)) for t in np.linspace(0, math.tau, 40, endpoint=False)]
        frame = curve_mesh('Harry_Round_Spectacle_Frame_' + str(sign), points, .00095, MATERIALS['metal'], True, 2); atlas_uv(frame, 'metal'); frame['rigidBone'] = 'HARRY_Head'
        lens = ellipsoid('Harry_Clear_Lens_' + str(sign), (cx, glass_y, glass_z), (.0222, .0008, .0222), MATERIALS['lens'], 32, 16); lens['rigidBone'] = 'HARRY_Head'
        arm = curve_mesh('Harry_Spectacle_Temple_' + str(sign), [(sign * .058, glass_y, glass_z), (sign * .074, .037, glass_z + .001), (sign * .080, -.012, glass_z - .002), (sign * .077, -.032, glass_z - .014)], .00135, MATERIALS['metal'], resolution=2); atlas_uv(arm, 'metal'); arm['rigidBone'] = 'HARRY_Head'
    bridge = curve_mesh('Harry_Spectacle_Bridge', [(-.008, glass_y, glass_z + .003), (0, glass_y + .003, glass_z + .008), (.008, glass_y, glass_z + .003)], .0015, MATERIALS['metal'], resolution=2); atlas_uv(bridge, 'metal'); bridge['rigidBone'] = 'HARRY_Head'
    scar_z = eye.z + .066
    scar = curve_mesh('Harry_Subtle_Lightning_Scar', [forehead_point(-.025, scar_z + .017), forehead_point(-.015, scar_z + .006), forehead_point(-.022, scar_z + .004), forehead_point(-.012, scar_z - .009)], .00095, MATERIALS['lining'], resolution=1); atlas_uv(scar, 'lining'); scar['rigidBone'] = 'HARRY_Head'


def make_rig(landmarks, eyes):
    global RIG
    data = bpy.data.armatures.new('HARRY_Humanoid_Skin_Rig')
    RIG = bpy.data.objects.new('HARRY_PLAYER_RIG', data); bpy.context.scene.collection.objects.link(RIG)
    RIG.show_in_front = True
    only(RIG); bpy.ops.object.mode_set(mode='EDIT')
    def bone(name, head, tail, parent=None, semantic=None, deform=True):
        b = data.edit_bones.new(name); b.head = head; b.tail = tail
        if parent:
            b.parent = data.edit_bones[parent]
        b.use_deform = deform; b.roll = 0
        BONES[name] = (Vector(head), Vector(tail))
        if semantic:
            SEMANTICS[semantic] = name
    shoulder_z = sum(d['shoulder'].z for d in landmarks.values()) / 2
    neck_z = shoulder_z + .055
    eye = sum(eyes, Vector()) / 2
    bone('HARRY_Root', (0, 0, 0), (0, 0, .1), semantic='root', deform=False)
    bone('HARRY_Pelvis', (0, 0, .78), (0, 0, .88), 'HARRY_Root', 'pelvis')
    bone('HARRY_Spine', (0, 0, .88), (0, 0, 1.06), 'HARRY_Pelvis', 'spine')
    bone('HARRY_Chest', (0, 0, 1.06), (0, 0, shoulder_z), 'HARRY_Spine', 'chest')
    bone('HARRY_Neck', (0, 0, shoulder_z), (0, 0, neck_z), 'HARRY_Chest', 'neck')
    bone('HARRY_Head', (0, 0, neck_z), (0, 0, eye.z + .07), 'HARRY_Neck', 'head')
    for side, sign in [('L', -1), ('R', 1)]:
        for section, forward in [('Front', 1), ('Back', -1)]:
            bone('HARRY_Robe' + section + '.' + side, (sign * .09, forward * .07, .83), (sign * .16, forward * .15, .25), 'HARRY_Pelvis', 'robe' + section + '.' + side)
    for side, d in landmarks.items():
        bone('HARRY_Clavicle.' + side, (0, 0, shoulder_z - .02), d['shoulder'], 'HARRY_Chest', 'clavicle.' + side)
        bone('HARRY_UpperArm.' + side, d['shoulder'], d['elbow'], 'HARRY_Clavicle.' + side, 'upperArm.' + side)
        bone('HARRY_Forearm.' + side, d['elbow'], d['wrist'], 'HARRY_UpperArm.' + side, 'forearm.' + side)
        hand_tail = d['wrist'] + d['handAxis'] * d['handMetacarpalLength']
        bone('HARRY_Hand.' + side, d['wrist'], hand_tail, 'HARRY_Forearm.' + side, 'hand.' + side)
        for digit in ['Index', 'Middle', 'Ring', 'Little', 'Thumb']:
            measured = d['fingerProfiles'][digit]
            head, end = Vector(measured['base']), Vector(measured['tip'])
            direction = (end - head).normalized(); length = (end - head).length
            previous = 'HARRY_Hand.' + side
            for j, fraction in enumerate([.43, .33, .24]):
                tail = head + direction * length * fraction
                name = 'HARRY_%s.%02d.%s' % (digit, j + 1, side)
                bone(name, head, tail, previous, digit.lower() + '.%d.' % (j + 1) + side); head = tail; previous = name
        FOOT_PATCH.leg_bones(FOOT_FRAMES[side], bone)
    bpy.ops.object.mode_set(mode='OBJECT')
    return eye


def bind_weights(obj):
    points = np.array([obj.matrix_world @ v.co for v in obj.data.vertices], dtype=np.float64)
    if obj.get('preweighted'):
        if not len(obj.vertex_groups):
            raise RuntimeError('Preweighted cloth lost its vertex groups')
    elif obj.get('rigidBone'):
        group = obj.vertex_groups.new(name=obj['rigidBone']); group.add(list(range(len(points))), 1, 'REPLACE')
    elif obj.get('weightPolicy') == 'torso':
        assign_weights(obj, [torso_weights(Vector(point)) for point in points])
    elif obj.get('limbSide'):
        side = obj['limbSide']
        assign_weights(obj, [{'HARRY_Forearm.' + side: .8, 'HARRY_Hand.' + side: .2} for point in points])
    elif obj.get('weightPolicy') == 'pants':
        rows = []
        for point in points:
            p = Vector(point); side = 'R' if p.x >= 0 else 'L'
            if p.z > .65:
                rows.append(mix_weights({'HARRY_Pelvis': 1}, {'HARRY_Thigh.' + side: 1}, smooth01((.80 - p.z) / .15)))
            elif p.z > .15:
                bend = smooth01((.50 - p.z) / .13)
                rows.append({'HARRY_Thigh.' + side: 1 - bend, 'HARRY_Shin.' + side: bend})
            else:
                rows.append(mix_weights({'HARRY_Shin.' + side: 1}, {'HARRY_Foot.' + side: 1}, smooth01((.15 - p.z) / .05)))
        assign_weights(obj, rows)
    else:
        names = [name for name in BONES if name != 'HARRY_Root' and not name.startswith('HARRY_Robe')]
        heads = np.array([BONES[name][0] for name in names]); tails = np.array([BONES[name][1] for name in names])
        segment = tails - heads
        t = np.sum((points[:, None, :] - heads[None, :, :]) * segment[None, :, :], axis=2) / np.maximum(np.sum(segment * segment, axis=1), 1e-10)[None, :]
        near = heads[None, :, :] + np.clip(t, 0, 1)[:, :, None] * segment[None, :, :]
        distance = np.linalg.norm(points[:, None, :] - near, axis=2)
        # Continuous, normalized four-bone influence; not one rigid weight per limb.
        scores = 1 / np.maximum(distance, .0025) ** 4
        if obj.get('weightPolicy') in ['robe', 'torso', 'pants']:
            for i, name in enumerate(names):
                if any(term in name for term in ['Arm', 'Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little', 'Foot', 'Toe']):
                    scores[:, i] *= .00001
                if obj.get('weightPolicy') == 'torso' and any(term in name for term in ['Thigh', 'Shin', 'Foot', 'Toe']):
                    scores[:, i] *= .00001
                if obj.get('weightPolicy') == 'pants' and any(term in name for term in ['Chest', 'Neck', 'Head', 'Clavicle']):
                    scores[:, i] *= .00001
        choice = np.argpartition(scores, -4, axis=1)[:, -4:]
        selected = np.take_along_axis(scores, choice, axis=1); selected /= selected.sum(axis=1)[:, None]
        groups = [obj.vertex_groups.new(name=name) for name in names]
        for vertex, (indices, values) in enumerate(zip(choice, selected)):
            for index, value in zip(indices, values):
                if value > .0001:
                    groups[int(index)].add([vertex], float(value), 'REPLACE')
    mod = obj.modifiers.new('Harry_Continuous_Weighted_Skin', 'ARMATURE'); mod.object = RIG
    if obj == BODY:
        matched = []
        for index, row in {**BODY_CLOTH_WEIGHTS, **PRESERVED_HAND_ROWS}.items():
            for membership in list(obj.data.vertices[index].groups):
                obj.vertex_groups[membership.group].remove([index])
            chosen = sorted(((name, value) for name, value in row.items() if value > 1e-8), key=lambda item: item[1], reverse=True)[:4]
            total = sum(value for _, value in chosen)
            for name, value in chosen:
                group = obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name)
                group.add([index], value / total, 'REPLACE')
            matched.append(index)
        CLOTH_REPORT['matchedSkinAndCoatRegion'] = {'sourceBodyVertices': len(matched), 'method': 'Same authored regional chest/upper-arm/elbow/forearm weights on corresponding continuous body and coat vertices; no topology deletion or visibility mask'}
    obj.parent = RIG
    obj.matrix_parent_inverse = RIG.matrix_world.inverted()


def preserve_attempt15_contract(landmarks):
    """Read prior data only, never run its builder/texts; keep tested skin/grip geometry."""
    previous_dir = FAMILY / 'attempt15'
    previous = json.loads((previous_dir / 'rig-profile.json').read_text(encoding='utf-8'))
    for side in ['L', 'R']:
        if abs(previous['actualNimbusContact']['curlSweep'][side]['chosenStrength'] - PRESERVED_GRIP_STRENGTH[side]) > 1e-10:
            raise RuntimeError('The preserved attempt15 finger-curl contract changed')
    objects_before = set(bpy.data.objects)
    with bpy.data.libraries.load(str(previous_dir / 'editable.blend'), link=False) as (available, requested):
        if 'Harry_Continuous_Body' not in available.objects:
            raise RuntimeError('Prior measured body data unavailable')
        requested.objects = ['Harry_Continuous_Body']
    prior = requested.objects[0]
    if len(prior.data.vertices) != len(BODY.data.vertices):
        raise RuntimeError('Continuous body vertex correspondence changed')
    maximum = max((a.co - b.co).length for a, b in zip(BODY.data.vertices, prior.data.vertices))
    if maximum > 1e-7:
        raise RuntimeError('Attempt16 must repair clothing, not change the attempt15 skin envelope: ' + str(maximum))
    for vertex in BODY.data.vertices:
        side = 'R' if vertex.co.x >= 0 else 'L'; frame = WRIST_FRAMES[side]
        delta = vertex.co - frame['origin']; along = delta.dot(frame['axis'])
        row = {prior.vertex_groups[g.group].name: g.weight for g in prior.data.vertices[vertex.index].groups}
        prior_contact_sample = False
        for contact_side in ['L', 'R']:
            weight = sum(value for name, value in row.items() if name.endswith('.' + contact_side)
                         and any(part in name for part in ['_Hand.', '_Thumb.', '_Index.', '_Middle.', '_Ring.', '_Little.']))
            if weight > .2:
                PRESERVED_CONTACT_INDICES[contact_side].append(vertex.index); prior_contact_sample = True
        if prior_contact_sample or (along >= -.030 and (delta - frame['axis'] * along).length < .10 and abs(vertex.co.x) > .24):
            PRESERVED_HAND_ROWS[vertex.index] = row
    for obj in list(set(bpy.data.objects) - objects_before):
        bpy.data.objects.remove(obj, do_unlink=True)
    CLOTH_REPORT['preservedAttempt15'] = {'bodyGeometryMaximumDifferenceMeters': maximum,
        'handAndDistalWristWeightRowsReused': len(PRESERVED_HAND_ROWS),
        'gripStrengths': PRESERVED_GRIP_STRENGTH, 'preservedContactSampleCounts': {side: len(rows) for side, rows in PRESERVED_CONTACT_INDICES.items()},
        'sourceBlendSha256': SHA(previous_dir / 'editable.blend'),
        'sourceScriptsExecuted': False, 'skinHiddenOrDeleted': False,
        'limit': 'Existing attempt15 rest skin is retained, including its previous volume tailoring; no further skin shrinking is used to fix this garment.'}
    return previous


def conceal_body_under_cloth(landmarks):
    # Keep the complete connected official topology, but give the independent
    # clothing actual clearance. Nothing visible on the face/palms is shrunk.
    neck = sum(d['shoulder'].z for d in landmarks.values()) / 2 + .035
    for vertex in BODY.data.vertices:
        p = vertex.co
        side = 'R' if p.x > 0 else 'L'
        d = landmarks[side]
        hand = abs(p.x) > abs(d['wrist'].x) - .025 and p.z < d['wrist'].z + .065
        if p.z < .11:
            p.x = d['footX'] + (p.x - d['footX']) * .83
            p.y *= .83; p.z = p.z * .72 + .016
        elif p.z < neck and not hand:
            if abs(p.x) < .18:
                p.x *= .94; p.y *= .84
                if .61 < p.z < .85:
                    p.y = min(p.y, .062)
            elif p.z > .84:
                a, b = d['shoulder'], d['wrist']
                t = max(0, min(1, (p - a).dot(b - a) / (b - a).length_squared))
                axis = a.lerp(b, t); vertex.co = axis + (p - axis) * .85
    BODY.data.update()


def runtime_mesh_copies():
    copies = []
    for source in MESHES:
        obj = source.copy(); obj.data = source.data.copy(); obj.name = 'RUNTIME_' + source.name
        bpy.context.scene.collection.objects.link(obj)
        for mod in list(obj.modifiers):
            if mod.type != 'ARMATURE':
                obj.modifiers.remove(mod)
        copies.append(obj)
    only(copies[1])
    for obj in copies[2:]:
        obj.select_set(True)
    bpy.ops.object.join()
    clothing = bpy.context.object; clothing.name = 'HARRY_Uniform_Hair_And_Props_Skin'
    copies[0].name = 'HARRY_Continuous_Body_Skin'
    return [copies[0], clothing]


def socket(name, bone_name, position):
    obj = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(obj)
    obj.empty_display_type = 'SPHERE'; obj.empty_display_size = .008
    obj.parent = RIG; obj.parent_type = 'BONE'; obj.parent_bone = bone_name
    bpy.context.view_layer.update()
    obj.matrix_world = Matrix.Translation(position)
    bpy.context.view_layer.update()
    if (obj.matrix_world.translation - Vector(position)).length > 1e-5:
        raise RuntimeError('Socket rebasing failed: ' + name)
    return obj


def append_nimbus_reference():
    global NIMBUS
    source = ROOT / 'assets/production/player-harry-nimbus-k/nimbus-01/attempt05/nimbus-2000-editable.blend'
    names = ['BROOM_MODEL', 'broom-wooden-shaft', 'broom-bindings', 'broom-bristle-tail']
    with bpy.data.libraries.load(str(source), link=False) as (available, requested):
        if not set(names).issubset(available.objects):
            raise RuntimeError('Actual Nimbus reference objects missing')
        requested.objects = names
    for obj in requested.objects:
        bpy.context.scene.collection.objects.link(obj)
    NIMBUS = requested.objects[0]
    NIMBUS.matrix_world = Matrix.Translation((0, -.015, .77))
    NIMBUS_PARTS.extend(requested.objects[1:])
    bpy.context.view_layer.update()
    shaft = requested.objects[1]
    bvh = BVHTree.FromPolygons([v.co.copy() for v in shaft.data.vertices], [list(face.vertices) for face in shaft.data.polygons], all_triangles=False)
    for side, along in [('L', .34), ('R', .50)]:
        hit, normal, face, distance = bvh.ray_cast(Vector((0, along, .15)), Vector((0, 0, -1)), .4)
        if hit is None:
            raise RuntimeError('Actual Nimbus shaft grip projection missed')
        neighbors = []
        for y in [along - .008, along + .008]:
            h, _, _, _ = bvh.ray_cast(Vector((0, y, .15)), Vector((0, 0, -1)), .4)
            if h is None:
                raise RuntimeError('Actual shaft axial samples missed')
            neighbors.append(h)
        tangent = (neighbors[1] - neighbors[0]).normalized()
        palm_offset = Vector((-.018 if side == 'L' else .018, 0, .020))
        NIMBUS_GRIPS[side] = {'point': shaft.matrix_world @ (hit + palm_offset), 'surface': shaft.matrix_world @ hit,
                               'palmOffsetAuthor': palm_offset,
                               'axis': (shaft.matrix_world.to_3x3() @ tangent).normalized()}
    CONTACT_REPORT['nimbus'] = {'source': source.relative_to(ROOT).as_posix(), 'sourceSha256': SHA(source),
                               'rootPlacementBlenderRows': [list(row) for row in NIMBUS.matrix_world],
                               'method': 'Actual shaft BVH +Z ray; palm socket offset laterally +/-18mm and above surface 20mm to allow palm thickness and fingers wrapping the far side; actual skin penetration is measured separately',
                               'grips': {side: {key: list(value) for key, value in info.items()} for side, info in NIMBUS_GRIPS.items()}}


def apply_finger_curl(side, strength):
    names = ['HARRY_%s.%02d.%s' % (digit, index, side) for digit in ['Index', 'Middle', 'Ring', 'Little', 'Thumb'] for index in [1, 2, 3]]
    for name in names:
        RIG.pose.bones[name].matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    for digit in ['Index', 'Middle', 'Ring', 'Little', 'Thumb']:
        for index, angle in enumerate(([.70, .85, .50] if digit == 'Thumb' else [.85, 1.05, .65])):
            finger = RIG.pose.bones['HARRY_%s.%02d.%s' % (digit, index + 1, side)]
            rotation = Quaternion(NIMBUS_GRIPS[side]['axis'], angle * strength * (1 if side == 'L' else -1))
            finger.matrix = Matrix.LocRotScale(finger.head.copy(), rotation @ finger.matrix.to_quaternion(), Vector((1, 1, 1)))
            bpy.context.view_layer.update()
            q = finger.matrix_basis.to_quaternion()
            GRIP_QUATERNIONS[finger.name] = {'localRestToGripWXYZ': list(q), 'localRestToGripXYZW': list(q)[1:] + [q.w]}


def measure_hand_surface(side, shaft_world):
    evaluated = BODY.evaluated_get(bpy.context.evaluated_depsgraph_get()); skin = evaluated.to_mesh()
    indices = [vertex.index for vertex in BODY.data.vertices
               if sum(group.weight for group in vertex.groups if BODY.vertex_groups[group.group].name.endswith('.' + side)
                      and any(part in BODY.vertex_groups[group.group].name for part in ['_Hand.', '_Thumb.', '_Index.', '_Middle.', '_Ring.', '_Little.'])) > .2]
    if PRESERVED_CONTACT_INDICES[side]:
        indices = PRESERVED_CONTACT_INDICES[side]
    points = [evaluated.matrix_world @ skin.vertices[index].co for index in indices]
    gaps, violations = [], []
    for index, point in zip(indices, points):
        nearest, normal, face, distance = shaft_world.find_nearest(point)
        gap = (point - nearest).dot(normal); gaps.append(gap)
        if gap < -.001:
            groups = sorted([{'bone': BODY.vertex_groups[group.group].name, 'weight': group.weight} for group in BODY.data.vertices[index].groups], key=lambda row: row['weight'], reverse=True)
            violations.append({'vertex': index, 'signedGap': gap, 'restPositionBlender': list(BODY.data.vertices[index].co), 'posedPositionBlender': list(point), 'groups': groups})
    vertex_gap = min(gaps)
    vertex_set = set(indices); face_gaps, face_violations = [], []
    for face in BODY.data.polygons:
        if not all(index in vertex_set for index in face.vertices):
            continue
        corners = [evaluated.matrix_world @ skin.vertices[index].co for index in face.vertices]
        samples = [('center', sum(corners, Vector()) / len(corners))]
        samples.extend(('edge-' + str(index), point.lerp(corners[(index + 1) % len(corners)], .5)) for index, point in enumerate(corners))
        for label, point in samples:
            nearest, normal, hit_face, distance = shaft_world.find_nearest(point)
            gap = (point - nearest).dot(normal); face_gaps.append(gap)
            if gap < -.001:
                face_violations.append({'face': face.index, 'sample': label, 'signedGap': gap, 'posedPositionBlender': list(point)})
    result = {'vertices': len(points), 'boundsBlender': [[min(p[i] for p in points) for i in range(3)], [max(p[i] for p in points) for i in range(3)]],
              'minimumVertexSignedShaftGap': vertex_gap, 'minimumSignedShaftGap': min(gaps + face_gaps), 'closestAbsoluteSurfaceGap': min(abs(gap) for gap in gaps + face_gaps), 'shaftPenetratingVerticesOver1mm': len(violations),
              'allPenetratingVerticesOver1mm': sorted(violations, key=lambda row: row['signedGap']),
              'faceSamples': len(face_gaps), 'minimumFaceSampleSignedGap': min(face_gaps), 'shaftPenetratingFaceSamplesOver1mm': len(face_violations), 'allPenetratingFaceSamplesOver1mm': face_violations,
              'meaning': 'Actual evaluated continuous skin vertices plus face centers/edge midpoints against actual closed shaft BVH; finite samples are not an exact triangle intersection certificate'}
    evaluated.to_mesh_clear()
    return result, [min(p.y for p in points), max(p.y for p in points)]


def pose(kind):
    RIG.data.pose_position = 'POSE'
    for bone in RIG.pose.bones:
        bone.rotation_mode = 'XYZ'; bone.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    if NIMBUS:
        for obj in [NIMBUS, *NIMBUS_PARTS]:
            obj.hide_render = kind != 'riding'
    def point_arm(side, target):
        upper = RIG.pose.bones['HARRY_UpperArm.' + side]
        lower = RIG.pose.bones['HARRY_Forearm.' + side]
        origin = upper.head.copy(); direction = Vector(target) - origin
        length = max(.001, min(direction.length, upper.length + lower.length - .002)); direction.normalize()
        pole = Vector((-1 if side == 'L' else 1, 0, 0)); pole -= direction * pole.dot(direction); pole.normalize()
        projection = (upper.length ** 2 + length ** 2 - lower.length ** 2) / (2 * length)
        elbow = origin + direction * projection + pole * math.sqrt(max(0, upper.length ** 2 - projection ** 2))
        for b, goal in [(upper, elbow), (lower, Vector(target))]:
            bpy.context.view_layer.update()
            correction = (b.tail - b.head).normalized().rotation_difference((goal - b.head).normalized())
            b.matrix = Matrix.LocRotScale(b.head.copy(), correction @ b.matrix.to_quaternion(), Vector((1, 1, 1)))
            bpy.context.view_layer.update()
    if kind == 'raised-hand':
        point_arm('R', (.25, .06, 1.53))
    elif kind == 'riding':
        for side, sign in [('L', -1), ('R', 1)]:
            RIG.pose.bones['HARRY_Thigh.' + side].rotation_euler.x = -1.15
            RIG.pose.bones['HARRY_Thigh.' + side].rotation_euler.z = sign * .15
            RIG.pose.bones['HARRY_Shin.' + side].rotation_euler.x = 1.2
        spine = RIG.pose.bones['HARRY_Spine']
        spine.matrix = Matrix.LocRotScale(spine.head.copy(), Quaternion((1, 0, 0), -.62) @ spine.bone.matrix_local.to_quaternion(), Vector((1, 1, 1)))
        bpy.context.view_layer.update()
        head = RIG.pose.bones['HARRY_Head']
        head.matrix = Matrix.LocRotScale(head.head.copy(), head.bone.matrix_local.to_quaternion(), Vector((1, 1, 1)))
        for side, sign in [('L', -1), ('R', 1)]:
            for section, desired in [('Front', Vector((sign * .03, .43, -.32))), ('Back', Vector((sign * .02, -.18, -.55)))]:
                bone = RIG.pose.bones['HARRY_Robe' + section + '.' + side]
                correction = (bone.tail - bone.head).normalized().rotation_difference(desired.normalized())
                bone.matrix = Matrix.LocRotScale(bone.head.copy(), correction @ bone.matrix.to_quaternion(), Vector((1, 1, 1)))
                ROBE_DRIVERS[bone.name] = list(bone.matrix_basis.to_quaternion())
        bpy.context.view_layer.update()
        CONTACT_REPORT['hands'] = {}
        for side, sign in [('L', -1), ('R', 1)]:
            hand = RIG.pose.bones['HARRY_Hand.' + side]
            axis = (BONES['HARRY_Hand.' + side][1] - BONES['HARRY_Hand.' + side][0]).normalized()
            source_normal = HAND_AUTHORED_FRAMES[side]['palmNormal']
            source_frame = Matrix((axis, source_normal, axis.cross(source_normal).normalized())).transposed()
            shaft_axis = NIMBUS_GRIPS[side]['axis']
            desired_finger = Vector((1 if side == 'L' else -1, 0, 0))
            desired_finger -= shaft_axis * desired_finger.dot(shaft_axis); desired_finger.normalize()
            target_normal = Vector((0, 0, -1)); target_normal -= shaft_axis * target_normal.dot(shaft_axis); target_normal.normalize()
            target_frame = Matrix((desired_finger, target_normal, desired_finger.cross(target_normal).normalized())).transposed()
            delta = (target_frame @ source_frame.inverted()).to_quaternion()
            socket_obj = bpy.data.objects['HARRY_HAND_SOCKET.' + side]
            wrist_rest = BONES['HARRY_Hand.' + side][0]
            rest_socket = socket_obj.matrix_world.translation.copy()
            # Rest socket is measured from the actual child marker, not arm lengths.
            RIG.data.pose_position = 'REST'; bpy.context.view_layer.update()
            rest_socket = socket_obj.matrix_world.translation.copy()
            RIG.data.pose_position = 'POSE'; bpy.context.view_layer.update()
            target = NIMBUS_GRIPS[side]['point']
            wrist_target = target - delta @ (rest_socket - wrist_rest)
            desired_rotation = delta @ hand.bone.matrix_local.to_quaternion()
            for iteration in range(3):
                point_arm(side, wrist_target)
                hand.matrix = Matrix.LocRotScale(hand.head.copy(), desired_rotation, Vector((1, 1, 1)))
                bpy.context.view_layer.update()
                wrist_target += target - socket_obj.matrix_world.translation
            apply_finger_curl(side, PRESERVED_GRIP_STRENGTH[side])
            actual = socket_obj.matrix_world.translation.copy()
            CONTACT_REPORT['hands'][side] = {'palmTargetBlender': list(target), 'actualPalmSocketBlender': list(actual),
                                              'palmSocketErrorMeters': (actual - target).length,
                                              'actualSocketMatrixBlenderRows': [list(row) for row in socket_obj.matrix_world],
                                              'handLocalGripQuaternionWXYZ': list(hand.matrix_basis.to_quaternion())}
        CONTACT_REPORT['longitudinalGripSeparationMeters'] = (NIMBUS_GRIPS['L']['point'] - NIMBUS_GRIPS['R']['point']).length
        shaft = NIMBUS_PARTS[0]
        shaft_world = BVHTree.FromPolygons([shaft.matrix_world @ v.co for v in shaft.data.vertices], [list(face.vertices) for face in shaft.data.polygons], all_triangles=False)
        intervals = {}
        for side in ['L', 'R']:
            if ARGS.grip_sweep:
                trials = []
                for strength in [1, .8, .6, .45, .3, 0]:
                    apply_finger_curl(side, strength)
                    surface, interval = measure_hand_surface(side, shaft_world)
                    trials.append({'strength': strength, 'surface': surface})
                margin = .0005
                safe = [row for row in trials if row['surface']['minimumSignedShaftGap'] >= margin]
                if safe:
                    low = max(row['strength'] for row in safe)
                    above = [row['strength'] for row in trials if row['strength'] > low and row['surface']['minimumSignedShaftGap'] < margin]
                    if above:
                        high = min(above)
                        for step in range(6):
                            strength = (low + high) / 2
                            apply_finger_curl(side, strength)
                            surface, interval = measure_hand_surface(side, shaft_world)
                            row = {'strength': strength, 'surface': surface, 'contactRefinement': True}; trials.append(row)
                            if surface['minimumSignedShaftGap'] >= margin:
                                low = strength; safe.append(row)
                            else:
                                high = strength
                    chosen = max(safe, key=lambda row: row['strength'])
                else:
                    chosen = min(trials, key=lambda row: (row['surface']['shaftPenetratingVerticesOver1mm'], -row['surface']['minimumSignedShaftGap']))
                apply_finger_curl(side, chosen['strength'])
                CONTACT_REPORT.setdefault('curlSweep', {})[side] = {'trials': trials, 'chosenStrength': chosen['strength'], 'targetContactMarginMeters': margin,
                                                                  'openHandFallbackNotGrip': chosen['strength'] < .2,
                                                                  'allCandidatesPenetrateOver1mm': all(row['surface']['shaftPenetratingVerticesOver1mm'] for row in trials), 'notVisualAcceptance': True}
            surface, intervals[side] = measure_hand_surface(side, shaft_world)
            CONTACT_REPORT['hands'][side]['actualSkinSurface'] = surface
        CONTACT_REPORT['actualSkinLongitudinalGapMeters'] = intervals['R'][0] - intervals['L'][1]
    FOOT_PATCH.apply_neutral(RIG, FOOT_FRAMES)
    bpy.context.view_layer.update()
    if kind == 'riding':
        CONTACT_REPORT['authoredRideBoneBasisRows'] = {bone.name: [list(row) for row in bone.matrix_basis] for bone in RIG.pose.bones}


def gltf_profile(path):
    raw = path.read_bytes(); size = struct.unpack_from('<I', raw, 12)[0]
    data = json.loads(raw[20:20 + size]); parents = {}
    for index, node in enumerate(data['nodes']):
        for child in node.get('children', []):
            parents[child] = index
    memo = {}
    def world(index):
        if index in memo:
            return memo[index]
        node = data['nodes'][index]
        if 'matrix' in node:
            m = Matrix([node['matrix'][i:i + 4] for i in range(0, 16, 4)]).transposed()
        else:
            q = node.get('rotation', [0, 0, 0, 1])
            m = Matrix.LocRotScale(Vector(node.get('translation', [0, 0, 0])), Quaternion((q[3], q[0], q[1], q[2])), Vector(node.get('scale', [1, 1, 1])))
        memo[index] = world(parents[index]) @ m if index in parents else m
        return memo[index]
    joints = sorted({i for skin in data.get('skins', []) for i in skin['joints']})
    rows = [{'name': data['nodes'][i].get('name'), 'node': i, 'parent': data['nodes'][parents[i]].get('name') if i in parents else None,
             'restWorldMatrixRows': [list(row) for row in world(i)], 'restWorldPosition': list(world(i).translation), 'nodeTRS': {key: data['nodes'][i][key] for key in ['translation', 'rotation', 'scale'] if key in data['nodes'][i]}} for i in joints]
    triangles = sum(data['accessors'][p.get('indices', p['attributes']['POSITION'])]['count'] // 3 for mesh in data.get('meshes', []) for p in mesh['primitives'])
    return {'actualExportedJointCount': len(joints), 'actualExportedRestJoints': rows, 'triangles': triangles,
            'extensionsUsed': data.get('extensionsUsed', []),
            'materialExport': [{'name': m.get('name'), 'alphaMode': m.get('alphaMode', 'OPAQUE'), 'extensions': list(m.get('extensions', {})), 'pbr': sorted(m.get('pbrMetallicRoughness', {}))} for m in data.get('materials', [])],
            'materials': [m.get('name') for m in data.get('materials', [])], 'meshCount': len(data.get('meshes', [])),
            'sockets': [{'name': n.get('name'), 'restWorldMatrixRows': [list(row) for row in world(i)]} for i, n in enumerate(data['nodes']) if '_SOCKET' in n.get('name', '') or '_CONTACT' in n.get('name', '') or 'BROOM_' in n.get('name', '')],
            'skinnedMeshNodeCount': sum('skin' in n for n in data['nodes']), 'meshAttributes': sorted({key for mesh in data.get('meshes', []) for p in mesh['primitives'] for key in p['attributes']})}


def inspect_sleeve_containment(kind):
    """Inside-clothing rays: positive means inner cloth wall is outside actual skin."""
    graph = bpy.context.evaluated_depsgraph_get()
    coat = bpy.data.objects['Harry_Connected_Tailored_Robe']
    evaluated = [obj.evaluated_get(graph) for obj in [BODY, coat]]
    meshes = [obj.to_mesh() for obj in evaluated]
    trees = [BVHTree.FromPolygons([obj.matrix_world @ v.co for v in mesh.vertices],
                                  [list(face.vertices) for face in mesh.polygons], all_triangles=False)
             for obj, mesh in zip(evaluated, meshes)]
    results = []
    for side in ['L', 'R']:
        frame = WRIST_FRAMES[side]; forearm = RIG.pose.bones['HARRY_Forearm.' + side]
        transform = RIG.matrix_world @ forearm.matrix @ forearm.bone.matrix_local.inverted()
        for station in [-.115, -.070, -.035, -.020]:
            section = wrist_section(side, station)
            center = transform @ section['center']
            for j in range(48):
                angle = j / 48 * math.tau
                direction = (transform.to_3x3() @ (frame['u'] * math.cos(angle) + frame['v'] * math.sin(angle))).normalized()
                skin_hit, _, _, skin_distance = trees[0].ray_cast(center, direction, .15)
                coat_hit, _, _, coat_distance = trees[1].ray_cast(center, direction, .18)
                results.append({'side': side, 'station': station, 'angle': angle,
                    'skinDistanceMeters': skin_distance if skin_hit is not None else None,
                    'clothDistanceMeters': coat_distance if coat_hit is not None else None,
                    'insideMarginMeters': coat_distance - skin_distance if skin_hit is not None and coat_hit is not None else None})
    for obj in evaluated:
        obj.to_mesh_clear()
    measured = [row['insideMarginMeters'] for row in results if row['insideMarginMeters'] is not None]
    missing = [row for row in results if row['insideMarginMeters'] is None]
    outside = [row for row in results if row['insideMarginMeters'] is not None and row['insideMarginMeters'] < 0]
    return {'pose': kind, 'samples': len(results), 'minimumInsideMarginMeters': min(measured) if measured else None,
        'missingRays': missing, 'skinOutsideCoveredSidewall': outside,
        'sampledContainmentPassed': bool(measured) and not missing and not outside,
        'allRays': results, 'limit': 'Finite cross-section rays, not a complete triangle-intersection certificate or visual approval.'}


def verify_preserved_pose_contract(previous):
    expected = {row['name']: row for row in previous['restBonesBlender']}
    if set(expected) != {b.name for b in RIG.data.bones}:
        raise RuntimeError('Attempt16 changed the main/finger/robe-helper rest bone set')
    leg_exceptions = set(FOOT_PATCH.CHANGED_REST_BONES)
    if leg_exceptions != {'HARRY_' + part + '.' + side for side in ['L', 'R'] for part in ['Thigh', 'Shin', 'Foot', 'Toe']}:
        raise RuntimeError('Only the explicit eight anatomical leg bones may change rest')
    difference = max(abs(b.matrix_local[i][j] - expected[b.name]['matrixLocalRows'][i][j])
                     for b in RIG.data.bones if b.name not in leg_exceptions for i in range(4) for j in range(4))
    if difference > 2e-6:
        raise RuntimeError('Attempt17 changed one of the 48 protected rest transforms: ' + str(difference))
    changed = []
    for side, frame in FOOT_FRAMES.items():
        for part, head, tail in [('Thigh', 'hip', 'knee'), ('Shin', 'knee', 'ankle'), ('Foot', 'ankle', 'ball'), ('Toe', 'ball', 'toe')]:
            b = RIG.data.bones['HARRY_' + part + '.' + side]
            error = max((b.head_local - Vector(frame[head])).length, (b.tail_local - Vector(frame[tail])).length)
            if error > 2e-7:
                raise RuntimeError('Measured anatomical leg endpoints do not match the actual rig: ' + b.name)
            changed.append({'name': b.name, 'maximumHeadTailErrorMeters': error,
                'prior15BindingRestRows': expected[b.name]['matrixLocalRows'],
                'actual17BindingRestRows': [list(row) for row in b.matrix_local]})
    FOOT_REPORT['actualChangedBindingRestBones'] = changed
    FOOT_REPORT['other48RestMatrixMaximumDifferenceFrom15'] = difference
    pose('stand')
    graph = bpy.context.evaluated_depsgraph_get(); obj = BODY.evaluated_get(graph); skin = obj.to_mesh()
    fresh = [vertex.co.copy() for vertex in skin.vertices]; obj.to_mesh_clear()
    root = RIG.matrix_world.copy()
    CLOTH_REPORT['sleeveContainment'] = [inspect_sleeve_containment('fresh-neutral')]
    for kind in ['raised-hand', 'riding']:
        pose(kind); CLOTH_REPORT['sleeveContainment'].append(inspect_sleeve_containment(kind))
    pose('stand')
    obj = BODY.evaluated_get(bpy.context.evaluated_depsgraph_get()); skin = obj.to_mesh()
    returned = max((a - b.co).length for a, b in zip(fresh, skin.vertices)); obj.to_mesh_clear()
    neutral = {name: q.to_matrix().to_4x4() for name, q in FOOT_PATCH.neutral_basis(RIG, FOOT_FRAMES).items()}
    basis_error = max(abs(b.matrix_basis[i][j] - neutral.get(b.name, Matrix.Identity(4))[i][j])
                      for b in RIG.pose.bones for i in range(4) for j in range(4))
    root_error = max(abs(root[i][j] - RIG.matrix_world[i][j]) for i in range(4) for j in range(4))
    if returned > 1e-6 or basis_error > 1e-7 or root_error > 1e-9:
        raise RuntimeError('Neutral matrix reset or root invariance failed')
    CLOTH_REPORT['neutralReset'] = {'protected48RestBoneMatrixMaximumDifferenceFrom15': difference,
        'freshVersusRideThenNeutralSkinMaximumDifferenceMeters': returned, 'maximumMatrixBasisExpectedNeutralError': basis_error,
        'rootMatrixMaximumChange': root_error, 'allPoseBonesResetWithFullMatrixBasis': True,
        'authoredNeutralIsNotBindingRest': True, 'identityRequiredExceptTwoExplicitFootQuaternions': True}
    FOOT_REPORT['authoredNeutralPoseLocalQuaternionsWXYZ'] = {name: list(q) for name, q in FOOT_PATCH.neutral_basis(RIG, FOOT_FRAMES).items()}
    FOOT_REPORT['authoredNeutralPoseLocalBasisRows'] = {name: [list(row) for row in matrix] for name, matrix in neutral.items()}
    FOOT_REPORT['doNotDoubleApplyInCalibratedRuntime'] = True
    CLOTH_REPORT['sleeveContainmentAccepted'] = all(row['sampledContainmentPassed'] for row in CLOTH_REPORT['sleeveContainment'])


def studio():
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = 24
    scene.cycles.use_denoising = True; scene.render.threads_mode = 'FIXED'; scene.render.threads = 4
    scene.render.resolution_x = 1200; scene.render.resolution_y = 1000; scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'; scene.render.film_transparent = False
    scene.world = bpy.data.worlds.new('Harry_Review_Studio_World'); scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.10, .13, .18, 1)
    scene.world.node_tree.nodes['Background'].inputs[1].default_value = .35
    scene.view_settings.view_transform = 'AgX'
    floor_mat = bpy.data.materials.new('Review_Floor_Only'); floor_mat.diffuse_color = (.075, .095, .12, 1)
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, 0)); floor = bpy.context.object; floor.name = 'REVIEW_ONLY_Ground'; floor.data.materials.append(floor_mat)
    for name, location, energy, size, color in [('Key', (1.8, 2.5, 3.1), 380, 2.0, (1, .86, .74)), ('Fill', (-2, 1.2, 2), 220, 2.5, (.72, .84, 1)), ('Rim', (0, -2.5, 2.8), 480, 1.6, (.78, .87, 1))]:
        light_data = bpy.data.lights.new('REVIEW_ONLY_' + name, 'AREA'); light_data.energy = energy; light_data.shape = 'DISK'; light_data.size = size; light_data.color = color
        obj = bpy.data.objects.new('REVIEW_ONLY_' + name, light_data); scene.collection.objects.link(obj); obj.location = location; obj.rotation_euler = (Vector((0, 0, .9)) - obj.location).to_track_quat('-Z', 'Y').to_euler()
    data = bpy.data.cameras.new('REVIEW_ONLY_Camera'); camera = bpy.data.objects.new('REVIEW_ONLY_Camera', data); scene.collection.objects.link(camera); scene.camera = camera
    data.type = 'ORTHO'
    return camera


def render_preview(camera, name, location, target, scale, kind='stand'):
    pose(kind)
    camera.location = location; camera.rotation_euler = (Vector(target) - camera.location).to_track_quat('-Z', 'Y').to_euler(); camera.data.ortho_scale = scale
    scene = bpy.context.scene; scene.render.filepath = str(OUT / (name + '.png'))
    bpy.ops.render.render(write_still=True)
    print(json.dumps({'rendered': name, 'actual3D': True}), flush=True)


def main():
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
    make_atlas()
    eyes = append_and_shape(); eye_details(eyes)
    landmarks = fit_landmarks(); prepare_wrist_frames(landmarks); school_uniform(landmarks); hair_and_spectacles(eyes)
    conceal_body_under_cloth(landmarks)
    previous = preserve_attempt15_contract(landmarks)
    prepare_measured_foot_contract()
    shoes(landmarks)
    eye = make_rig(landmarks, eyes)
    for obj in MESHES:
        if obj.name.startswith(('Harry_Official_Eye', 'Harry_Iris')):
            obj['rigidBone'] = 'HARRY_Head'
        bind_weights(obj)
        if obj == BODY:
            FOOT_REPORT['actualSkinFootWeighting'] = FOOT_PATCH.apply_skin_foot_weights(BODY)
    for side, d in landmarks.items():
        socket('HARRY_HAND_SOCKET.' + side, 'HARRY_Hand.' + side, d['wrist'] + d['handAxis'] * .031 + Vector((0, .005, 0)))
        frame = FOOT_FRAMES[side]
        sole_center = (np.array(frame['heelXY']) + np.array(frame['ball'][:2])) / 2
        socket('HARRY_FOOT_CONTACT.' + side, 'HARRY_Foot.' + side, (*sole_center, frame['floorZ']))
        socket('HARRY_BROOM_GRIP_HELPER.' + side, 'HARRY_Hand.' + side, d['wrist'] + d['handAxis'] * .031)
    socket('HARRY_EYE_SOCKET', 'HARRY_Head', eye)
    socket('HARRY_BROOM_SEAT_SOCKET', 'HARRY_Pelvis', (0, -.015, .79))
    append_nimbus_reference()
    verify_preserved_pose_contract(previous)
    verify_attempt17_actual_layers()
    bpy.context.view_layer.update()
    body_weight_counts = [len(v.groups) for v in BODY.data.vertices]
    if min(body_weight_counts) < 1 or max(body_weight_counts) > 4:
        raise RuntimeError('Missing or excessive body skin influences')
    weight_report = {'bodyVertices': len(BODY.data.vertices), 'bodyPolygons': len(BODY.data.polygons), 'bodyVerticesWithMultipleInfluences': sum(n > 1 for n in body_weight_counts), 'maxBodyInfluences': max(body_weight_counts), 'continuousSourceTopologyPreserved': len(BODY.data.vertices) == 10582 and len(BODY.data.polygons) == 10590, 'policy': 'Normalized nearest segment 4-influence authored candidate; actual raised/riding renders required, not automatic deformation acceptance.'}
    profile = {'schemaVersion': 1, 'character': 'Harry Potter, Philosopher Stone school uniform fan candidate', 'actorLikenessAccepted': False, 'userApproved': False, 'runtimeIntegrated': False,
               'source': SOURCE.relative_to(ROOT).as_posix(), 'sourceSha256': SOURCE_SHA, 'builderSha256': SHA(__file__), 'blender': bpy.app.version_string,
               'sourceOpenedAsMainfile': False, 'sourceScriptsExecuted': False, 'automaticScriptsDisabled': True,
               'geometry': 'Official continuous realistic male mesh plus its two correctly rebased official eyes; proportions/face reshaped, independently authored clothing/hair/accessories.',
               'licenseAttribution': 'Blender Foundation Human Base Meshes v1.4.1, CC0 per embedded README. Original README and legacy RainRig CC-BY4 text retained in adjacent third-party provenance.',
               'axes': {'authoring': 'Blender +Z up, +Y forward; official -Y forward rotated pi about Z in geometry before binding', 'export': '+Y up, -Z forward; metres; authored object transforms identity except rigid accessories with local placement'},
               'rootNode': RIG.name, 'semanticBones': SEMANTICS,
               'boneMap': {**{role: SEMANTICS[role] for role in ['root', 'chest', 'head']}, 'hips': SEMANTICS['pelvis'], **{role + '.' + side: SEMANTICS[role + '.' + side] for role in ['upperArm', 'forearm', 'hand', 'thigh', 'shin', 'foot'] for side in ['L', 'R']}},
               'handSockets': {side: 'HARRY_HAND_SOCKET.' + side for side in ['L', 'R']},
               'eyeHeight': eye.z,
               'restBonesBlender': [{'name': b.name, 'parent': b.parent.name if b.parent else None, 'head': list(b.head_local), 'tail': list(b.tail_local), 'length': b.length, 'matrixLocalRows': [list(row) for row in b.matrix_local], 'deform': b.use_deform} for b in RIG.data.bones],
               'landmarksBlender': {side: {key: list(value) if isinstance(value, Vector) else value for key, value in d.items()} for side, d in landmarks.items()},
               'eyeCenterBlender': list(eye), 'irisGeometryClearance': EYE_CLEARANCES, 'outwardSurfaceChecks': SURFACE_CHECKS, 'skinWeights': weight_report,
               'clothTopologyAndWeights': CLOTH_REPORT,
               'footBindingAndAuthoredNeutral': FOOT_REPORT,
               'exportedDefaultNodesAreAuthoredNeutralNotBindingRest': True,
               'legacyActualExportedRestJointsLabel': 'Actual glTF default node pose, including the explicit Foot neutral; binding rest is restBonesBlender and the actual glTF inverseBindMatrices.',
               'localReviewGate': {'sleevePosedContainmentPassed': CLOTH_REPORT['sleeveContainmentAccepted'],
                   'backPanelMaterialLayersPassed': all(row['passed'] for row in CLOTH_REPORT['attempt16dBackPanelMaterialRays']),
                   'mode': 'actual uniform/collar and ankle/shoe closeups' if ARGS.local_review else 'pose/full review explicitly selected',
                   'sampledGarmentLayersPassed': CLOTH_REPORT['attempt17SampledGarmentLayersPassed'],
                   'remainingUnaccepted': ['Actual outfit visual review remains required', 'film face/hair/skin likeness', 'matched first-person sleeve export']},
               'robeHelperBones': {role: name for role, name in SEMANTICS.items() if role.startswith('robe')},
               'robeRideDrivers': {'control': 'seated/broom ride blend 0..1; slerp identity to measured local delta; applies only skirt helpers', 'localDeltaWXYZ': ROBE_DRIVERS},
               'fingerGripLocalDeltas': GRIP_QUATERNIONS,
               'actualNimbusContact': CONTACT_REPORT,
               'runtimeBudget': {'targetTriangles': [60000, 100000], 'targetMaterials': [8, 12], 'atlasSize': [2048, 2048]},
               'reviewRequired': ['Youth facial likeness, hair shape and movie costume fidelity', 'Continuous elbow/knee/wrist/finger deformation in actual poses', 'Cloth interpenetration and robe behaviour while riding', 'Blender Cycles studio materials and lighting do not prove Three.js appearance; actual exported material extensions recorded below', 'Matched first-person hand mesh and new player adapter are not implemented']}
    pose('stand')
    points = [obj.matrix_world @ vertex.co for obj in MESHES for vertex in obj.data.vertices]
    profile['restBoundsBlender'] = {'min': [min(p[i] for p in points) for i in range(3)], 'max': [max(p[i] for p in points) for i in range(3)]}
    profile['height'] = profile['restBoundsBlender']['max'][2] - profile['restBoundsBlender']['min'][2]
    if abs(profile['height'] - previous['height']) > 2e-6 or abs(profile['eyeHeight'] - previous['eyeHeight']) > 2e-6:
        raise RuntimeError('Attempt16 changed player height or eye height')
    blend = OUT / 'editable.blend'; bpy.ops.wm.save_as_mainfile(filepath=str(blend))
    runtime_copies = runtime_mesh_copies()
    bpy.ops.object.select_all(action='DESELECT'); RIG.select_set(True)
    for obj in runtime_copies:
        obj.select_set(True)
    for obj in RIG.children_recursive:
        if obj.type == 'EMPTY':
            obj.select_set(True)
    glb = OUT / 'harry-player-candidate.glb'
    bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', use_selection=True, export_yup=True, export_animations=False, export_skins=True, export_all_influences=False, export_apply=True, export_image_format='AUTO', export_materials='EXPORT', export_extras=True)
    exported = gltf_profile(glb); profile.update(exported)
    profile['runtimeMeshConsolidation'] = {'editableMeshObjects': len(MESHES), 'exportedMeshes': exported['meshCount'], 'geometryDecimated': False, 'method': 'Join copied non-body skins only; retain original separate editable objects and complete body skin.'}
    for obj in runtime_copies:
        mesh = obj.data; bpy.data.objects.remove(obj, do_unlink=True)
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)
    profile['runtimeBudget']['actualTriangles'] = exported['triangles']; profile['runtimeBudget']['actualMaterials'] = len(exported['materials'])
    profile['runtimeBudget']['overTriangleBudget'] = exported['triangles'] > 100000; profile['runtimeBudget']['overMaterialBudget'] = len(exported['materials']) > 12
    profile['blendSha256'] = SHA(blend); profile['glbSha256'] = SHA(glb)
    profile['sourceUnchanged'] = SHA(SOURCE) == SOURCE_SHA
    if not profile['sourceUnchanged']:
        raise RuntimeError('Protected official source changed')
    write_json('rig-profile.json', profile)
    with (OUT / 'README.md').open('x', encoding='utf-8') as handle:
        handle.write('# Harry player candidate\n\nEditable independent fan-art candidate, not an accepted actor likeness or film production asset.\n\nBase geometry: Blender Foundation Human Base Meshes v1.4.1, CC0 per official embedded README. The original source and both embedded license texts remain preserved in the adjacent third-party folder. Clothing, hair, glasses, skinning and textures are newly authored here.\n\nThe official library was appended as three mesh objects, never opened as mainfile; automatic scripts remained disabled. Preview images use actual 3D runtime-level geometry in a CPU Cycles studio. No game runtime is replaced. See rig-profile.json for actual budgets, rest transforms, semantic bones and known limits.\n')
    print(json.dumps({'assetReady': str(glb.relative_to(ROOT)), 'triangles': exported['triangles'], 'materials': len(exported['materials']), 'joints': exported['actualExportedJointCount'], 'profile': str((OUT / 'rig-profile.json').relative_to(ROOT))}), flush=True)
    if ARGS.render:
        camera = studio()
        if ARGS.local_review:
            render_preview(camera, '07-collar-uniform-standing-close', (.15, 2.1, 1.42), (0, .04, 1.25), .60)
            render_preview(camera, '10-ankles-shoes-standing-close', (.10, 1.8, .24), (0, .04, .115), .61)
        elif ARGS.action_review or ARGS.pose_review:
            render_preview(camera, '01-front', (0, 3.5, .94), (0, 0, .80), 2.0)
            render_preview(camera, '05-raised-hand', (2.1, 3.3, 1.65), (0, 0, .9), 2.0, 'raised-hand')
            render_preview(camera, '06-riding-pose', (2.5, 3.4, 1.5), (0, .12, .8), 2.25, 'riding')
            render_preview(camera, '07-collar-uniform-standing-close', (.15, 2.1, 1.42), (0, .04, 1.25), .60)
            render_preview(camera, '10-ankles-shoes-standing-close', (.10, 1.8, .24), (0, .04, .115), .61)
            if ARGS.action_review:
                render_preview(camera, '07-collar-close', (.18, 1.7, 1.40), (0, .04, 1.335), .38)
                render_preview(camera, '08-cuff-standing-close', (1.2, 2.2, .94), (.29, .08, .85), .38)
                render_preview(camera, '09-cuff-raised-close', (2.1, 3.3, 1.65), (.22, .06, 1.4), .48, 'raised-hand')
        elif not ARGS.front_only:
            lenses = [obj for obj in MESHES if obj.name.startswith('Harry_Clear_Lens_')]
            for obj in lenses:
                obj.hide_render = True
            render_preview(camera, '04a-face-no-lens-diagnostic', (.12, .9, 1.54), (0, .02, eye.z + .025), .34)
            for obj in lenses:
                obj.hide_render = False
            render_preview(camera, '04-face-close', (.12, .9, 1.54), (0, .02, eye.z + .025), .34)
        if not (ARGS.action_review or ARGS.pose_review or ARGS.local_review):
            render_preview(camera, '01-front', (0, 3.5, .94), (0, 0, .80), 2.0)
        if not ARGS.quick_preview and not ARGS.front_only and not (ARGS.action_review or ARGS.pose_review or ARGS.local_review):
            render_preview(camera, '02-side', (3.5, 0, .94), (0, 0, .80), 2.0)
            render_preview(camera, '03-back', (0, -3.5, .94), (0, 0, .80), 2.0)
            render_preview(camera, '05-raised-hand', (2.1, 3.3, 1.65), (0, 0, .9), 2.0, 'raised-hand')
            render_preview(camera, '06-riding-pose', (2.5, 3.4, 1.5), (0, 0, .8), 2.0, 'riding')
        pose('stand')
        bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'review-studio.blend'))
        write_json('preview-report.json', {'actual3D': True, 'engine': 'CYCLES', 'device': 'CPU', 'threads': 4, 'samples': 24, 'images': [{'file': p.name, 'sha256': SHA(p)} for p in sorted(OUT.glob('0*.png'))], 'runtimeGeometryLevels': True, 'filmQualityAccepted': False})


try:
    main()
except Exception:
    write_json('construction-checks-failed.json', CLOTH_REPORT)
    with (OUT / 'failure.txt').open('x', encoding='utf-8') as handle:
        handle.write(traceback.format_exc())
    try:
        bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'failure-scene.blend'))
    except Exception:
        pass
    raise
