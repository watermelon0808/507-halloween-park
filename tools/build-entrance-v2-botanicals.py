"""Assemble licensed Poly Haven plants for the independent E2 review scene.

Run with Blender --background --factory-startup --python this-file.  This does
not render, alter the downloaded sources, or modify the landscape/master pack.
"""
from pathlib import Path
import sys, json, math, random, hashlib
import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from entrance_v2_common import reset, finish_pack

OUT = ROOT / 'assets/production/entrance-lake-v2'
MANIFEST = OUT / 'third-party/sources.json'
SOURCES = json.loads(MANIFEST.read_text(encoding='utf-8'))
COL = reset('ASSET_E2_BOTANICALS')
RNG = random.Random(2816)
TEMPLATES, IMPORTS, IMAGES, PLACEMENTS = {}, [], [], []


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def empty(name, parent=None):
    o = bpy.data.objects.new(name, None)
    COL.objects.link(o)
    o.parent = parent
    o['authoring_scope'] = 'Licensed mesh composition; not original plant mesh'
    return o


ROOT_NODE = empty('E2_BOTANICALS_ROOT')
ROOT_NODE['license'] = 'CC0; see botanicals.json for per-asset attribution'


def mesh_bounds(data):
    return [min(v.co[i] for v in data.vertices) for i in range(3)] + [
        max(v.co[i] for v in data.vertices) for i in range(3)]


def import_plants(asset, selected):
    """Only append selected complete plants, never source display resources."""
    assert asset['license'] == 'CC0'
    blend = ROOT / asset['editableSource']
    for record in asset['files']:
        p = ROOT / record['path']
        assert p.stat().st_size == record['bytes'], str(p)
        assert sha(p) == record['sha256'], str(p)
    before = set(bpy.data.images)
    with bpy.data.libraries.load(str(blend), link=False) as (available, loaded):
        assert set(selected).issubset(available.objects), selected
        loaded.objects = list(selected)
    bpy.context.view_layer.update()
    for source in loaded.objects:
        assert source and source.type == 'MESH'
        assert not source.modifiers, (source.name, 'unexpected source modifier')
        data = source.data.copy()
        data.name = 'E2_CC0_' + source.name
        data.transform(source.matrix_world)
        bounds = mesh_bounds(data)
        # Source objects form an asset-library display row. Remove that row
        # offset once, preserving UVs, normals, materials and the actual shape.
        offset = Vector(((bounds[0] + bounds[3]) / 2,
                         (bounds[1] + bounds[4]) / 2, bounds[2]))
        data.transform(Matrix.Translation(-offset))
        data.update()
        if not data.uv_layers:
            # Fir's upstream shader deliberately reads a CORNER float3
            # attribute named UVMap. Preserve it, and expose the identical XY
            # coordinates as a UV layer for normal mapping/tool compatibility.
            attr = data.attributes.get('UVMap')
            assert attr and attr.domain == 'CORNER' and attr.data_type == 'FLOAT_VECTOR', source.name
            source_uv = [tuple(item.vector)[:2] for item in attr.data]
            uv = data.uv_layers.new(name='E2_SourceUV')
            for i, value in enumerate(source_uv):
                uv.data[i].uv = value
            data['source_uv_attribute_preserved'] = 'UVMap float3 CORNER; XY copied to E2_SourceUV'
        data['original_mesh_author'] = json.dumps(asset['authors'])
        data['license'] = asset['license']
        data['source_uri'] = asset['page']
        TEMPLATES[source.name] = (data, asset['id'], mesh_bounds(data))
        for material in data.materials:
            if not material:
                continue
            material['source_asset'] = asset['id']
            material['license'] = 'CC0'
            # Deliberately no e2_key: root's common PBR rebinding must not
            # overwrite the source photograph/alpha/roughness/normal graph.
        IMPORTS.append({'asset': asset['id'], 'object': source.name,
                        'source': asset['editableSource'],
                        'sourceSHA256': sha(blend), 'bounds': bounds,
                        'uniqueVertices': len(data.vertices),
                        'uniquePolygons': len(data.polygons),
                        'authors': asset['authors'], 'license': asset['license'],
                        'page': asset['page'], 'licensePage': asset['licensePage']})
        bpy.data.objects.remove(source)
    for image in set(bpy.data.images) - before:
        if image.source != 'FILE':
            continue
        original = image.filepath
        basename = Path(original.replace('\\', '/')).name
        texture = blend.parent / 'textures' / basename
        assert texture.is_file(), (image.name, original, str(texture))
        image.filepath = str(texture)
        image.reload()
        assert image.size[0] > 0 and image.size[1] > 0, str(texture)
        # Force decoding before packing; an unresolved lazy image is failure.
        first_pixel = float(image.pixels[0])
        image.pack()
        assert image.packed_file, str(texture)
        IMAGES.append({'name': image.name, 'source': texture.relative_to(ROOT).as_posix(),
                       'size': list(image.size), 'colorspace': image.colorspace_settings.name,
                       'packed': True, 'sourceSHA256': sha(texture),
                       'firstPixelFinite': math.isfinite(first_pixel)})


