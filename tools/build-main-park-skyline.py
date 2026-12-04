"""Build the main park's distant island cliffs in Blender, preserving the compressed town."""
from collections import defaultdict
from hashlib import sha256
import json
from math import ceil, cos, hypot, sin
from pathlib import Path
import struct
import tempfile

import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon


ROOT = Path(__file__).resolve().parents[1]
MASTER = ROOT / 'assets/production/world-v1/sky-world-H-08'
OLD_LOD = ROOT / 'assets/world-v1/sky-stream-h-01/sky-district-lod-H-08.glb'
OUT = ROOT / 'assets/world-v1/main-park-skyline'
MATERIALS = ('H_rock', 'H_fracture')


def read_glb(path):
    raw = path.read_bytes()
    json_bytes = struct.unpack_from('<I', raw, 12)[0]
    return json.loads(raw[20:20 + json_bytes]), bytearray(raw[28 + json_bytes:])


def write_glb(path, doc, payload):
    doc['buffers'][0]['byteLength'] = len(payload)
    header = json.dumps(doc, separators=(',', ':')).encode()
    header += b' ' * (-len(header) % 4)
    payload += b'\0' * (-len(payload) % 4)
    path.write_bytes(struct.pack('<4sIII4s', b'glTF', 2, 28 + len(header) + len(payload),
                                 len(header), b'JSON')
                     + header + struct.pack('<I4s', len(payload), b'BIN\0') + payload)


def sample_shore(polygon):
    """Keep every cape and cove. Additional stations let long ledges break and shift."""
    points = []
    for a, b in zip(polygon, polygon[1:] + polygon[:1]):
        count = ceil(hypot(b[0] - a[0], b[1] - a[1]) / 6)
        for i in range(count):
            t = i / count
            points.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return points


def rock_bed(name, polygon, height, depth, shift, phase, materials):
    shore = sample_shore(polygon)
    cx = sum(x for x, y in polygon) / len(polygon)
    cy = sum(y for x, y in polygon) / len(polygon)
    span_x = max(x for x, y in shore) - min(x for x, y in shore)
    span_y = max(y for x, y in shore) - min(y for x, y in shore)
    verts, faces, fracture = [], [], []

    # Short vertical cliffs step back onto sloping shelves. Their slopes and
    # plan offsets follow a dipping stratum instead of converging at one apex.
    rings = [(1, 1, 0), (1.001, .997, .17), (.90, .93, .23), (.87, .90, .47),
             (.75, .78, .51), (.68, .70, .76), (.50, .55, .85), (.39, .36, 1)]
    for level, (sx, sy, drop) in enumerate(rings):
        for i, (x, y) in enumerate(shore):
            u, v = (x - cx) / span_x, (y - cy) / span_y
            grain = sin(x * .15 + y * .081 + phase)
            dip = .40 * u - .31 * v + .19 * sin(x * .071 - y * .046 + phase)
            cut = .086 * sin(11 * u + 2 * v + phase) + .055 * cos(9 * v + phase)
            # Strata break and slide out of sight at different points along
            # the coast, instead of becoming parallel stripes around the island.
            band = (level + 1) // 2
            ledge = (.55 + .45 * sin(x * .063 + y * .047 + phase + band * 1.65)) ** 1.8
            slope_x, slope_y = 1 - .61 * drop, 1 - .64 * drop
            breakage = .035 * sin(x * .19 - y * .077 + band * .9 + phase)
            sx_cut = slope_x + (sx - slope_x) * ledge + drop * (cut + .03 * grain + breakage)
            sy_cut = slope_y + (sy - slope_y) * ledge + drop * (cut - .04 * grain - breakage)
            xx = cx + (x - cx) * sx_cut + drop * shift[0]
            yy = cy + (y - cy) * sy_cut + drop * shift[1]
            z = height - .15 - drop * depth * (1 + dip) + min(drop * 4, 1) * (
                grain * 1.35 + 1.7 * cos(x * .061 - y * .134 + .6 * band + phase))
            verts.append((xx, yy, z))
        if level:
            for i, p in enumerate(shore):
                j = (i + 1) % len(shore)
                a, b = (level - 1) * len(shore), level * len(shore)
                faces.append((a + i, b + i, b + j, a + j))
                fracture.append(level in (2, 4, 6) and sin(p[0] * .10 + p[1] * .036 + phase + level) > .83)

    base = (len(rings) - 1) * len(shore)
    # Tessellate the offset, irregular footprint; a fan would give the rock
    # a visible radial crease when viewed from the paths directly below it.
    outline = [Vector((x, y, 0)) for x, y, z in verts[base:]]
    for tri in tessellate_polygon([outline]):
        faces.append(tuple(base + j for j in reversed(tri)))
        fracture.append(False)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    mesh.validate(verbose=False)
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(ob)
    for mat in materials:
        mesh.materials.append(mat)
    uv = mesh.uv_layers.new(name='Strata projection')
    for face, is_fracture in zip(mesh.polygons, fracture):
        face.material_index = int(is_fracture)
        n = face.normal
        for i in face.loop_indices:
            x, y, z = mesh.vertices[mesh.loops[i].vertex_index].co
            if abs(n.z) > .70:
                st = x, y
            elif abs(n.x) > abs(n.y):
                st = y, z + .14 * y
            else:
                st = x, z + .14 * x
            uv.data[i].uv = (st[0] / 13, st[1] / 13)
    return ob


