"""Read-only GLB inspection and byte-identical staging of user photo props."""
from pathlib import Path
import hashlib, json, math, shutil, struct

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets/production/world-v1/user-photo'
OUT.mkdir(parents=True, exist_ok=True)
TEXTURES = OUT / 'inspection-textures'
TEXTURES.mkdir(exist_ok=True)
INPUTS = {
    'figure': Path('C:/Users/ROG/Desktop/507/模型/3d model素材(1).glb'),
    'sofa': Path('C:/Users/ROG/Desktop/507/模型/棕色皮革沙发3d模型(1).glb'),
}

def sha(path):
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def copy_exact(source, target):
    if target.exists():
        assert sha(source) == sha(target), 'Preserve existing derivative with different bytes: ' + str(target)
    else:
        shutil.copy2(source, target)
    assert sha(source) == sha(target)

IDENTITY = [[1 if row == column else 0 for column in range(4)] for row in range(4)]

def multiply(a, b):
    return [[sum(a[row][k]*b[k][column] for k in range(4)) for column in range(4)] for row in range(4)]

def local(node):
    if 'matrix' in node:
        return [[node['matrix'][row+column*4] for column in range(4)] for row in range(4)]
    x, y, z, w = node.get('rotation', [0, 0, 0, 1])
    rotation = [[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]]
    scale = node.get('scale', [1, 1, 1]); translation = node.get('translation', [0, 0, 0])
    return [[rotation[row][column]*scale[column] for column in range(3)] + [translation[row]] for row in range(3)] + [[0, 0, 0, 1]]

def image_size(image):
    if image[:8] == b'\x89PNG\r\n\x1a\n':
        return list(struct.unpack_from('>II', image, 16))
    if image[:2] == b'\xff\xd8':
        offset = 2
        while offset < len(image)-9:
            if image[offset] != 255: offset += 1; continue
            while image[offset] == 255: offset += 1
            marker = image[offset]; offset += 1
            if marker in [0xd8, 0xd9]: continue
            length = struct.unpack_from('>H', image, offset)[0]
            if marker in [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]:
                height, width = struct.unpack_from('>HH', image, offset+3); return [width, height]
            offset += length
    return None