selected = {
    'periwinkle_plant': [f'periwinkle_plant_{i:02}_LOD0' for i in range(1, 7)],
    'shrub_03': [f'shrub_03_{c}_LOD0' for c in 'abcd'],
    'fern_02': [f'fern_02_{c}' for c in 'abcd'],
    'fir_tree_01': [f'fir_tree_01_{c}_LOD2' for c in 'abc'],
}
for asset in SOURCES['assets']:
    import_plants(asset, selected[asset['id']])


def plant(template, position, height, parent, *, spread=1, rotation=None, role=''):
    data, asset_id, bounds = TEMPLATES[template]
    native_height = bounds[5] - bounds[2]
    s = height / native_height
    o = bpy.data.objects.new(f'E2_CC0_{role}_{len(PLACEMENTS):03}', data)
    COL.objects.link(o)
    o.parent = parent
    o.location = position
    o.scale = (s * spread, s * spread, s)
    o.rotation_euler.z = RNG.uniform(0, math.tau) if rotation is None else rotation
    o['mesh_source_asset'] = asset_id
    o['source_object'] = template
    o['composition_role'] = role
    PLACEMENTS.append({'name': o.name, 'root': parent.name, 'template': template,
                       'position': list(position), 'height': height,
                       'scale': list(o.scale), 'rotation': o.rotation_euler.z,
                       'role': role})
    return o


flowers = selected['periwinkle_plant']
ferns = selected['fern_02']
shrubs = selected['shrub_03']

# The original urns remain stone geometry in landscape.blend. Their soil is
# 1.07 local metres at the existing 1.08 scale. New plants start at that soil.
for side, label in [(-1, 'LEFT'), (1, 'RIGHT')]:
    group = empty('E2_BOTANICAL_FRONT_URN_' + label, ROOT_NODE)
    cx, cy, soil = side * 7.7, -5.5, 1.07 * 1.08
    for i in range(21):
        a = i * 2.399963
        r = .41 * math.sqrt((i + .4) / 21)
        plant(flowers[i % 6], (cx + r * math.cos(a), cy + r * math.sin(a), soil),
              RNG.uniform(.34, .57), group, spread=1.15, role='urn-flower')
    for i in range(5):
        a = i * math.tau / 5 + .2
        plant(ferns[i % 4], (cx + .22 * math.cos(a), cy + .22 * math.sin(a), soil),
              RNG.uniform(.29, .41), group, spread=.85, rotation=a, role='urn-fern')

    group = empty('E2_BOTANICAL_FRONT_BEDS_' + label, ROOT_NODE)
    # Low edge, flowering middle, taller small-leaf background: irregular
    # clumps instead of a single enlarged card or a hard clipped hedge.
    for i in range(9):
        x = side * (7.50 + .10 * math.sin(i * 1.7))
        y = -7.95 + i * .48
        plant(ferns[i % 4], (x, y, .025), RNG.uniform(.26, .39), group,
              spread=.95, role='low-front-edge')
    for i in range(32):
        x = side * RNG.uniform(7.75, 8.65)
        y = RNG.uniform(-7.75, -3.7)
        plant(flowers[i % 6], (x, y, .025), RNG.uniform(.33, .58), group,
              spread=1.15, role='flowering-middle')
    for i in range(12):
        x = side * RNG.uniform(8.55, 9.65)
        y = RNG.uniform(-7.65, -3.65)
        plant(shrubs[i % 4], (x, y, .02), RNG.uniform(.57, .88), group,
              spread=1.4, role='back-small-leaf-shrub')
    # Existing stone-edged inner/outer beds beside the ticket-window approach.
    for cx, cy, rx, ry in [(side * 7.55, -3.1, .52, .95),
                           (side * 13.35, -3.1, .89, 1.35)]:
        for i in range(15):
            a = i * 2.399963
            r = math.sqrt((i + .5) / 15)
            plant(flowers[i % 6], (cx + rx * r * math.cos(a), cy + ry * r * math.sin(a), .16),
                  RNG.uniform(.34, .54), group, spread=1.12, role='ticket-bed-flower')
        for i in range(6):
            a = i * math.tau / 6
            plant(ferns[i % 4], (cx + rx * .58 * math.cos(a), cy + ry * .58 * math.sin(a), .15),
                  RNG.uniform(.27, .43), group, role='ticket-bed-fern')