def splice_cliffs(template, payload, cliffs, cliff_bytes):
    """Leave every town node/material and every shared texture URI byte-for-byte intact."""
    views = {}
    accessors = {}
    def remap(index):
        if index in accessors:
            return accessors[index]
        accessor = dict(cliffs['accessors'][index])
        old = accessor['bufferView']
        if old not in views:
            view = dict(cliffs['bufferViews'][old])
            offset, size = view.get('byteOffset', 0), view['byteLength']
            payload.extend(b'\0' * (-len(payload) % 4))
            view.update(buffer=0, byteOffset=len(payload))
            payload.extend(cliff_bytes[offset:offset + size])
            views[old] = len(template['bufferViews'])
            template['bufferViews'].append(view)
        accessor['bufferView'] = views[old]
        accessors[index] = len(template['accessors'])
        template['accessors'].append(accessor)
        return accessors[index]

    by_material = defaultdict(list)
    for mesh in cliffs['meshes']:
        for prim in mesh['primitives']:
            name = cliffs['materials'][prim['material']]['name']
            by_material[name].append(dict(indices=remap(prim['indices']),
                attributes={key: remap(idx) for key, idx in prim['attributes'].items()}))
    assert set(by_material) == set(MATERIALS)
    for node in template['nodes']:
        if 'mesh' not in node:
            continue
        mesh = template['meshes'][node['mesh']]
        orig = mesh['primitives'][0]['material']
        name = template['materials'][orig]['name']
        if name in by_material:
            mesh['name'] = 'Layered suspended cliffs — ' + name
            mesh['primitives'] = [dict(prim, material=orig) for prim in by_material.pop(name)]
    assert not by_material


def compact_geometry(doc, payload):
    """Remove old buried rocks, including their compressed data, from the download."""
    assert not any(key in doc for key in ('animations', 'skins'))
    prims = [p for mesh in doc['meshes'] for p in mesh['primitives']]
    assert not any('targets' in p or 'extensions' in p for p in prims)
    indices = sorted({i for p in prims for i in (*p['attributes'].values(), p['indices'])})
    remap = {idx: i for i, idx in enumerate(indices)}
    for p in prims:
        p['attributes'] = {k: remap[i] for k, i in p['attributes'].items()}
        p['indices'] = remap[p['indices']]
    doc['accessors'] = [doc['accessors'][i] for i in indices]
    refs = doc['accessors'] + [im for im in doc['images'] if 'bufferView' in im]
    assert not any('sparse' in ref for ref in refs)
    indices = sorted({ref['bufferView'] for ref in refs})
    remap = {idx: i for i, idx in enumerate(indices)}
    for ref in refs:
        ref['bufferView'] = remap[ref['bufferView']]
    doc['bufferViews'] = [doc['bufferViews'][i] for i in indices]
    result = bytearray()
    for view in doc['bufferViews']:
        for loc in [view, *view.get('extensions', {}).values()]:
            if loc['buffer'] == 0:
                start = loc.get('byteOffset', 0)
                result.extend(b'\0' * (-len(result) % 4))
                loc['byteOffset'] = len(result)
                result.extend(payload[start:start + loc['byteLength']])
    return result


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    outlines = json.loads((MASTER / 'floor-support.json').read_text())['masksNative']
    materials = [bpy.data.materials.new(name) for name in MATERIALS]
    strata = [('west', 100, 24, (-12, -7), .7), ('core', 100, 35, (18, -16), 2.7),
              ('front', 106, 19, (6, 5), 5.4)]
    for name, top, thickness, shift, phase in strata:
        ob = rock_bed(name, outlines[name], top, thickness, shift, phase, materials)
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
    bpy.ops.object.join()
    with tempfile.TemporaryDirectory() as temp:
        exported = Path(temp) / 'cliffs.glb'
        bpy.ops.export_scene.gltf(filepath=str(exported), export_format='GLB', use_selection=True,
                                  export_texcoords=True, export_normals=True, export_animations=False)
        template, payload = read_glb(OLD_LOD)
        cliffs, binary = read_glb(exported)
        splice_cliffs(template, payload, cliffs, binary)
        payload = compact_geometry(template, payload)
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / 'isles.glb'
    write_glb(path, template, payload)
    asset = dict(id='main-park-skyline', kind='distant-district', url='/assets/world-v1/main-park-skyline/isles.glb',
                 bytes=path.stat().st_size, sha256=sha256(path.read_bytes()).hexdigest())
    (OUT / 'layout.json').write_text(json.dumps({'asset': asset}, indent=2) + '\n', encoding='utf8')
    print(asset)


if __name__ == '__main__':
    main()