records = []
for identifier, source in INPUTS.items():
    protected = sha(source)
    original = OUT / ('source-' + identifier + '.glb')
    runtime = ROOT / ('assets/world-v1/user-photo-' + identifier + '.glb')
    copy_exact(source, original)
    copy_exact(source, runtime)
    raw = source.read_bytes()
    assert raw[:4] == b'glTF' and struct.unpack_from('<I', raw, 4)[0] == 2
    json_size = struct.unpack_from('<I', raw, 12)[0]
    document = json.loads(raw[20:20+json_size])
    binary = memoryview(raw)[20+json_size+8:]
    low, high = [math.inf]*3, [-math.inf]*3
    geometry_bytes, vertices, triangles, primitive_count = set(), 0, 0, 0
    node_records = []

    def visit(index, parent):
        global vertices, triangles, primitive_count, low, high
        node = document['nodes'][index]
        world = multiply(parent, local(node))
        if 'mesh' in node:
            primitives = document['meshes'][node['mesh']]['primitives']
            node_records.append({'name': node.get('name'), 'worldMatrixColumnMajor': [world[row][column] for column in range(4) for row in range(4)], 'primitives': len(primitives), 'skin': node.get('skin')})
            for primitive in primitives:
                primitive_count += 1
                accessor = document['accessors'][primitive['attributes']['POSITION']]
                vertices += accessor['count']
                count = document['accessors'][primitive['indices']]['count'] if 'indices' in primitive else accessor['count']
                if primitive.get('mode', 4) == 4:
                    triangles += count // 3
                for attribute in list(primitive['attributes'].values()) + ([primitive['indices']] if 'indices' in primitive else []):
                    view = document['accessors'][attribute].get('bufferView')
                    if view is not None:
                        geometry_bytes.add(view)
                points = [[sum(world[row][column]*point[column] for column in range(4)) for row in range(3)] for point in [[x, y, z, 1] for x in [accessor['min'][0], accessor['max'][0]] for y in [accessor['min'][1], accessor['max'][1]] for z in [accessor['min'][2], accessor['max'][2]]]]
                low = [min(low[row], min(point[row] for point in points)) for row in range(3)]; high = [max(high[row], max(point[row] for point in points)) for row in range(3)]
        for child in node.get('children', []):
            visit(child, world)

    for index in document['scenes'][document.get('scene', 0)]['nodes']:
        visit(index, IDENTITY)

    images = []
    for index, description in enumerate(document.get('images', [])):
        if 'bufferView' not in description:
            images.append({'index': index, 'description': description, 'embedded': False})
            continue
        view = document['bufferViews'][description['bufferView']]
        image = bytes(binary[view.get('byteOffset', 0):view.get('byteOffset', 0)+view['byteLength']])
        extension = {'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp'}.get(description.get('mimeType'), '.bin')
        target = TEXTURES / (identifier + '-image-' + str(index) + extension)
        target.write_bytes(image)
        size = image_size(image)
        images.append({'index': index, 'description': description, 'embedded': True, 'bytes': len(image), 'sha256': hashlib.sha256(image).hexdigest(), 'size': size, 'inspectionFile': target.relative_to(ROOT).as_posix(), 'rgba8WithMipEstimateBytes': math.ceil(size[0]*size[1]*4*4/3) if size else None, 'originalImageBytesPreserved': True})

    materials = []
    for index, material in enumerate(document.get('materials', [])):
        textures = {}
        for channel, value in {**material.get('pbrMetallicRoughness', {}), **material}.items():
            if channel.endswith('Texture') and isinstance(value, dict):
                texture = document['textures'][value['index']]
                textures[channel] = {'texture': value['index'], 'image': texture.get('source'), 'texCoord': value.get('texCoord', 0)}
        materials.append({'index': index, 'definitionPreserved': material, 'textureChannels': textures})
    size = [high[row]-low[row] for row in range(3)]
    record = {'id': identifier, 'providedOriginal': str(source), 'originalBytes': len(raw), 'source': original.relative_to(ROOT).as_posix(), 'runtime': runtime.relative_to(ROOT).as_posix(), 'sha256': protected, 'byteIdenticalSourceAndRuntime': True, 'assetMetadataPreserved': document.get('asset', {}), 'extensionsUsed': document.get('extensionsUsed', []), 'meshNodes': node_records, 'meshCount': len(document.get('meshes', [])), 'primitives': primitive_count, 'vertices': vertices, 'triangles': triangles, 'animations': len(document.get('animations', [])), 'skins': len(document.get('skins', [])), 'gameBoundsYUp': {'min': low, 'max': high, 'dimensions': size}, 'bottomCenterYUp': [(low[0]+high[0])/2, low[1], (low[2]+high[2])/2], 'materials': materials, 'images': images, 'geometryBufferBytes': sum(document['bufferViews'][index]['byteLength'] for index in geometry_bytes), 'decodedTextureRgba8MipEstimateBytes': sum(image.get('rgba8WithMipEstimateBytes') or 0 for image in images), 'standingPoseOrFrontDirectionVerified': False, 'modelRole': 'Static photo prop, not a rigged playable character', 'sourceOrAttributionCleaned': False, 'geometryChanged': False}
    assert sha(source) == protected
    records.append(record)

report = {'schemaVersion': 1, 'status': 'Byte-identical staged imports; CPU identification and in-game integration pending', 'runtimeIntegrated': False, 'gpuMeasured': False, 'originalsModified': False, 'attributionOrGeneratorRemoved': False, 'models': records, 'combinedTriangles': sum(record['triangles'] for record in records), 'performancePlan': ['Keep original near-photo geometry, textures, normals, UVs and material definitions.', 'Load only when approaching the photo area; use region/distance visibility and unloading hysteresis so these props do not burden seven remote zones.', 'Geometry simplification is not applied. Any future medium/far LOD must be a separate derivative, with the original near-photo model preserved.', 'Indexed single-mesh props already have low draw-call count; their cost is triangle throughput, uploads and texture residency rather than object count.']}
(OUT/'manifest.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
print(json.dumps({'models': [{'id': r['id'], 'bytes': r['originalBytes'], 'sha256': r['sha256'], 'triangles': r['triangles'], 'bounds': r['gameBoundsYUp'], 'materials': len(r['materials']), 'images': r['images']} for r in records], 'combinedTriangles': report['combinedTriangles']}, ensure_ascii=False))