forest = empty('E2_BOTANICAL_FAR_FOREST', ROOT_NODE)
# Behind the coaster and manor, not inside their footprints or the Ferris.
tree_points = [(x, 125.0 + .6 * math.sin(i * 1.2))
               for i, x in enumerate([-50 + 5 * i for i in range(20)])]
tree_points += [(-10 + 5 * i, 112.0 + (i % 3) * 2.25) for i in range(12)]
tree_points += [(37 + (i % 2) * 7, 98.0 + (i // 2) * 5.0) for i in range(8)]
for i, (x, y) in enumerate(tree_points):
    template = selected['fir_tree_01'][i % 3]
    # Actual three authored fir shapes; additionally vary silhouette, not mesh.
    height = (14.0, 11.3, 12.4)[i % 3] * RNG.uniform(.91, 1.12)
    plant(template, (x, y, 0), height, forest,
          spread=RNG.uniform(.90, 1.06), role='far-shore-fir')

bpy.context.view_layer.update()
bounds = []
exclusions = {'movedFerris': (-29, 77, -1, 92),
              'movedManor': (0, 88, 28, 106),
              'sourceCoaster': (-58, 87, -17, 120.34)}
for o in COL.all_objects:
    if o.type != 'MESH':
        continue
    pts = [o.matrix_world @ Vector(v) for v in o.bound_box]
    b = [min(p[i] for p in pts) for i in range(3)] + [max(p[i] for p in pts) for i in range(3)]
    bounds.append({'name': o.name, 'min': b[:3], 'max': b[3:]})
    if o['composition_role'] == 'far-shore-fir':
        for key, (x0, y0, x1, y1) in exclusions.items():
            assert b[3] < x0 or b[0] > x1 or b[4] < y0 or b[1] > y1, (o.name, key, b)
    elif o['composition_role'] != 'ticket-bed-fern' and o['composition_role'] != 'ticket-bed-flower':
        assert b[0] > 6 or b[3] < -6, (o.name, 'main route')

# Drop unlinked imported originals; the scene keeps only selected plants.
for o in list(bpy.data.objects):
    if o.users == 0:
        bpy.data.objects.remove(o)
for d in list(bpy.data.meshes):
    if d.users == 0:
        bpy.data.meshes.remove(d)

report = finish_pack(COL, OUT / 'packs/botanicals.blend', {
    'root': ROOT_NODE.name, 'rootGroups': [o.name for o in ROOT_NODE.children],
    'authorshipScope': 'Original composition of credited CC0 source meshes; plant meshes are not claimed original',
    'selectedSourceObjects': IMPORTS, 'packedImages': IMAGES,
    'instances': PLACEMENTS, 'instanceBounds': bounds, 'firTreeInstances': len(tree_points),
    'sourceFilesVerified': sum(len(a['files']) for a in SOURCES['assets']),
    'selectedLODs': {'closePlants': 'LOD0; fern native complete meshes', 'farTrees': 'LOD2, complete a/b/c trees'},
    'legacyHideRule': {
        'dataNameContains': 'Hydrangea individual curved four petal florets',
        'ancestorNameContainsAny': ['Hero foreground flower urn', 'Ticket forecourt inner layered bed',
                                   'Ticket forecourt outer layered bed'],
        'preserve': 'All stone urn bodies, planting soil, borders and original files'},
    'packedSourceLicense': 'CC0 https://polyhaven.com/license',
    'gameIntegrated': False, 'rendered': False, 'originalLandscapeChanged': False,
    'placementExclusions': exclusions,
})
print('BOTANICALS_READY', len(PLACEMENTS), len(IMAGES), flush=True)
